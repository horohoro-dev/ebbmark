//! ワークスペースの走査と読み取り。
//!
//! 読み取りはすべて、正規化したワークスペースの配下にあるかを確かめてから行う。
//! このモジュールにはワークスペースへ書き込む関数を置かない。

use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};
use walkdir::WalkDir;

/// 1つの Markdown ファイルとして読む上限。これより大きいファイルは読まずに報告する。
pub const MAX_MARKDOWN_BYTES: u64 = 2 * 1024 * 1024;
/// 画像として返す上限。
pub const MAX_IMAGE_BYTES: u64 = 20 * 1024 * 1024;

pub const MARKDOWN_EXTENSIONS: &[&str] = &["md", "markdown"];
pub const IMAGE_EXTENSIONS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"];

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownFile {
    /// ワークスペースからの相対パス。区切りは常に `/`
    pub path: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SkippedFile {
    pub path: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ScanResult {
    /// 正規化したワークスペースの絶対パス（画面に表示するため）
    pub root: String,
    pub markdown_files: Vec<MarkdownFile>,
    /// 画像ファイルの相対パス。問題の画像が存在するかの判定に使う
    pub image_files: Vec<String>,
    /// 読まなかった Markdown ファイル（大きすぎる、UTF-8 でないなど）
    pub skipped_files: Vec<SkippedFile>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum AccessError {
    NotFound,
    OutsideWorkspace,
    InvalidPath,
    NotAllowedType,
    TooLarge,
    Io(String),
}

impl std::fmt::Display for AccessError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AccessError::NotFound => write!(f, "ファイルが見つかりません"),
            AccessError::OutsideWorkspace => write!(f, "ワークスペースの外のファイルは読めません"),
            AccessError::InvalidPath => write!(f, "パスの形式が不正です"),
            AccessError::NotAllowedType => write!(f, "この種類のファイルは読めません"),
            AccessError::TooLarge => write!(f, "ファイルが大きすぎます"),
            AccessError::Io(e) => write!(f, "読み取りに失敗しました: {e}"),
        }
    }
}

/// フォルダのパスを正規化し、ワークスペースとして使えるかを確かめる。
pub fn canonical_root(path: &Path) -> Result<PathBuf, String> {
    let root = dunce::canonicalize(path).map_err(|e| format!("フォルダを開けません: {e}"))?;
    if !root.is_dir() {
        return Err("フォルダではありません".into());
    }
    Ok(root)
}

/// ワークスペースからの相対パスを、ワークスペース配下の実在するファイルの絶対パスに変換する。
///
/// 絶対パス、`..` を含むパス、シンボリックリンクで外へ出るパスは拒否する。
pub fn resolve_inside(root: &Path, relative: &str) -> Result<PathBuf, AccessError> {
    if relative.is_empty() || relative.contains('\0') {
        return Err(AccessError::InvalidPath);
    }
    let rel = Path::new(relative);
    for component in rel.components() {
        match component {
            Component::Normal(_) | Component::CurDir => {}
            Component::ParentDir => return Err(AccessError::OutsideWorkspace),
            Component::RootDir | Component::Prefix(_) => return Err(AccessError::OutsideWorkspace),
        }
    }
    let joined = root.join(rel);
    let canonical = dunce::canonicalize(&joined).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => AccessError::NotFound,
        _ => AccessError::Io(e.to_string()),
    })?;
    if !canonical.starts_with(root) {
        return Err(AccessError::OutsideWorkspace);
    }
    if !canonical.is_file() {
        return Err(AccessError::NotFound);
    }
    Ok(canonical)
}

fn extension_of(path: &Path) -> Option<String> {
    path.extension().and_then(|e| e.to_str()).map(|e| e.to_ascii_lowercase())
}

pub fn is_image_path(path: &Path) -> bool {
    extension_of(path).is_some_and(|e| IMAGE_EXTENSIONS.contains(&e.as_str()))
}

fn is_markdown_path(path: &Path) -> bool {
    extension_of(path).is_some_and(|e| MARKDOWN_EXTENSIONS.contains(&e.as_str()))
}

/// 隠しファイル・隠しフォルダ（名前が `.` で始まる）と `node_modules` は読まない。
fn is_ignored_name(name: &str) -> bool {
    name.starts_with('.') || name == "node_modules"
}

