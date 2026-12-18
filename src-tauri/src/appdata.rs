//! アプリのデータ領域（設定、学習履歴、学習時間）の読み書き。
//!
//! 書けるのは決まった名前のファイルだけ。書き込みは一時ファイルに書いてから置き換え、
//! 途中で落ちても既存のファイルを壊さない。置き換える前の内容は `.bak` に残す。

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

/// フロントエンドから読み書きできるデータの名前。
pub const ALLOWED_NAMES: &[&str] = &["settings", "history", "study_time"];

pub fn file_for(dir: &Path, name: &str) -> Result<PathBuf, String> {
    if !ALLOWED_NAMES.contains(&name) {
        return Err(format!("不明なデータ名です: {name}"));
    }
    Ok(dir.join(format!("{name}.json")))
}

pub fn load(dir: &Path, name: &str) -> Result<Option<String>, String> {
    let path = file_for(dir, name)?;
    match fs::read_to_string(&path) {
        Ok(text) => Ok(Some(text)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{} を読めません: {e}", path.display())),
    }
}

pub fn save(dir: &Path, name: &str, content: &str) -> Result<(), String> {
    let path = file_for(dir, name)?;
    fs::create_dir_all(dir).map_err(|e| format!("データ領域を作れません: {e}"))?;
    let tmp = dir.join(format!("{name}.json.tmp"));
    {
        let mut file = fs::File::create(&tmp).map_err(|e| format!("一時ファイルを作れません: {e}"))?;
        file.write_all(content.as_bytes()).map_err(|e| format!("書き込みに失敗しました: {e}"))?;
        file.sync_all().map_err(|e| format!("書き込みに失敗しました: {e}"))?;
    }
    if path.exists() {
        let backup = dir.join(format!("{name}.json.bak"));
        // バックアップの失敗は保存そのものを止めない
        let _ = fs::copy(&path, backup);
    }
    fs::rename(&tmp, &path).map_err(|e| format!("置き換えに失敗しました: {e}"))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::TempDir;

    #[test]
    fn save_and_load_roundtrip_with_backup() {
        let dir = TempDir::new().unwrap();
        let data = dir.path().join("data");
        assert_eq!(load(&data, "history").unwrap(), None);
        save(&data, "history", "{\"v\":1}").unwrap();
        assert_eq!(load(&data, "history").unwrap().as_deref(), Some("{\"v\":1}"));
        save(&data, "history", "{\"v\":2}").unwrap();
        assert_eq!(load(&data, "history").unwrap().as_deref(), Some("{\"v\":2}"));
        let backup = fs::read_to_string(data.join("history.json.bak")).unwrap();
        assert_eq!(backup, "{\"v\":1}");
        assert!(!data.join("history.json.tmp").exists());
    }

    #[test]
    fn unknown_names_are_rejected() {
        let dir = TempDir::new().unwrap();
        assert!(save(dir.path(), "../evil", "x").is_err());
        assert!(load(dir.path(), "other").is_err());
        assert!(load(dir.path(), "study_time").is_ok());
    }
}
