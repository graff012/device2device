#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::Command;
use tauri::Manager;
use tauri::path::BaseDirectory;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            // Find the backend bundle path
            let bundle_path = if cfg!(debug_assertions) {
                std::path::PathBuf::from("../../backend/dist/backend.bundle.js")
            } else {
                app.path()
                    .resolve("backend.bundle.js", BaseDirectory::Resource)
                    .expect("failed to resolve backend.bundle.js resource")
            };

            let node = which_node();

            match Command::new(&node)
                .arg(bundle_path.to_str().unwrap())
                .spawn()
            {
                Ok(child) => {
                    println!("Backend started on port 3001 (PID: {})", child.id());
                    std::mem::forget(child); // lives until parent process exits
                }
                Err(e) => {
                    eprintln!(
                        "Failed to start backend: {}. Is Node.js installed? (looking for '{}')",
                        e, node
                    );
                }
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

fn which_node() -> String {
    for name in &["node", "nodejs"] {
        if let Ok(output) = Command::new(name).arg("--version").output() {
            if output.status.success() {
                return name.to_string();
            }
        }
    }
    "node".to_string()
}