fn to_relative_string(root: &Path, path: &Path) -> Option<String> {
    let rel = path.strip_prefix(root).ok()?;
    let parts: Vec<String> = rel
        .components()
        .map(|c| match c {
            Component::Normal(s) => s.to_str().map(str::to_owned),
            _ => None,
        })
        .collect::<Option<Vec<_>>>()?;
    Some(parts.join("/"))
}

/// ワークスペースを走査し、Markdown の本文と画像ファイルの一覧を返す。
///
/// シンボリックリンクのフォルダはたどらない。シンボリックリンクのファイルは、
/// リンク先がワークスペース配下にある場合だけ扱う。
pub fn scan(root: &Path) -> ScanResult {
    let mut markdown_files = Vec::new();
    let mut image_files = Vec::new();
    let mut skipped_files = Vec::new();

    let walker = WalkDir::new(root)
        .follow_links(false)
        .sort_by_file_name()
        .into_iter()
        .filter_entry(|entry| {
            entry.depth() == 0
                || !entry.file_name().to_str().map(is_ignored_name).unwrap_or(true)
        });

    for entry in walker.filter_map(Result::ok) {
        let path = entry.path();
        let file_type = entry.file_type();
        if !(file_type.is_file() || file_type.is_symlink()) {
            continue;
        }
        let is_md = is_markdown_path(path);
        let is_img = is_image_path(path);
        if !is_md && !is_img {
            continue;
        }
        let Some(rel) = to_relative_string(root, path) else {
            continue;
        };
        // シンボリックリンクを含め、実体がワークスペース配下のファイルかを確かめる
        let resolved = match resolve_inside(root, &rel) {
            Ok(p) => p,
            Err(err) => {
                if is_md {
                    skipped_files.push(SkippedFile { path: rel, reason: err.to_string() });
                }
                continue;
            }
        };
        if is_img {
            image_files.push(rel);
            continue;
        }
        match read_markdown(&resolved) {
            Ok(content) => markdown_files.push(MarkdownFile { path: rel, content }),
            Err(err) => skipped_files.push(SkippedFile { path: rel, reason: err.to_string() }),
        }
    }

    ScanResult {
        root: root.to_string_lossy().into_owned(),
        markdown_files,
        image_files,
        skipped_files,
    }
}

fn read_markdown(path: &Path) -> Result<String, AccessError> {
    let meta = fs::metadata(path).map_err(|e| AccessError::Io(e.to_string()))?;
    if meta.len() > MAX_MARKDOWN_BYTES {
        return Err(AccessError::TooLarge);
    }
    let bytes = fs::read(path).map_err(|e| AccessError::Io(e.to_string()))?;
    let text = String::from_utf8(bytes)
        .map_err(|_| AccessError::Io("UTF-8 のテキストではありません".into()))?;
    // 先頭の BOM は取り除く
    Ok(text.strip_prefix('\u{feff}').map(str::to_owned).unwrap_or(text))
}

/// 画像を読む。ワークスペース配下にある画像拡張子のファイルだけを返す。
pub fn read_image(root: &Path, relative: &str) -> Result<(Vec<u8>, &'static str), AccessError> {
    let path = resolve_inside(root, relative)?;
    if !is_image_path(&path) {
        return Err(AccessError::NotAllowedType);
    }
    let meta = fs::metadata(&path).map_err(|e| AccessError::Io(e.to_string()))?;
    if meta.len() > MAX_IMAGE_BYTES {
        return Err(AccessError::TooLarge);
    }
    let bytes = fs::read(&path).map_err(|e| AccessError::Io(e.to_string()))?;
    Ok((bytes, mime_for(&path)))
}

