// MyDesk - taskbar folder groups for Windows.
// Created by NOAM2509_S
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod extras;
mod win;

use base64::Engine;
use serde::Serialize;
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Instant;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::{Effect, EffectsBuilder};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WindowEvent};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

const APP_ID: &str = "NOAM2509S.MyDesk";

pub struct St {
    pub pending: Mutex<Option<String>>,
    pub anchor: Mutex<(i32, i32, bool)>,
    /// "": normal; "above"/"below"/"left"/"right": open next to a point (dock / desktop groups)
    pub anchor_side: Mutex<String>,
    last_hide: Mutex<(Instant, String)>,
    pub shown_at: Mutex<Option<Instant>>,
    current: Mutex<String>,
    hotkeys: Mutex<HashMap<u32, String>>,
}

fn data_dir(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir().join("MyDesk"));
    let _ = std::fs::create_dir_all(&d);
    d
}

pub fn dlog(msg: &str) {
    if let Some(a) = std::env::var_os("APPDATA") {
        let p = std::path::Path::new(&a).join("com.noam2509s.mydesk").join("debug.log");
        if std::fs::metadata(&p).map(|m| m.len() > 200_000).unwrap_or(false) {
            let _ = std::fs::remove_file(&p);
        }
        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(p) {
            use std::io::Write;
            let t = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
            let _ = writeln!(f, "{} [{}] {}", t, std::process::id(), msg);
        }
    }
}

#[tauri::command]
fn log(msg: String) {
    dlog(&format!("js: {msg}"));
}

fn group_arg(args: &[String]) -> Option<String> {
    let i = args.iter().position(|a| a == "--group")?;
    args.get(i + 1).cloned()
}

pub fn clean_id(id: &str) -> String {
    id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').take(40).collect()
}

pub fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

/// Open a group's popup. `centered` = open around the cursor (hotkey / preview)
/// instead of snapping to the taskbar.
pub fn trigger(app: &AppHandle, gid: String, centered: bool) {
    dlog(&format!("trigger {gid} centered={centered}"));
    let st = app.state::<St>();
    {
        // clicking the same taskbar button while open closes it (toggle)
        let lh = st.last_hide.lock().unwrap();
        if !centered && lh.1 == gid && lh.0.elapsed().as_millis() < 600 {
            dlog("toggle: closed, not reopening");
            return;
        }
    }
    let (x, y) = win::cursor();
    *st.anchor.lock().unwrap() = (x, y, centered);
    *st.anchor_side.lock().unwrap() = String::new();
    *st.pending.lock().unwrap() = Some(gid.clone());
    let r = app.emit_to("popup", "show-group", gid);
    dlog(&format!("emit show-group ok={} cursor={x},{y}", r.is_ok()));
}

// ---------------- commands ----------------

#[tauri::command]
fn load_config(app: AppHandle) -> String {
    // if the config got damaged (power cut, disk full...), fall back to the last good backup
    let d = data_dir(&app);
    let main = std::fs::read_to_string(d.join("config.json")).unwrap_or_default();
    if main.is_empty() || serde_json::from_str::<serde_json::Value>(&main).is_ok() {
        return main;
    }
    dlog("config.json is broken - using config.bak");
    std::fs::read_to_string(d.join("config.bak")).unwrap_or_default()
}

#[tauri::command]
fn save_config(app: AppHandle, json: String) -> Result<(), String> {
    let p = data_dir(&app).join("config.json");
    let tmp = p.with_extension("tmp");
    if serde_json::from_str::<serde_json::Value>(&json).is_err() {
        return Err("Refusing to save a broken config".into());
    }
    // keep the previous good version as a backup
    if p.exists() {
        let _ = std::fs::copy(&p, p.with_extension("bak"));
    }
    std::fs::write(&tmp, json).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())?;
    let _ = app.emit_to("popup", "config-changed", ());
    let _ = app.emit("mydesk-config", ());
    Ok(())
}

#[tauri::command]
fn popup_take(app: AppHandle) -> Option<String> {
    let st = app.state::<St>();
    let g = st.pending.lock().unwrap().take();
    dlog(&format!("popup_take -> {:?}", g));
    if let Some(g) = &g {
        *st.current.lock().unwrap() = g.clone();
    }
    g
}

