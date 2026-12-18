// リリースビルドの Windows で余分なコンソールを開かない
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    ebbmark_lib::run()
}
