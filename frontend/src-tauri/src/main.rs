#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::Manager;
use tauri::path::BaseDirectory;

struct BackendState {
    child: Mutex<Option<Child>>,
}

fn main() {
    tauri::Builder::default()
        .manage(BackendState {
            child: Mutex::new(None),
        })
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
                    let state = app.state::<BackendState>();
                    *state.child.lock().unwrap() = Some(child);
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
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::Exit = event {
                let state = app_handle.state::<BackendState>();
                let child = {
                    let mut guard = state.child.lock().unwrap();
                    guard.take()
                };
                if let Some(mut child) = child {
                    println!("Killing backend process...");
                    let _ = child.kill();
                }
            }
        });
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