pub fn mime_for(path: &Path) -> &'static str {
    match extension_of(path).as_deref() {
        Some("png") => "image/png",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("gif") => "image/gif",
        Some("webp") => "image/webp",
        Some("svg") => "image/svg+xml",
        Some("avif") => "image/avif",
        Some("bmp") => "image/bmp",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::TempDir;

    fn setup() -> (TempDir, PathBuf) {
        let dir = TempDir::new().unwrap();
        let root = dir.path().join("ws");
        fs::create_dir_all(root.join("sub/images")).unwrap();
        fs::write(root.join("a.md"), "## [a-1] A\n").unwrap();
        fs::write(root.join("sub/b.md"), "\u{feff}## [b-1] B\n").unwrap();
        fs::write(root.join("sub/images/x.png"), [0x89, b'P', b'N', b'G']).unwrap();
        fs::write(root.join("notes.txt"), "ignored").unwrap();
        fs::create_dir_all(root.join(".hidden")).unwrap();
        fs::write(root.join(".hidden/c.md"), "## [c-1] C\n").unwrap();
        fs::write(dir.path().join("secret.md"), "## [s-1] outside\n").unwrap();
        fs::write(dir.path().join("secret.png"), [0u8; 4]).unwrap();
        let root = canonical_root(&root).unwrap();
        (dir, root)
    }

    #[test]
    fn scan_reads_markdown_and_images_recursively() {
        let (_dir, root) = setup();
        let result = scan(&root);
        let paths: Vec<_> = result.markdown_files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, vec!["a.md", "sub/b.md"]);
        assert_eq!(result.image_files, vec!["sub/images/x.png"]);
        // BOM は取り除かれる
        assert_eq!(result.markdown_files[1].content, "## [b-1] B\n");
        assert!(result.skipped_files.is_empty());
    }

    #[test]
    fn resolve_rejects_parent_and_absolute_paths() {
        let (dir, root) = setup();
        assert_eq!(resolve_inside(&root, "../secret.md"), Err(AccessError::OutsideWorkspace));
        assert_eq!(resolve_inside(&root, "sub/../../secret.md"), Err(AccessError::OutsideWorkspace));
        let abs = dir.path().join("secret.md");
        assert_eq!(
            resolve_inside(&root, abs.to_str().unwrap()),
            Err(AccessError::OutsideWorkspace)
        );
        assert_eq!(resolve_inside(&root, ""), Err(AccessError::InvalidPath));
        assert_eq!(resolve_inside(&root, "missing.md"), Err(AccessError::NotFound));
        assert!(resolve_inside(&root, "sub/b.md").is_ok());
        assert_eq!(resolve_inside(&root, "sub"), Err(AccessError::NotFound));
    }

    #[cfg(unix)]
    #[test]
    fn symlinks_pointing_outside_are_rejected() {
        use std::os::unix::fs::symlink;
        let (dir, root) = setup();
        symlink(dir.path().join("secret.md"), root.join("link.md")).unwrap();
        symlink(dir.path().join("secret.png"), root.join("link.png")).unwrap();
        symlink(dir.path(), root.join("linkdir")).unwrap();
        // 中を指すリンクは使える
        symlink(root.join("a.md"), root.join("inner-link.md")).unwrap();

        assert_eq!(resolve_inside(&root, "link.md"), Err(AccessError::OutsideWorkspace));
        assert_eq!(resolve_inside(&root, "linkdir/secret.md"), Err(AccessError::OutsideWorkspace));
        assert_eq!(read_image(&root, "link.png"), Err(AccessError::OutsideWorkspace));

        let result = scan(&root);
        let paths: Vec<_> = result.markdown_files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, vec!["a.md", "inner-link.md", "sub/b.md"]);
        assert!(!result.image_files.contains(&"link.png".to_string()));
        assert_eq!(result.skipped_files.len(), 1);
        assert_eq!(result.skipped_files[0].path, "link.md");
    }

    #[test]
    fn read_image_only_returns_images_inside_workspace() {
        let (_dir, root) = setup();
        let (bytes, mime) = read_image(&root, "sub/images/x.png").unwrap();
        assert_eq!(bytes.len(), 4);
        assert_eq!(mime, "image/png");
        assert_eq!(read_image(&root, "a.md"), Err(AccessError::NotAllowedType));
        assert_eq!(read_image(&root, "../secret.png"), Err(AccessError::OutsideWorkspace));
    }

    #[test]
    fn large_markdown_is_skipped() {
        let (_dir, root) = setup();
        let big = "a".repeat((MAX_MARKDOWN_BYTES + 1) as usize);
        fs::write(root.join("big.md"), big).unwrap();
        let result = scan(&root);
        assert_eq!(result.skipped_files.len(), 1);
        assert_eq!(result.skipped_files[0].path, "big.md");
    }
}