#[tauri::command]
fn popup_show(app: AppHandle, w: f64, h: f64, blur: bool, pos: Option<String>, round: Option<String>, effect: Option<String>, light: Option<bool>) {
    let Some(win) = app.get_webview_window("popup") else { return };
    let (ax, ay, centered) = *app.state::<St>().anchor.lock().unwrap();
    let a = win::area_at(ax, ay);
    let pw = (w * a.scale).round() as i32;
    let ph = (h * a.scale).round() as i32;
    let gap = (10.0 * a.scale) as i32;
    let (m, k) = (a.mon, a.work);
    let (mut x, mut y);
    let pos = pos.unwrap_or_default();
    let side = app.state::<St>().anchor_side.lock().unwrap().clone();
    if side == "above" {
        x = ax - pw / 2;
        y = ay - ph - gap;
    } else if side == "below" {
        x = ax - pw / 2;
        y = ay + gap;
    } else if side == "left" {
        x = ax - pw - gap;
        y = ay - ph / 2;
    } else if side == "right" {
        x = ax + gap;
        y = ay - ph / 2;
    } else if pos == "center" {
        x = k.left + (k.right - k.left - pw) / 2;
        y = k.top + (k.bottom - k.top - ph) / 2;
    } else if centered || pos == "cursor" {
        x = ax - pw / 2;
        y = ay - ph / 2;
    } else if k.bottom < m.bottom {
        x = ax - pw / 2;
        y = k.bottom - ph - gap;
    } else if k.top > m.top {
        x = ax - pw / 2;
        y = k.top + gap;
    } else if k.left > m.left {
        x = k.left + gap;
        y = ay - ph / 2;
    } else if k.right < m.right {
        x = k.right - pw - gap;
        y = ay - ph / 2;
    } else {
        x = ax - pw / 2;
        y = ay - ph - gap;
    }
    x = x.clamp(k.left + gap, (k.right - pw - gap).max(k.left + gap));
    y = y.clamp(k.top + gap, (k.bottom - ph - gap).max(k.top + gap));
    dlog(&format!("popup_show {w}x{h} -> phys {pw}x{ph} at {x},{y} scale={} work={},{},{},{}", a.scale, k.left, k.top, k.right, k.bottom));
    let _ = win.set_size(PhysicalSize::new(pw.max(1) as u32, ph.max(1) as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
    // glass = clear blur (Liquid Glass look), acrylic = frosted, mica = tinted by the wallpaper
    // the window effect under the page must match the theme, or a light popup looks grey
    let light = light.unwrap_or(false);
    let fx = match (blur, effect.as_deref()) {
        (false, _) | (_, Some("solid")) => None,
        (_, Some("mica")) => Some(if light { Effect::MicaLight } else { Effect::MicaDark }),
        // Liquid Glass is clear: no blur under it, the page draws the glass (edges, shine, tint)
        (_, Some("glass")) => None,
        _ => Some(Effect::Acrylic),
    };
    let tint = if light { tauri::window::Color(243, 243, 243, 60) } else { tauri::window::Color(24, 24, 28, 90) };
    match fx {
        Some(e) => {
            if win.set_effects(EffectsBuilder::new().effect(e).color(tint).build()).is_err() {
                let _ = win.set_effects(EffectsBuilder::new().effect(Effect::Acrylic).color(tint).build());
            }
        }
        None => {
            let _ = win.set_effects(None);
        }
    }
    let _ = win.show();
    // the first show of a process can inherit "minimized" from how it was launched
    if let Ok(hwnd) = win.hwnd() {
        win::show_normal(hwnd);
    }
    let _ = win.unminimize();
    let _ = win.set_size(PhysicalSize::new(pw.max(1) as u32, ph.max(1) as u32));
    let _ = win.set_position(PhysicalPosition::new(x, y));
    *app.state::<St>().shown_at.lock().unwrap() = Some(Instant::now());
    let _ = win.set_focus();
    if let Ok(hwnd) = win.hwnd() {
        win::corners(hwnd, round.as_deref().unwrap_or("round"));
        win::force_foreground(hwnd);
        dlog(&format!("shown; foreground is popup = {}", win::is_foreground(hwnd)));
    }
}

/// Hides the popup and remembers which group was closed (for the taskbar toggle).
fn hide_popup(app: &AppHandle, why: &str) {
    let st = app.state::<St>();
    let was = st.shown_at.lock().unwrap().take();
    if was.is_none() {
        return;
    }
    dlog(&format!("hide ({why})"));
    *st.last_hide.lock().unwrap() = (Instant::now(), st.current.lock().unwrap().clone());
    if let Some(w) = app.get_webview_window("popup") {
        let _ = w.hide();
    }
    let _ = app.emit_to("popup", "popup-hidden", ());
}

#[tauri::command]
fn popup_hide(app: AppHandle) {
    hide_popup(&app, "command");
}

/// Closes the popup when the user clicks anywhere outside it. Works even when
/// Windows refused to give the popup keyboard focus (e.g. a game or another
/// app was in front).
fn watch_outside_clicks(app: AppHandle) {
    std::thread::spawn(move || {
        let mut was_down = true;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(40));
            let shown = *app.state::<St>().shown_at.lock().unwrap();
            let down = win::mouse_down();
            let pressed = down && !was_down;
            was_down = down;
            let Some(t) = shown else { continue };
            if !pressed || t.elapsed().as_millis() < 250 {
                continue;
            }
            let Some(w) = app.get_webview_window("popup") else { continue };
            let Ok(hwnd) = w.hwnd() else { continue };
            let (cx, cy) = win::cursor();
            if !win::point_in_window(hwnd, cx, cy) {
                let a = app.clone();
                let _ = app.run_on_main_thread(move || hide_popup(&a, "click outside"));
            }
        }
    });
}

