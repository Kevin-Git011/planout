// All file I/O and the boards/ watcher live here, so heavy parts can stay in Rust later.
use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

const EXT: &str = ".board.json";

#[derive(Default)]
struct AppState {
    // Last content this app wrote or already announced per file, so its own saves don't trigger a reload.
    known: Arc<Mutex<HashMap<PathBuf, String>>>,
    watcher: Mutex<Option<RecommendedWatcher>>,
}

fn check_name(name: &str) -> Result<&str, String> {
    let n = name.trim();
    let bad = n.is_empty()
        || n.starts_with('.')
        || n.chars().any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control());
    if bad { Err(format!("Invalid board name: {name:?}")) } else { Ok(n) }
}

fn boards_dir(project: &str) -> PathBuf {
    Path::new(project).join("boards")
}

fn board_path(project: &str, name: &str) -> Result<PathBuf, String> {
    Ok(boards_dir(project).join(format!("{}{EXT}", check_name(name)?)))
}

/// Write to a temp file then rename over the target, so a crash never leaves a half-written board.
fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::io::Write;
    let tmp = path.with_file_name(format!("{}.tmp", path.file_name().unwrap().to_string_lossy()));
    let mut f = fs::File::create(&tmp).map_err(|e| e.to_string())?;
    f.write_all(bytes).and_then(|_| f.sync_all()).map_err(|e| e.to_string())?;
    drop(f);
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

fn empty_board(name: &str) -> String {
    serde_json::to_string_pretty(&serde_json::json!({
        "type": "excalidraw", "version": 2, "source": "planout",
        "elements": [], "appState": {}, "files": {},
        "meta": { "board": name, "version": 1 }
    }))
    .unwrap()
}

/// True if `content` is new for `path` (not our own write, not already announced); remembers it.
fn is_new_content(known: &Mutex<HashMap<PathBuf, String>>, path: &Path, content: &str) -> bool {
    let mut k = known.lock().unwrap();
    if k.get(path).map(String::as_str) == Some(content) {
        return false;
    }
    k.insert(path.to_path_buf(), content.to_string());
    true
}

#[tauri::command]
fn list_boards(project: String) -> Result<Vec<String>, String> {
    let dir = boards_dir(&project);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let mut names: Vec<String> = fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok()?.file_name().to_str()?.strip_suffix(EXT).map(String::from))
        .collect();
    names.sort_by_key(|n| n.to_lowercase());
    Ok(names)
}

#[tauri::command]
fn read_board(project: String, name: String) -> Result<String, String> {
    fs::read_to_string(board_path(&project, &name)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_board(state: State<AppState>, project: String, name: String, json: String) -> Result<(), String> {
    let path = board_path(&project, &name)?;
    state.known.lock().unwrap().insert(path.clone(), json.clone());
    atomic_write(&path, json.as_bytes())
}

#[tauri::command]
fn create_board(state: State<AppState>, project: String, name: String) -> Result<(), String> {
    let path = board_path(&project, &name)?;
    if path.exists() {
        return Err(format!("Board \"{}\" already exists", name.trim()));
    }
    fs::create_dir_all(boards_dir(&project)).map_err(|e| e.to_string())?;
    write_board(state, project, name.clone(), empty_board(name.trim()))
}

#[tauri::command]
fn rename_board(state: State<AppState>, project: String, from: String, to: String) -> Result<(), String> {
    let (old, new) = (board_path(&project, &from)?, board_path(&project, &to)?);
    if new.exists() {
        return Err(format!("Board \"{}\" already exists", to.trim()));
    }
    let mut v: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&old).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    v["meta"]["board"] = to.trim().into();
    write_board(state, project.clone(), to.clone(), serde_json::to_string_pretty(&v).unwrap())?;
    fs::remove_file(&old).map_err(|e| e.to_string())?;
    // Move the snapshots folder along with the board, if there is one.
    let (od, nd) = (boards_dir(&project).join(from.trim()), boards_dir(&project).join(to.trim()));
    if od.is_dir() && !nd.exists() {
        fs::rename(od, nd).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn delete_board(project: String, name: String) -> Result<(), String> {
    // Snapshots folder is kept on purpose: PNG paths may already be pasted into chats.
    fs::remove_file(board_path(&project, &name)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_snapshot(project: String, name: String, file: String, png: Vec<u8>) -> Result<String, String> {
    let (name, file) = (check_name(&name)?, check_name(&file)?);
    let dir = boards_dir(&project).join(name).join("snapshots");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    atomic_write(&dir.join(format!("{file}.png")), &png)?;
    Ok(format!("boards/{name}/snapshots/{file}.png"))
}

#[tauri::command]
fn watch_project(app: AppHandle, state: State<AppState>, project: String) -> Result<(), String> {
    let dir = boards_dir(&project);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let known = state.known.clone();
    let mut w = notify::recommended_watcher(move |res: notify::Result<Event>| {
        let Ok(ev) = res else { return };
        if matches!(ev.kind, EventKind::Access(_)) {
            return;
        }
        for path in ev.paths {
            let Some(name) = path.file_name().and_then(|f| f.to_str()).and_then(|f| f.strip_suffix(EXT)) else {
                continue;
            };
            match fs::read_to_string(&path) {
                Ok(content) if !is_new_content(&known, &path, &content) => {}
                // Changed by someone else, or removed: tell the UI.
                _ => {
                    let _ = app.emit("board-changed", name.to_string());
                }
            }
        }
    })
    .map_err(|e| e.to_string())?;
    w.watch(&dir, RecursiveMode::NonRecursive).map_err(|e| e.to_string())?;
    *state.watcher.lock().unwrap() = Some(w); // replaces (and stops) the previous project's watcher
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState::default())
        .invoke_handler(tauri::generate_handler![
            list_boards, read_board, write_board, create_board, rename_board, delete_board, save_snapshot,
            watch_project
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_validated() {
        assert!(check_name("one block").is_ok());
        for bad in ["", "  ", "../x", "a/b", "a\\b", ".hidden", "c:x"] {
            assert!(check_name(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn atomic_write_replaces_and_leaves_no_tmp() {
        let dir = std::env::temp_dir().join(format!("kevboard-test-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let p = dir.join("a.board.json");
        atomic_write(&p, b"one").unwrap();
        atomic_write(&p, b"two").unwrap();
        assert_eq!(fs::read_to_string(&p).unwrap(), "two");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn own_writes_are_not_new() {
        let known = Mutex::new(HashMap::new());
        let p = Path::new("x.board.json");
        known.lock().unwrap().insert(p.to_path_buf(), "mine".to_string());
        assert!(!is_new_content(&known, p, "mine"));
        assert!(is_new_content(&known, p, "claude's edit"));
        assert!(!is_new_content(&known, p, "claude's edit")); // duplicate OS event
    }

    #[test]
    fn empty_board_has_meta() {
        let v: serde_json::Value = serde_json::from_str(&empty_board("One Block")).unwrap();
        assert_eq!(v["meta"]["board"], "One Block");
        assert_eq!(v["meta"]["version"], 1);
    }
}
