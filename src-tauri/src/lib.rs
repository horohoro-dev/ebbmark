//! ebbmark の Rust 側。ワークスペースの走査・読み取り・監視、画像の配信、
//! 設定と学習履歴の保存、ポモドーロタイマーの通知を受け持つ。ワークスペースへは書き込まない。

mod appdata;
mod workspace;

use notify_debouncer_full::{new_debouncer, notify::RecursiveMode, DebounceEventResult};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::http::{header, Response, StatusCode};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_notification::NotificationExt;

/// 画像を配信する独自 URI スキームの名前。フロントエンドの `imageUrl` と CSP と一致させる。
const IMAGE_SCHEME: &str = "ebbimg";
/// ワークスペースのファイルが変わったときにフロントエンドへ送るイベント名。
const WORKSPACE_CHANGED_EVENT: &str = "workspace-changed";

type Debouncer = notify_debouncer_full::Debouncer<
    notify_debouncer_full::notify::RecommendedWatcher,
    notify_debouncer_full::RecommendedCache,
>;

struct OpenWorkspace {
    root: PathBuf,
    // 保持している間だけ監視が続く
    _watcher: Option<Debouncer>,
}

#[derive(Default)]
struct AppState {
    workspace: Mutex<Option<OpenWorkspace>>,
    /// 予約した通知の世代。予約や取り消しのたびに増やし、古い予約は送らない
    notification_generation: Arc<AtomicU64>,
}

fn current_root(state: &AppState) -> Option<PathBuf> {
    state.workspace.lock().ok()?.as_ref().map(|w| w.root.clone())
}

fn start_watcher(app: &AppHandle, root: &Path) -> Option<Debouncer> {
    let handle = app.clone();
    let mut debouncer = new_debouncer(
        Duration::from_millis(300),
        None,
        move |result: DebounceEventResult| {
            if let Ok(events) = result {
                let relevant = events.iter().any(|e| !e.kind.is_access());
                if relevant {
                    let _ = handle.emit(WORKSPACE_CHANGED_EVENT, ());
                }
            }
        },
    )
    .ok()?;
    debouncer.watch(root, RecursiveMode::Recursive).ok()?;
    Some(debouncer)
}

/// フォルダをワークスペースとして開き、監視を始めて、走査結果を返す。
#[tauri::command]
fn open_workspace(
    app: AppHandle,
    state: State<'_, AppState>,
    path: String,
) -> Result<workspace::ScanResult, String> {
    let root = workspace::canonical_root(Path::new(&path))?;
    let watcher = start_watcher(&app, &root);
    let result = workspace::scan(&root);
    let mut guard = state.workspace.lock().map_err(|e| e.to_string())?;
    *guard = Some(OpenWorkspace { root, _watcher: watcher });
    Ok(result)
}

/// 開いているワークスペースを走査し直す。
#[tauri::command]
fn rescan_workspace(state: State<'_, AppState>) -> Result<workspace::ScanResult, String> {
    let root = current_root(&state).ok_or("ワークスペースが開かれていません")?;
    Ok(workspace::scan(&root))
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_data_dir().map_err(|e| format!("データ領域の場所が分かりません: {e}"))
}

#[tauri::command]
fn load_app_data(app: AppHandle, name: String) -> Result<Option<String>, String> {
    appdata::load(&data_dir(&app)?, &name)
}

#[tauri::command]
fn save_app_data(app: AppHandle, name: String, content: String) -> Result<(), String> {
    appdata::save(&data_dir(&app)?, &name, &content)
}

/// データ領域の場所。設定画面に表示する。
#[tauri::command]
fn app_data_location(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.to_string_lossy().into_owned())
}

/// ポモドーロのフェーズの終わりに通知を出すよう予約する。前の予約は取り消す。
///
/// 画面（WebView）のタイマーは、ウィンドウが隠れていると遅れることがあるため、通知は Rust 側で待つ。
#[tauri::command]
fn schedule_notification(
    app: AppHandle,
    state: State<'_, AppState>,
    delay_ms: u64,
    title: String,
    body: String,
) {
    let generation = state.notification_generation.clone();
    let mine = generation.fetch_add(1, Ordering::SeqCst) + 1;
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(delay_ms));
        if generation.load(Ordering::SeqCst) != mine {
            return;
        }
        let _ = app.notification().builder().title(title).body(body).show();
    });
}

/// 予約した通知を取り消す（一時停止・スキップ・リセットのとき）。
#[tauri::command]
fn cancel_notification(state: State<'_, AppState>) {
    state.notification_generation.fetch_add(1, Ordering::SeqCst);
}

fn image_response(app: &AppHandle, uri_path: &str) -> Response<Vec<u8>> {
    let not_found = |status: StatusCode| {
        Response::builder()
            .status(status)
            .header(header::CONTENT_TYPE, "text/plain")
            .body(Vec::new())
            .unwrap_or_default()
    };
    let decoded = match percent_encoding::percent_decode_str(uri_path.trim_start_matches('/'))
        .decode_utf8()
    {
        Ok(p) => p.into_owned(),
        Err(_) => return not_found(StatusCode::BAD_REQUEST),
    };
    let Some(root) = current_root(&app.state::<AppState>()) else {
        return not_found(StatusCode::NOT_FOUND);
    };
    match workspace::read_image(&root, &decoded) {
        Ok((bytes, mime)) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, mime)
            .header("X-Content-Type-Options", "nosniff")
            // SVG を直接開かれても中のスクリプトを動かさない
            .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'")
            .body(bytes)
            .unwrap_or_default(),
        Err(workspace::AccessError::OutsideWorkspace) | Err(workspace::AccessError::NotAllowedType) => {
            not_found(StatusCode::FORBIDDEN)
        }
        Err(_) => not_found(StatusCode::NOT_FOUND),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_notification::init())
        .manage(AppState::default())
        .register_uri_scheme_protocol(IMAGE_SCHEME, |ctx, request| {
            image_response(ctx.app_handle(), request.uri().path())
        })
        .invoke_handler(tauri::generate_handler![
            open_workspace,
            rescan_workspace,
            load_app_data,
            save_app_data,
            app_data_location,
            schedule_notification,
            cancel_notification
        ])
        .run(tauri::generate_context!())
        .expect("ebbmark の起動に失敗しました");
}