#[tauri::command]
async fn list_apps() -> Vec<win::AppEntry> {
    win::com();
    win::list_apps()
}

#[tauri::command]
async fn get_icons(targets: Vec<String>, size: Option<i32>) -> Vec<Option<String>> {
    win::com();
    let s = size.unwrap_or(64);
    targets.iter().map(|t| win::icon(t, s)).collect()
}

#[tauri::command]
fn launch(app: AppHandle, target: String, hide: bool, args: Option<String>, admin: Option<bool>) -> Result<(), String> {
    win::com();
    let r = win::launch_ex(&target, args.as_deref().unwrap_or(""), admin.unwrap_or(false));
    dlog(&format!("launch {target} -> {:?}", r));
    if hide && r.is_ok() {
        hide_popup(&app, "launched");
    }
    r
}

#[tauri::command]
fn reveal(path: String) {
    win::reveal(&path);
}

#[derive(Serialize)]
struct ShortcutInfo {
    path: String,
    pinned: bool,
}

fn decode_data_url(s: &str) -> Option<Vec<u8>> {
    let b64 = s.split_once(",").map(|x| x.1).unwrap_or(s);
    base64::engine::general_purpose::STANDARD.decode(b64).ok()
}

/// Builds a .ico that embeds PNG images (supported since Windows Vista).
fn write_ico(path: &PathBuf, pngs: &[Vec<u8>]) -> std::io::Result<()> {
    let mut out = Vec::new();
    out.extend_from_slice(&[0, 0, 1, 0]);
    out.extend_from_slice(&(pngs.len() as u16).to_le_bytes());
    let mut offset = 6 + 16 * pngs.len() as u32;
    for p in pngs {
        let w = if p.len() > 24 { u32::from_be_bytes([p[16], p[17], p[18], p[19]]) } else { 256 };
        let b = if w >= 256 { 0 } else { w as u8 };
        out.extend_from_slice(&[b, b, 0, 0]);
        out.extend_from_slice(&1u16.to_le_bytes());
        out.extend_from_slice(&32u16.to_le_bytes());
        out.extend_from_slice(&(p.len() as u32).to_le_bytes());
        out.extend_from_slice(&offset.to_le_bytes());
        offset += p.len() as u32;
    }
    for p in pngs {
        out.extend_from_slice(p);
    }
    std::fs::write(path, out)
}

fn safe_name(name: &str) -> String {
    let s: String = name
        .chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c })
        .collect();
    let s = s.trim().trim_end_matches('.').to_string();
    if s.is_empty() { "Group".into() } else { s }
}

#[tauri::command]
async fn make_shortcut(app: AppHandle, id: String, name: String, pngs: Vec<String>, old_path: Option<String>) -> Result<ShortcutInfo, String> {
    win::com();
    let id = clean_id(&id);
    let dir = data_dir(&app);
    let icons = dir.join("icons");
    let links = dir.join("Shortcuts");
    std::fs::create_dir_all(&icons).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&links).map_err(|e| e.to_string())?;

    // fresh file name each time so Explorer's icon cache can't show the old one
    let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let ico = icons.join(format!("{id}-{stamp}.ico"));
    let bytes: Vec<Vec<u8>> = pngs.iter().filter_map(|p| decode_data_url(p)).collect();
    if bytes.is_empty() {
        return Err("No icon".into());
    }
    write_ico(&ico, &bytes).map_err(|e| e.to_string())?;
    if let Ok(rd) = std::fs::read_dir(&icons) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if n.starts_with(&format!("{id}-")) && e.path() != ico {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }

    let lnk = links.join(format!("{}.lnk", safe_name(&name)));
    if let Some(old) = old_path {
        let old = PathBuf::from(old);
        if old != lnk && old.starts_with(&links) {
            let _ = std::fs::remove_file(old);
        }
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let args = format!("--group {id}");
    let aumid = format!("{APP_ID}.Group.{id}");
    win::create_link(&lnk, &exe, &args, &ico, &name, &aumid)?;
    win::update_pinned(&args, &ico, &name, &aumid);
    let pinned = !win::pinned_links(&args).is_empty();
    Ok(ShortcutInfo { path: lnk.to_string_lossy().to_string(), pinned })
}

#[tauri::command]
async fn pinned_state(ids: Vec<String>) -> Vec<bool> {
    win::com();
    ids.iter().map(|id| !win::pinned_links(&format!("--group {}", clean_id(id))).is_empty()).collect()
}

#[tauri::command]
fn delete_group_files(app: AppHandle, id: String, path: Option<String>) {
    let id = clean_id(&id);
    let dir = data_dir(&app);
    if let Some(p) = path {
        let p = PathBuf::from(p);
        if p.starts_with(dir.join("Shortcuts")) {
            let _ = std::fs::remove_file(p);
        }
    }
    if let Ok(rd) = std::fs::read_dir(dir.join("icons")) {
        for e in rd.flatten() {
            if e.file_name().to_string_lossy().starts_with(&format!("{id}-")) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
}

#[tauri::command]
async fn pick_files(app: AppHandle, folder: bool) -> Vec<String> {
    let d = app.dialog().file();
    let res: Vec<tauri_plugin_dialog::FilePath> = if folder {
        d.blocking_pick_folders().unwrap_or_default()
    } else {
        d.blocking_pick_files().unwrap_or_default()
    };
    res.into_iter()
        .filter_map(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
        .collect()
}

#[tauri::command]
async fn pick_image(app: AppHandle) -> Option<String> {
    let f = app
        .dialog()
        .file()
        .add_filter("Image", &["png", "jpg", "jpeg", "gif", "webp", "bmp", "ico", "svg"])
        .blocking_pick_file()?;
    let p = f.into_path().ok()?;
    let bytes = std::fs::read(&p).ok()?;
    let ext = p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let mime = match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "svg" => "image/svg+xml",
        _ => "image/png",
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
}

#[tauri::command]
fn set_hotkeys(app: AppHandle, list: Vec<(String, String)>) -> Vec<String> {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let st = app.state::<St>();
    let mut map = st.hotkeys.lock().unwrap();
    map.clear();
    let mut failed = Vec::new();
    for (accel, gid) in list {
        if accel.trim().is_empty() {
            continue;
        }
        match accel.parse::<Shortcut>() {
            Ok(sc) => {
                if gs.register(sc).is_ok() {
                    map.insert(sc.id(), gid);
                } else {
                    failed.push(accel);
                }
            }
            Err(_) => failed.push(accel),
        }
    }
    failed
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn set_autostart(app: AppHandle, on: bool) -> bool {
    let a = app.autolaunch();
    let _ = if on { a.enable() } else { a.disable() };
    a.is_enabled().unwrap_or(false)
}

#[tauri::command]
fn open_manager(app: AppHandle, group: Option<String>) {
    popup_hide(app.clone());
    show_main(&app);
    if let Some(g) = group {
        let _ = app.emit_to("main", "select-group", g);
    }
}

#[tauri::command]
fn preview_group(app: AppHandle, id: String) {
    trigger(&app, id, true);
}

/// Newest files of a folder (for "live folder" groups).
#[derive(Serialize)]
struct FolderEntry {
    name: String,
    path: String,
    dir: bool,
    mtime: i64,
}

#[tauri::command]
async fn list_folder(path: String, limit: Option<usize>, sort: Option<String>) -> Result<Vec<FolderEntry>, String> {
    use std::os::windows::fs::MetadataExt;
    let mut out: Vec<FolderEntry> = std::fs::read_dir(&path)
        .map_err(|e| e.to_string())?
        .flatten()
        .filter_map(|e| {
            let md = e.metadata().ok()?;
            if md.file_attributes() & 0x6 != 0 {
                return None; // hidden / system
            }
            Some(FolderEntry {
                name: e.file_name().to_string_lossy().to_string(),
                path: e.path().to_string_lossy().to_string(),
                dir: md.is_dir(),
                mtime: md.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs() as i64).unwrap_or(0),
            })
        })
        .collect();
    if sort.as_deref() == Some("name") {
        out.sort_by(|a, b| b.dir.cmp(&a.dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    } else {
        out.sort_by(|a, b| b.mtime.cmp(&a.mtime));
    }
    out.truncate(limit.unwrap_or(40));
    Ok(out)
}

/// Path of a Windows special folder (Downloads / Desktop / Documents / Pictures).
#[tauri::command]
fn known_folder(name: String) -> Option<String> {
    use windows::Win32::UI::Shell::*;
    let id = match name.as_str() {
        "downloads" => FOLDERID_Downloads,
        "desktop" => FOLDERID_Desktop,
        "documents" => FOLDERID_Documents,
        "pictures" => FOLDERID_Pictures,
        _ => return None,
    };
    unsafe {
        let p = SHGetKnownFolderPath(&id, KNOWN_FOLDER_FLAG(0), None).ok()?;
        let s = p.to_string().ok();
        windows::Win32::System::Com::CoTaskMemFree(Some(p.0 as *const _));
        s
    }
}

/// A website's own icon (favicon.ico), fetched from that site only.
#[tauri::command]
async fn fetch_favicon(url: String) -> Option<String> {
    let host = url.split("://").nth(1)?.split(['/', '?', '#']).next()?.to_string();
    if host.is_empty() {
        return None;
    }
    for u in [format!("https://{host}/favicon.ico"), format!("https://{}/favicon.ico", host.trim_start_matches("www."))] {
        let resp = ureq::get(&u).timeout(std::time::Duration::from_secs(5)).call();
        if let Ok(r) = resp {
            let ct = r.header("content-type").unwrap_or("image/x-icon").split(';').next().unwrap_or("image/x-icon").to_string();
            if !ct.starts_with("image/") {
                continue;
            }
            let mut bytes = Vec::new();
            use std::io::Read;
            if r.into_reader().take(512 * 1024).read_to_end(&mut bytes).is_ok() && bytes.len() > 40 {
                return Some(format!("data:{ct};base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)));
            }
        }
    }
    None
}

/// Save / load a backup of all groups.
#[tauri::command]
async fn export_backup(app: AppHandle, json: String) -> Result<bool, String> {
    let Some(f) = app.dialog().file().add_filter("MyDesk backup", &["json"]).set_file_name("MyDesk-backup.json").blocking_save_file() else {
        return Ok(false);
    };
    let p = f.into_path().map_err(|e| e.to_string())?;
    std::fs::write(p, json).map_err(|e| e.to_string())?;
    Ok(true)
}

#[tauri::command]
async fn import_backup(app: AppHandle) -> Result<Option<String>, String> {
    let Some(f) = app.dialog().file().add_filter("MyDesk backup", &["json"]).blocking_pick_file() else {
        return Ok(None);
    };
    let p = f.into_path().map_err(|e| e.to_string())?;
    std::fs::read_to_string(p).map(Some).map_err(|e| e.to_string())
}

/// Apps already pinned to the taskbar (so they can be moved into a group). MyDesk's own groups are skipped.
#[derive(serde::Serialize)]
struct PinnedApp {
    name: String,
    target: String,
    group: Option<String>,
}
#[tauri::command]
async fn list_taskbar_pins() -> Vec<PinnedApp> {
    let Some(a) = std::env::var_os("APPDATA") else { return vec![] };
    let dir = std::path::Path::new(&a).join("Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar");
    let mut out = Vec::new();
    if let Ok(rd) = std::fs::read_dir(dir) {
        for e in rd.flatten() {
            let p = e.path();
            if p.extension().map(|x| x.to_string_lossy().to_lowercase()) != Some("lnk".into()) {
                continue;
            }
            // our own group shortcuts contain "--group" in their arguments
            let bytes = std::fs::read(&p).unwrap_or_default();
            let text16: String = bytes.chunks(2).filter_map(|c| if c.len() == 2 { char::from_u32(u16::from_le_bytes([c[0], c[1]]) as u32) } else { None }).collect();
            // MyDesk's own groups: keep them (with their id) so the dock can put them in their taskbar spot
            let t8 = String::from_utf8_lossy(&bytes).to_string();
            let group = [text16.as_str(), t8.as_str()].iter().find_map(|t| {
                let i = t.find("--group")?;
                let id: String = t[i + 7..].trim_start_matches(|c: char| c == ' ' || c == '"' || c == '=').chars().take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').collect();
                if id.is_empty() { None } else { Some(id) }
            });
            let name = p.file_stem().map(|x| x.to_string_lossy().to_string()).unwrap_or_default();
            out.push(PinnedApp { name, target: p.to_string_lossy().to_string(), group });
        }
    }
    // same order as on the taskbar (unknown ones at the end, A to Z)
    let order = win::taskbar_order();
    // Microsoft Store apps pinned on the taskbar (they have no shortcut file)
    let ids: Vec<String> = order.iter().filter_map(|o| o.strip_prefix("aumid:").map(|s| s.to_string())).collect();
    if !ids.is_empty() {
        win::com();
        let have: Vec<String> = out.iter().map(|p| win::lnk_info(&p.target).2).collect();
        let apps = win::list_apps();
        let mut added: Vec<String> = Vec::new();
        for id in ids {
            if added.contains(&id) || have.contains(&id) {
                continue;
            }
            let want = format!("shell:appsfolder\\{id}");
            if let Some(a) = apps.iter().find(|a| a.target.to_lowercase() == want) {
                out.push(PinnedApp { name: a.name.clone(), target: a.target.clone(), group: None });
            }
            added.push(id);
        }
    }
    let pos = |p: &PinnedApp| {
        if p.target.to_lowercase().starts_with("shell:appsfolder\\") {
            let id = format!("aumid:{}", p.target[17..].to_lowercase());
            return order.iter().position(|o| *o == id).unwrap_or(usize::MAX);
        }
        let f = std::path::Path::new(&p.target).file_name().map(|x| x.to_string_lossy().to_lowercase()).unwrap_or_default();
        order.iter().position(|o| o.ends_with(&f)).unwrap_or(usize::MAX)
    };
    out.sort_by(|a, b| pos(a).cmp(&pos(b)).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    out
}

/// For each target: true when it still exists (apps, links and web sites always count as existing).
#[tauri::command]
async fn check_paths(paths: Vec<String>) -> Vec<bool> {
    paths
        .iter()
        .map(|t| {
            let l = t.to_lowercase();
            if l.contains("://") || l.starts_with("shell:") || !(t.contains('\\') || t.contains('/')) {
                return true;
            }
            std::path::Path::new(t).exists()
        })
        .collect()
}

/// Launch counters, kept apart from the config so the popup and the manager never overwrite each other.
#[tauri::command]
fn get_usage(app: AppHandle) -> serde_json::Value {
    std::fs::read_to_string(data_dir(&app).join("usage.json")).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(serde_json::json!({}))
}
#[tauri::command]
fn bump_usage(app: AppHandle, key: String) {
    let p = data_dir(&app).join("usage.json");
    let mut v: serde_json::Value = std::fs::read_to_string(&p).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(serde_json::json!({}));
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let e = &mut v[&key];
    let n = e["n"].as_u64().unwrap_or(0) + 1;
    *e = serde_json::json!({ "n": n, "t": now });
    let _ = std::fs::write(&p, v.to_string());
}

/// Windows accent colors (8 shades, light to dark).
#[tauri::command]
fn accent_colors() -> Vec<String> {
    win::accent_palette()
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

// ---------------- updates (GitHub Releases of NOAM2509S/MyDesk) ----------------

#[derive(serde::Serialize)]
struct UpdateInfo {
    version: String,
    url: String,
    notes: String,
}

fn ver(v: &str) -> Vec<u32> {
    v.trim().trim_start_matches(['v', 'V']).split('.').map(|p| p.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().unwrap_or(0)).collect()
}

/// Is there a newer MyDesk on GitHub? (only the public release list is read, nothing is sent)
#[tauri::command]
async fn check_update() -> Option<UpdateInfo> {
    let resp = ureq::get("https://api.github.com/repos/NOAM2509S/MyDesk/releases/latest")
        .set("User-Agent", "MyDesk-updater")
        .set("Accept", "application/vnd.github+json")
        .timeout(std::time::Duration::from_secs(8))
        .call()
        .ok()?;
    let v: serde_json::Value = serde_json::from_str(&resp.into_string().ok()?).ok()?;
    let tag = v["tag_name"].as_str()?.to_string();
    if ver(&tag) <= ver(env!("CARGO_PKG_VERSION")) {
        return None;
    }
    let url = v["assets"].as_array()?.iter().filter_map(|a| a["browser_download_url"].as_str()).find(|u| u.to_lowercase().ends_with("-setup.exe"))?.to_string();
    dlog(&format!("update available: {tag}"));
    Some(UpdateInfo { version: tag.trim_start_matches(['v', 'V']).to_string(), url, notes: v["body"].as_str().unwrap_or("").to_string() })
}

/// Downloads the new installer, installs it quietly once MyDesk has closed, then starts MyDesk again.
#[tauri::command]
async fn install_update(app: AppHandle, url: String) -> Result<(), String> {
    use std::io::Read;
    use std::os::windows::process::CommandExt;
    if !url.starts_with("https://github.com/NOAM2509S/MyDesk/releases/download/") {
        return Err("Not a MyDesk download".into());
    }
    let resp = ureq::get(&url).set("User-Agent", "MyDesk-updater").timeout(std::time::Duration::from_secs(120)).call().map_err(|e| e.to_string())?;
    let mut bytes = Vec::new();
    resp.into_reader().take(200 * 1024 * 1024).read_to_end(&mut bytes).map_err(|e| e.to_string())?;
    if bytes.len() < 100_000 || &bytes[..2] != b"MZ" {
        return Err("The download did not look like an installer".into());
    }
    let dir = std::env::temp_dir().join("MyDeskUpdate");
    let _ = std::fs::create_dir_all(&dir);
    let setup = dir.join("MyDesk-setup.exe");
    std::fs::write(&setup, &bytes).map_err(|e| e.to_string())?;
    let me = std::env::current_exe().map_err(|e| e.to_string())?;
    // wait for MyDesk to close, install silently, start the new MyDesk
    let script = format!("timeout /t 2 /nobreak >nul & \"{}\" /S & start \"\" \"{}\" --hidden", setup.display(), me.display());
    std::process::Command::new("cmd").args(["/c", &script]).creation_flags(0x0800_0000 | 0x0000_0008).spawn().map_err(|e| e.to_string())?;
    dlog("update: installer started, closing");
    let a2 = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(300));
        a2.exit(0);
    });
    Ok(())
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

fn main() {
    // helper modes that run without any window (before the single-instance check)
    {
        let args: Vec<String> = std::env::args().collect();
        if args.iter().any(|a| a == "--restore-taskbar") {
            extras::taskbar_restore_force();
            return;
        }
        if let Some(i) = args.iter().position(|a| a == "--guard") {
            if let Some(pid) = args.get(i + 1).and_then(|p| p.parse::<u32>().ok()) {
                extras::guard_main(pid);
            }
            return;
        }
    }
    // must happen before anything else: the second instance (started by a
    // taskbar click) hands its foreground rights to the running one.
    win::allow_foreground();
    win::set_process_aumid(APP_ID);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            dlog(&format!("second instance argv={:?}", argv));
            if let Some(g) = group_arg(&argv) {
                trigger(app, g, false);
            } else {
                show_main(app);
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec!["--hidden"])))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, sc, ev| {
                    if ev.state() == ShortcutState::Pressed {
                        let g = app.state::<St>().hotkeys.lock().unwrap().get(&sc.id()).cloned();
                        if let Some(g) = g {
                            match g.as_str() {
                                "__ontop__" => extras::toggle_on_top(),
                                "__center__" => extras::center_window(),
                                "__fade__" => extras::fade_window(),
                                "__color__" => extras::pick_color(app),
                                _ => trigger(app, g, true),
                            }
                        }
                    }
                })
                .build(),
        )
        .manage(St {
            pending: Mutex::new(None),
            anchor: Mutex::new((0, 0, true)),
            anchor_side: Mutex::new(String::new()),
            last_hide: Mutex::new((Instant::now(), String::new())),
            shown_at: Mutex::new(None),
            current: Mutex::new(String::new()),
            hotkeys: Mutex::new(HashMap::new()),
        })
        .invoke_handler(tauri::generate_handler![
            extras::apply_extras,
            extras::desk_save,
            extras::dock_layout,
            extras::open_group_at,
            extras::window_effect,
            extras::running_apps,
            extras::dock_activate,
            extras::dock_running,
            extras::dock_key,
            extras::app_action,
            extras::note_load,
            extras::note_save,
            list_taskbar_pins,
            accent_colors,
            check_paths,
            get_usage,
            bump_usage,
            load_config,
            save_config,
            popup_take,
            popup_show,
            popup_hide,
            list_apps,
            get_icons,
            launch,
            reveal,
            make_shortcut,
            pinned_state,
            delete_group_files,
            pick_files,
            pick_image,
            set_hotkeys,
            get_autostart,
            set_autostart,
            open_manager,
            preview_group,
            quit_app,
            log,
            list_folder,
            fetch_favicon,
            export_backup,
            import_backup,
            known_folder,
            check_update,
            install_update,
            app_version
        ])
        .setup(|app| {
            win::com();
            let h = app.handle().clone();
            watch_outside_clicks(h.clone());
            extras::start_watcher(h.clone());
            {
                let raw = load_config(h.clone());
                let ex = serde_json::from_str::<serde_json::Value>(&raw).ok().and_then(|v| v.get("settings").and_then(|s| s.get("extras")).cloned());
                if let Some(ex) = ex {
                    let h2 = h.clone();
                    // a moment later, so the main windows exist first
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(800));
                        extras::apply(&h2, &ex.to_string());
                    });
                }
            }
            let open = MenuItem::with_id(app, "open", "Open MyDesk", true, None::<&str>)?;
            let sep = PredefinedMenuItem::separator(app)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &sep, &quit])?;
            TrayIconBuilder::with_id("tray")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("MyDesk")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, ev| match ev.id().as_ref() {
                    "open" => show_main(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, ev| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;

            let args: Vec<String> = std::env::args().collect();
            dlog(&format!("start args={:?}", args));
            if let Some(g) = group_arg(&args) {
                trigger(&h, g, false);
            } else if !args.iter().any(|a| a == "--hidden") {
                show_main(&h);
            }
            Ok(())
        })
        .on_window_event(|window, event| match (window.label(), event) {
            ("main", WindowEvent::CloseRequested { api, .. }) => {
                api.prevent_close();
                let _ = window.hide();
            }
            ("popup", WindowEvent::Focused(f)) => {
                dlog(&format!("popup focused={f}"));
                if *f {
                    return;
                }
                let app = window.app_handle();
                let shown = *app.state::<St>().shown_at.lock().unwrap();
                // right after opening, the taskbar / other app can steal focus
                // back for a moment: grab it again instead of closing
                if let Some(t) = shown {
                    if t.elapsed().as_millis() < 700 {
                        if let Ok(h) = window.hwnd() {
                            win::force_foreground(h);
                        }
                        return;
                    }
                }
                hide_popup(app, "lost focus");
            }
            _ => {}
        })
        .build(tauri::generate_context!())
        .expect("error while running MyDesk")
        .run(|_, ev| {
            // never leave the user without a taskbar
            if let tauri::RunEvent::Exit = ev {
                extras::appbar_remove();
                extras::taskbar_restore();
            }
        });
}
