// MyDesk extras: desktop groups, dock, hot corners, groups menu (middle click on the desktop).
// Every one of them is off until the user turns it on. By NOAM2509_S
use crate::{dlog, trigger, win, St};
use serde::Deserialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Dock {
    pub on: bool,
    pub pos: String,      // bottom | left | right | top
    pub autohide: bool,
    pub replace: bool,
    #[serde(rename = "allScreens", default = "yes")]
    pub all_screens: bool,
}
#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Awake {
    pub on: bool,
    pub screen: bool,
}
#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Corners {
    pub on: bool,
    pub tl: String,
    pub tr: String,
    pub bl: String,
    pub br: String,
    pub delay: u64,
}
#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Menu {
    pub on: bool,
    pub middle: bool,
}
#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Desktop {
    pub on: bool,
    pub groups: Vec<String>,
}
#[derive(Deserialize, Clone, Default, Debug)]
#[serde(default)]
pub struct Extras {
    pub desktop: Desktop,
    pub dock: Dock,
    pub corners: Corners,
    pub menu: Menu,
    pub awake: Awake,
}

fn yes() -> bool {
    true
}

pub static EX: Mutex<Option<Extras>> = Mutex::new(None);
static DOCK_SIZE: Mutex<(f64, f64)> = Mutex::new((0.0, 0.0));
static DOCK_BAR: Mutex<f64> = Mutex::new(0.0);
/// the bar inside the dock window (logical x, y, w, h); everything else lets clicks through
static DOCK_HIT: Mutex<(f64, f64, f64, f64)> = Mutex::new((0.0, 0.0, 0.0, 0.0));
static DOCK_CLICK: Mutex<Vec<(String, bool)>> = Mutex::new(Vec::new());
static DOCK_SHOWN: AtomicBool = AtomicBool::new(false);
static FS_HIDDEN: Mutex<Vec<usize>> = Mutex::new(Vec::new());
static MIDDLE: AtomicBool = AtomicBool::new(false);
static HOOK: AtomicBool = AtomicBool::new(false);

fn ex() -> Extras {
    EX.lock().unwrap().clone().unwrap_or_default()
}

/// Called by the manager every time the settings change. Async on purpose: creating windows
/// from a synchronous command (which runs on the main thread) deadlocks on Windows.
#[tauri::command]
pub async fn apply_extras(app: AppHandle, json: String) {
    apply(&app, &json);
}

/// Applies the extras settings. Must NOT be called on the main thread.
pub fn apply(app: &AppHandle, json: &str) {
    let app = app.clone();
    let e: Extras = serde_json::from_str(json).unwrap_or_default();
    dlog(&format!("apply_extras {:?}", e));
    *EX.lock().unwrap() = Some(e.clone());
    MIDDLE.store(e.menu.on && e.menu.middle, Ordering::SeqCst);
    if e.menu.on && e.menu.middle {
        start_mouse_hook(app.clone());
    }
    // ---- desktop groups: one small window per chosen group ----
    let want: Vec<String> = if e.desktop.on { e.desktop.groups.clone() } else { vec![] };
    for (label, w) in app.webview_windows() {
        if let Some(id) = label.strip_prefix("desk-") {
            if !want.iter().any(|g| crate::clean_id(g) == id) {
                let _ = w.close();
            }
        }
    }
    for g in want {
        let id = crate::clean_id(&g);
        let label = format!("desk-{id}");
        if let Some(w) = app.get_webview_window(&label) {
            let _ = w.emit("desk-refresh", ());
            continue;
        }
        let pos = desk_pos_of(&app, &id);
        let (x, y, w, h) = pos.unwrap_or((120.0 + 30.0 * (app.webview_windows().len() as f64), 120.0, 340.0, 240.0));
        let b = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(format!("desk.html?id={id}").into()))
            .title("MyDesk desktop group")
            .decorations(false)
            .transparent(true)
            .skip_taskbar(true)
            .resizable(true)
            .shadow(false)
            .always_on_bottom(true)
            .focused(false)
            .visible(false)
            .inner_size(w, h)
            .position(x, y);
        match b.build() {
            Ok(win) => {
                let _ = win.set_effects(tauri::window::EffectsBuilder::new().effect(tauri::window::Effect::Acrylic).build());
                let _ = win.show();
            }
            Err(err) => dlog(&format!("desk window failed: {err}")),
        }
    }
    // ---- dock: one per screen ("dock" on the main screen, "dock-1", "dock-2" on the others) ----
    let n = if !e.dock.on { 0 } else if e.dock.all_screens { win::monitors().len() } else { 1 };
    let want: Vec<String> = (0..n).map(dock_label).collect();
    for (label, w) in app.webview_windows() {
        if (label == "dock" || label.starts_with("dock-")) && !want.contains(&label) {
            let _ = w.close();
        }
    }
    for label in want {
        if let Some(w) = app.get_webview_window(&label) {
            if e.dock.autohide {
                let _ = w.hide();
                DOCK_SHOWN.store(false, Ordering::SeqCst);
            }
            let _ = w.emit("dock-refresh", ());
            continue;
        }
        let b = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("dock.html".into()))
            .title("MyDesk dock")
            .decorations(false)
            .transparent(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .always_on_top(true)
            .focused(false)
            .visible(false)
            .inner_size(400.0, 90.0);
        if let Err(err) = b.build() {
            dlog(&format!("dock window failed: {err}"));
        }
    }
    AWAKE.store(e.awake.on, Ordering::SeqCst);
    AWAKE_SCREEN.store(e.awake.screen, Ordering::SeqCst);
    if e.awake.on {
        start_awake();
    }
    if e.dock.on && e.dock.replace {
        taskbar_hide();
    } else {
        taskbar_restore();
    }
    if !(e.dock.on && e.dock.replace && !e.dock.autohide) {
        appbar_remove();
    }
}

// ---------------- desktop group positions (kept apart from the config) ----------------

fn desk_file(app: &AppHandle) -> std::path::PathBuf {
    app.path().app_data_dir().unwrap_or_default().join("desktop.json")
}
fn desk_pos_of(app: &AppHandle, id: &str) -> Option<(f64, f64, f64, f64)> {
    let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(desk_file(app)).ok()?).ok()?;
    let p = v.get(id)?;
    Some((p["x"].as_f64()?, p["y"].as_f64()?, p["w"].as_f64()?, p["h"].as_f64()?))
}
/// Remembers where the user put a desktop group (logical pixels).
#[tauri::command]
pub fn desk_save(app: AppHandle, id: String, x: f64, y: f64, w: f64, h: f64) {
    let f = desk_file(&app);
    let mut v: serde_json::Value = std::fs::read_to_string(&f).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or(serde_json::json!({}));
    v[crate::clean_id(&id)] = serde_json::json!({ "x": x, "y": y, "w": w, "h": h });
    let _ = std::fs::write(f, v.to_string());
}

// ---------------- dock ----------------

/// The dock tells us how big its content is; we place it at the screen edge.
#[tauri::command]
pub fn dock_layout(app: AppHandle, w: f64, h: f64, bar: Option<f64>, hit: Option<Vec<f64>>) {
    *DOCK_SIZE.lock().unwrap() = (w, h);
    if let Some(r) = hit.filter(|r| r.len() == 4) {
        *DOCK_HIT.lock().unwrap() = (r[0], r[1], r[2], r[3]);
    }
    *DOCK_BAR.lock().unwrap() = bar.unwrap_or(0.0);
    let e = ex();
    if !e.dock.autohide || DOCK_SHOWN.load(Ordering::SeqCst) {
        place_dock(&app, true);
    }
}

fn dock_label(i: usize) -> String {
    if i == 0 { "dock".into() } else { format!("dock-{i}") }
}
fn dock_index(label: &str) -> usize {
    label.strip_prefix("dock-").and_then(|n| n.parse().ok()).unwrap_or(0)
}
fn dock_windows(app: &AppHandle) -> Vec<(usize, tauri::WebviewWindow)> {
    app.webview_windows().into_iter().filter(|(l, _)| l == "dock" || l.starts_with("dock-")).map(|(l, w)| (dock_index(&l), w)).collect()
}

/// Where the dock on screen number `i` goes.
fn dock_rect(e: &Extras, i: usize) -> Option<(i32, i32, i32, i32, win::Area)> {
    let (w, h) = *DOCK_SIZE.lock().unwrap();
    if w <= 0.0 {
        return None;
    }
    let mons = win::monitors();
    let a = *mons.get(i).unwrap_or(&mons[0]);
    let (pw, ph) = ((w * a.scale) as i32, (h * a.scale) as i32);
    let k = if e.dock.replace { a.mon } else { a.work };
    let (x, y) = match e.dock.pos.as_str() {
        "left" => (k.left, k.top + (k.bottom - k.top - ph) / 2),
        "right" => (k.right - pw, k.top + (k.bottom - k.top - ph) / 2),
        "top" => (k.left + (k.right - k.left - pw) / 2, k.top),
        _ => (k.left + (k.right - k.left - pw) / 2, k.bottom - ph),
    };
    Some((x, y, pw, ph, a))
}

fn place_dock(app: &AppHandle, show: bool) {
    let e = ex();
    for (i, w) in dock_windows(app) {
        let Some((x, y, pw, ph, _)) = dock_rect(&e, i) else { continue };
        let _ = w.set_size(PhysicalSize::new(pw.max(1) as u32, ph.max(1) as u32));
        let _ = w.set_position(PhysicalPosition::new(x, y));
        let Ok(h) = w.hwnd() else { continue };
        if i == 0 {
            DOCK_HWND.store(h.0 as isize, Ordering::SeqCst);
        }
        // clicking the dock must not take focus from the app you are using (like the taskbar)
        unsafe {
            use windows::Win32::UI::WindowsAndMessaging::*;
            let ex = GetWindowLongW(h, GWL_EXSTYLE) as u32;
            if ex & WS_EX_NOACTIVATE.0 == 0 {
                SetWindowLongW(h, GWL_EXSTYLE, (ex | WS_EX_NOACTIVATE.0) as i32);
            }
        }
        if show && !FS_HIDDEN.lock().unwrap().contains(&i) {
            win::show_no_activate(h);
            let _ = w.emit("dock-shown", ());
        }
    }
    if show {
        DOCK_SHOWN.store(true, Ordering::SeqCst);
    }
}

fn hide_dock(app: &AppHandle) {
    for (_, w) in dock_windows(app) {
        let _ = w.emit("dock-hiding", ());
        let w2 = w.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(160));
            if !DOCK_SHOWN.load(Ordering::SeqCst) {
                let _ = w2.hide();
            }
        });
    }
    DOCK_SHOWN.store(false, Ordering::SeqCst);
}

/// Screens where a game or video is fullscreen right now: the dock gets out of the way there.
fn fullscreen_screens(app: &AppHandle) -> Vec<usize> {
    use windows::Win32::UI::WindowsAndMessaging::*;
    let fg = unsafe { GetForegroundWindow() };
    if fg.0.is_null() {
        return vec![];
    }
    let mut buf = [0u16; 64];
    let n = unsafe { GetClassNameW(fg, &mut buf) };
    let cls = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
    if matches!(cls.as_str(), "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd") {
        return vec![];
    }
    let mut pid = 0u32;
    unsafe { GetWindowThreadProcessId(fg, Some(&mut pid)) };
    if pid == std::process::id() {
        return vec![];
    }
    let mut r = windows::Win32::Foundation::RECT::default();
    if unsafe { GetWindowRect(fg, &mut r) }.is_err() {
        return vec![];
    }
    let _ = app;
    win::monitors().iter().enumerate().filter(|(_, a)| r.left <= a.mon.left && r.top <= a.mon.top && r.right >= a.mon.right && r.bottom >= a.mon.bottom).map(|(i, _)| i).collect()
}

/// Opens a group's popup next to a point on the screen (used by the dock and desktop groups).
#[tauri::command]
pub fn open_group_at(app: AppHandle, id: String, x: i32, y: i32, side: String) {
    let st = app.state::<St>();
    *st.anchor.lock().unwrap() = (x, y, true);
    *st.anchor_side.lock().unwrap() = side;
    *st.pending.lock().unwrap() = Some(id.clone());
    let _ = app.emit_to("popup", "show-group", id);
}

// ---------------- watcher: dock auto-hide + hot corners ----------------

fn corner_action(app: &AppHandle, act: &str) {
    dlog(&format!("hot corner: {act}"));
    match act {
        "desktop" => win::send_keys(&[0x5B, 0x44]),  // Win + D
        "taskview" => win::send_keys(&[0x5B, 0x09]), // Win + Tab
        "start" => win::send_keys(&[0x5B]),
        "lock" => win::lock(),
        "monitor" => win::monitor_off(),
        "mydesk" => crate::show_main(app),
        "menu" => trigger(app, "__menu__".into(), true),
        "search" => trigger(app, "__search__".into(), true),
        "downloads" => trigger(app, "__downloads__".into(), true),
        g if g.starts_with("group:") => trigger(app, g[6..].to_string(), true),
        _ => {}
    }
}

pub fn start_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let mut corner_since: Option<(char, Instant)> = None;
        let mut fired = false;
        let mut away_since: Option<Instant> = None;
        let mut tick: u32 = 0;
        loop {
            std::thread::sleep(Duration::from_millis(30));
            let e = ex();
            let (cx, cy) = win::cursor();
            tick = tick.wrapping_add(1);
            if TB_HIDDEN.load(Ordering::SeqCst) {
                if tick % 15 == 0 {
                    taskbar_hide();
                }
            }
            // ---- hot corners ----
            if e.corners.on {
                let a = win::area_at(cx, cy);
                let m = a.mon;
                let t = 2;
                let c = if cx <= m.left + t && cy <= m.top + t { Some('a') }
                    else if cx >= m.right - 1 - t && cy <= m.top + t { Some('b') }
                    else if cx <= m.left + t && cy >= m.bottom - 1 - t { Some('c') }
                    else if cx >= m.right - 1 - t && cy >= m.bottom - 1 - t { Some('d') }
                    else { None };
                match (c, corner_since) {
                    (Some(k), Some((p, since))) if k == p => {
                        if !fired && since.elapsed().as_millis() as u64 >= e.corners.delay.max(50) {
                            fired = true;
                            let act = match k { 'a' => e.corners.tl.clone(), 'b' => e.corners.tr.clone(), 'c' => e.corners.bl.clone(), _ => e.corners.br.clone() };
                            if !act.is_empty() && act != "none" {
                                let a2 = app.clone();
                                let _ = app.run_on_main_thread(move || corner_action(&a2, &act));
                            }
                        }
                    }
                    (Some(k), _) => { corner_since = Some((k, Instant::now())); fired = false; }
                    (None, _) => { corner_since = None; fired = false; }
                }
            }
            // ---- dock: only the bar takes clicks, the room around it lets them through ----
            if e.dock.on {
                let (hx, hy, hw, hh) = *DOCK_HIT.lock().unwrap();
                if tick % 33 == 0 {
                    // re-check now and then (a dock window may have been made again)
                    DOCK_CLICK.lock().unwrap().clear();
                }
                if hw > 0.0 {
                    for (_, w) in dock_windows(&app) {
                        let (Ok(p), Ok(f)) = (w.outer_position(), w.scale_factor()) else { continue };
                        let m = 3.0;
                        let x0 = p.x as f64 + (hx - m) * f;
                        let y0 = p.y as f64 + (hy - m) * f;
                        let inside = (cx as f64) >= x0 && (cx as f64) <= x0 + (hw + 2.0 * m) * f && (cy as f64) >= y0 && (cy as f64) <= y0 + (hh + 2.0 * m) * f;
                        let label = w.label().to_string();
                        let mut st = DOCK_CLICK.lock().unwrap();
                        let prev = st.iter().find(|(l, _)| *l == label).map(|(_, v)| *v);
                        if prev != Some(inside) {
                            // our own switch: Tauri's set_ignore_cursor_events rewrites the whole window style and hides the window
                            if let Ok(h) = w.hwnd() {
                                win::click_through(h, !inside);
                            }
                            if !inside {
                                let _ = w.emit("dock-leave", ());
                            }
                            st.retain(|(l, _)| *l != label);
                            st.push((label, inside));
                        }
                    }
                }
            }
            // ---- dock over a fullscreen game: hide it on that screen ----
            if e.dock.on && tick % 10 == 0 {
                let fs = fullscreen_screens(&app);
                let mut cur = FS_HIDDEN.lock().unwrap();
                if *cur != fs {
                    let shown = !e.dock.autohide || DOCK_SHOWN.load(Ordering::SeqCst);
                    for (i, w) in dock_windows(&app) {
                        if let Ok(h) = w.hwnd() {
                            if fs.contains(&i) {
                                unsafe { let _ = windows::Win32::UI::WindowsAndMessaging::ShowWindow(h, windows::Win32::UI::WindowsAndMessaging::SW_HIDE); }
                            } else if cur.contains(&i) && shown {
                                win::show_no_activate(h);
                            }
                        }
                    }
                    *cur = fs;
                }
            }
            // ---- dock auto-hide ----
            if e.dock.on && e.dock.autohide {
                let mut at_edge = false;
                let mut inside = false;
                let n = dock_windows(&app).len().max(1);
                for i in 0..n {
                    let Some((x, y, pw, ph, a)) = dock_rect(&e, i) else { continue };
                    let m = a.mon;
                    let k = a.work;
                    let edge = 3;
                    // reveal when the mouse touches the edge where the dock lives
                    at_edge |= match e.dock.pos.as_str() {
                        "left" => cx <= m.left + edge && cy >= y && cy <= y + ph,
                        "right" => cx >= m.right - 1 - edge && cy >= y && cy <= y + ph,
                        "top" => cy <= m.top + edge && cx >= x && cx <= x + pw,
                        _ => (cy >= m.bottom - 1 - edge || (cy >= k.bottom - edge && cy <= k.bottom)) && cx >= x && cx <= x + pw,
                    };
                    inside |= cx >= x - 20 && cx <= x + pw + 20 && cy >= y - 20 && cy <= y + ph + 20;
                }
                let popup_open = app.state::<St>().shown_at.lock().unwrap().is_some();
                if !DOCK_SHOWN.load(Ordering::SeqCst) {
                    if at_edge {
                        let a2 = app.clone();
                        let _ = app.run_on_main_thread(move || place_dock(&a2, true));
                        away_since = None;
                    }
                } else if inside || popup_open {
                    away_since = None;
                } else {
                    let since = *away_since.get_or_insert_with(Instant::now);
                    if since.elapsed().as_millis() > 500 {
                        away_since = None;
                        let a2 = app.clone();
                        let _ = app.run_on_main_thread(move || hide_dock(&a2));
                    }
                }
            }
        }
    });
}

// ---------------- middle click on the desktop opens the groups menu ----------------

static HOOK_APP: Mutex<Option<AppHandle>> = Mutex::new(None);

unsafe extern "system" fn mouse_proc(code: i32, wp: windows::Win32::Foundation::WPARAM, lp: windows::Win32::Foundation::LPARAM) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::WindowsAndMessaging::*;
    if code >= 0 && wp.0 as u32 == WM_MBUTTONUP && MIDDLE.load(Ordering::SeqCst) {
        let info = &*(lp.0 as *const MSLLHOOKSTRUCT);
        if win::is_desktop_at(info.pt.x, info.pt.y) {
            if let Some(app) = HOOK_APP.lock().unwrap().clone() {
                let a2 = app.clone();
                let _ = app.run_on_main_thread(move || trigger(&a2, "__menu__".into(), true));
            }
        }
    }
    CallNextHookEx(None, code, wp, lp)
}

fn start_mouse_hook(app: AppHandle) {
    *HOOK_APP.lock().unwrap() = Some(app);
    if HOOK.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| unsafe {
        use windows::Win32::UI::WindowsAndMessaging::*;
        let h = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), None, 0);
        if h.is_err() {
            HOOK.store(false, Ordering::SeqCst);
            return;
        }
        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}

/// Glass / frosted / mica / solid behind a MyDesk window, tinted for light or dark.
#[tauri::command]
pub fn window_effect(app: AppHandle, label: String, style: String, light: bool) {
    use tauri::window::{Color, Effect, EffectsBuilder};
    let Some(w) = app.get_webview_window(&label) else { return };
    let tint = if light { Color(243, 243, 243, 60) } else { Color(24, 24, 28, 90) };
    let fx = match style.as_str() {
        "solid" => None,
        "mica" => Some(if light { Effect::MicaLight } else { Effect::MicaDark }),
        _ => Some(Effect::Acrylic),
    };
    match fx {
        Some(e) => {
            let _ = w.set_effects(EffectsBuilder::new().effect(e).color(tint).build());
        }
        None => {
            let _ = w.set_effects(None);
        }
    }
}

// ---------------- dock apps: running dots + click to bring to front (like a Mac) ----------------

/// Every normal app window on screen with the full path of its program.
fn app_windows() -> Vec<(isize, String)> {
    use windows::Win32::Foundation::{CloseHandle, HWND, LPARAM};
    use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows::Win32::System::Threading::*;
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe extern "system" fn cb(h: HWND, lp: LPARAM) -> windows::core::BOOL {
        let out = &mut *(lp.0 as *mut Vec<(isize, String)>);
        if !IsWindowVisible(h).as_bool() || GetWindowTextLengthW(h) == 0 {
            return true.into();
        }
        if GetWindow(h, GW_OWNER).map(|o| !o.0.is_null()).unwrap_or(false) {
            return true.into();
        }
        if (GetWindowLongW(h, GWL_EXSTYLE) as u32) & WS_EX_TOOLWINDOW.0 != 0 {
            return true.into();
        }
        let mut cloaked = 0u32;
        let _ = DwmGetWindowAttribute(h, DWMWA_CLOAKED, &mut cloaked as *mut u32 as *mut _, 4);
        if cloaked != 0 {
            return true.into();
        }
        let mut buf = [0u16; 64];
        let n = GetClassNameW(h, &mut buf);
        let cls = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
        if matches!(cls.as_str(), "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "Progman" | "WorkerW") {
            return true.into();
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(h, Some(&mut pid));
        if pid == std::process::id() {
            return true.into();
        }
        if let Ok(p) = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            let mut b = [0u16; 520];
            let mut len = b.len() as u32;
            if QueryFullProcessImageNameW(p, PROCESS_NAME_WIN32, windows::core::PWSTR(b.as_mut_ptr()), &mut len).is_ok() {
                // "program path\u{1}app id": the app id is what the taskbar itself groups by
                out.push((h.0 as isize, format!("{}\u{1}{}", String::from_utf16_lossy(&b[..len as usize]).to_lowercase(), win::window_aumid(h))));
            }
            let _ = CloseHandle(p);
        }
        true.into()
    }
    win::com();
    let mut out: Vec<(isize, String)> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(cb), LPARAM(&mut out as *mut _ as isize));
    }
    out
}

/// Does a dock/group target (exe, shortcut or Start-menu app id) belong to this program?
fn target_matches(target: &str, key: &str) -> bool {
    let mut kp = key.split('\u{1}');
    let exe = kp.next().unwrap_or("");
    let aumid = kp.next().unwrap_or("");
    let t = target.trim().to_lowercase().replace('/', "\\");
    if t.is_empty() || t.starts_with("http") {
        return false;
    }
    if t == exe {
        return true;
    }
    let exe_name = exe.rsplit('\\').next().unwrap_or(exe);
    // browsers host web apps (YouTube, ...) in the same program: only the app id can tell them apart
    let browser = matches!(exe_name, "chrome.exe" | "msedge.exe" | "brave.exe" | "opera.exe" | "vivaldi.exe" | "chrome_proxy.exe" | "msedge_proxy.exe" | "applicationframehost.exe");
    // a Start-menu app: its id is the app id
    if let Some(id) = t.strip_prefix("shell:appsfolder\\") {
        if !aumid.is_empty() && id == aumid {
            return true;
        }
    }
    // a shortcut: same app id as the window, or the program it starts
    if t.ends_with(".lnk") {
        let (real, args, lid) = win::lnk_info(target.trim());
        if !lid.is_empty() && !aumid.is_empty() {
            if lid == aumid {
                return true;
            }
            if browser {
                return false;
            }
        }
        if browser && (args.contains("--app-id") || args.contains("--profile-directory") && lid.contains("_crx_")) {
            return false;
        }
        if !real.is_empty() && real == exe {
            return !browser || aumid.is_empty() || !aumid.contains("_crx_");
        }
        // Discord, Slack and other apps that start through Update.exe --processStart X.exe
        if let Some(i) = args.find("--processstart") {
            let x = args[i + 14..].trim().trim_matches('"');
            let x = x.split(|c: char| c == ' ' || c == '"').next().unwrap_or("");
            if !x.is_empty() && x == exe_name {
                return true;
            }
        }
    }
    if browser && aumid.contains("_crx_") {
        return false;
    }
    let stem = exe_name.trim_end_matches(".exe");
    let last = t.rsplit('\\').next().unwrap_or(&t);
    if last == exe_name {
        return true;
    }
    // Start-menu ids look like "Company.App_xxxx!App" or "com.squirrel.Discord.Discord"
    let id = last.split('!').next().unwrap_or(last);
    let id = id.split('_').next().unwrap_or(id);
    let id = id.trim_end_matches(".lnk").trim_end_matches(".exe");
    if id == stem || id.replace(' ', "") == stem {
        return true;
    }
    stem.len() >= 4 && id.split(|c: char| c == '.' || c == ' ' || c == '-').any(|p| p == stem)
}

/// For each target: is that program open right now?
#[tauri::command]
pub fn running_apps(targets: Vec<String>) -> Vec<bool> {
    let wins = app_windows();
    targets.iter().map(|t| wins.iter().any(|(_, exe)| target_matches(t, exe))).collect()
}

/// Mac dock click: bring the app to the front if it is open (minimize it if it already is in
/// front), or start it. Returns "focused", "minimized" or "launched".
#[tauri::command]
pub async fn dock_activate(target: String) -> Result<String, String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::*;
    let wins = app_windows();
    if let Some((h, _)) = wins.iter().find(|(_, exe)| target_matches(&target, exe)) {
        let h = HWND(*h as *mut _);
        unsafe {
            if GetForegroundWindow() == h && !IsIconic(h).as_bool() {
                let _ = ShowWindow(h, SW_MINIMIZE);
                return Ok("minimized".into());
            }
            if IsIconic(h).as_bool() {
                let _ = ShowWindow(h, SW_RESTORE);
            }
        }
        win::force_foreground(h);
        return Ok("focused".into());
    }
    // not open: the dock starts it through the normal launch command (on the main thread)
    Ok("launch".into())
}

// ---------------- replace the Windows taskbar ----------------
// The taskbar is set to auto-hide (so windows get the whole screen) and its window is hidden.
// The original setting is kept in a small file, so it comes back even after a crash.

static TB_HIDDEN: AtomicBool = AtomicBool::new(false);
static DOCK_HWND: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);
static APPBAR: AtomicBool = AtomicBool::new(false);

fn tb_state_file() -> std::path::PathBuf {
    std::path::PathBuf::from(std::env::var_os("APPDATA").unwrap_or_default()).join("com.noam2509s.mydesk").join("taskbar-state.txt")
}

fn tray_windows() -> Vec<windows::Win32::Foundation::HWND> {
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe extern "system" fn cb(h: HWND, lp: LPARAM) -> windows::core::BOOL {
        let out = &mut *(lp.0 as *mut Vec<HWND>);
        let mut buf = [0u16; 64];
        let n = GetClassNameW(h, &mut buf);
        let cls = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
        if cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" {
            out.push(h);
        }
        true.into()
    }
    let mut out: Vec<HWND> = Vec::new();
    unsafe {
        let _ = EnumWindows(Some(cb), LPARAM(&mut out as *mut _ as isize));
    }
    out
}

fn appbar_state(set: Option<u32>) -> u32 {
    use windows::Win32::UI::Shell::*;
    let tray = tray_windows().into_iter().next();
    let mut d = APPBARDATA { cbSize: std::mem::size_of::<APPBARDATA>() as u32, ..Default::default() };
    if let Some(t) = tray {
        d.hWnd = t;
    }
    unsafe {
        match set {
            Some(v) => {
                d.lParam = windows::Win32::Foundation::LPARAM(v as isize);
                SHAppBarMessage(ABM_SETSTATE, &mut d);
                v
            }
            None => SHAppBarMessage(ABM_GETSTATE, &mut d) as u32,
        }
    }
}

pub fn taskbar_hide() {
    use windows::Win32::UI::WindowsAndMessaging::*;
    if !TB_HIDDEN.swap(true, Ordering::SeqCst) {
        let f = tb_state_file();
        start_guard();
        match std::fs::read_to_string(&f).ok().and_then(|s| s.trim().parse::<u32>().ok()) {
            // an older MyDesk set the taskbar to auto-hide: put the user's setting back
            Some(orig) => {
                appbar_state(Some(orig));
            }
            None => {
                let _ = std::fs::write(&f, appbar_state(None).to_string());
            }
        }
        dlog("taskbar hidden (dock replaces it)");
    }
    for h in tray_windows() {
        unsafe {
            if IsWindowVisible(h).as_bool() {
                let _ = ShowWindow(h, SW_HIDE);
            }
        }
    }
}

/// Puts the Windows taskbar back exactly as it was. Safe to call any time.
pub fn taskbar_restore() {
    use windows::Win32::UI::WindowsAndMessaging::*;
    let f = tb_state_file();
    let was = TB_HIDDEN.swap(false, Ordering::SeqCst);
    if !was && !f.exists() {
        return;
    }
    // only touch the auto-hide setting if we saved the user's own value
    if let Some(orig) = std::fs::read_to_string(&f).ok().and_then(|s| s.trim().parse::<u32>().ok()) {
        appbar_state(Some(orig));
    }
    for h in tray_windows() {
        unsafe {
            let _ = ShowWindow(h, SW_SHOWNA);
        }
    }
    let _ = std::fs::remove_file(f);
    dlog("taskbar restored");
}

/// Reserves the dock's strip of the screen (like the taskbar does), so maximized windows end above it.
fn appbar_set(hwnd: windows::Win32::Foundation::HWND, edge: &str, r: (i32, i32, i32, i32)) {
    use windows::Win32::UI::Shell::*;
    let mut d = APPBARDATA { cbSize: std::mem::size_of::<APPBARDATA>() as u32, hWnd: hwnd, uCallbackMessage: 0x0400 + 77, ..Default::default() };
    unsafe {
        if !APPBAR.swap(true, Ordering::SeqCst) {
            SHAppBarMessage(ABM_NEW, &mut d);
        }
        d.uEdge = match edge { "left" => ABE_LEFT, "right" => ABE_RIGHT, "top" => ABE_TOP, _ => ABE_BOTTOM };
        d.rc = windows::Win32::Foundation::RECT { left: r.0, top: r.1, right: r.2, bottom: r.3 };
        SHAppBarMessage(ABM_SETPOS, &mut d);
    }
}
pub fn appbar_remove() {
    use windows::Win32::UI::Shell::*;
    if !APPBAR.swap(false, Ordering::SeqCst) {
        return;
    }
    let h = DOCK_HWND.load(Ordering::SeqCst);
    let mut d = APPBARDATA { cbSize: std::mem::size_of::<APPBARDATA>() as u32, hWnd: windows::Win32::Foundation::HWND(h as *mut _), ..Default::default() };
    unsafe {
        SHAppBarMessage(ABM_REMOVE, &mut d);
    }
}

/// Buttons on the dock that stand in for the taskbar: Start, quick settings, notifications.
#[tauri::command]
pub fn dock_key(what: String) {
    match what.as_str() {
        "start" => win::send_keys(&[0x5B]),
        "quick" => win::send_keys(&[0x5B, 0x41]), // Win + A
        "notes" => win::send_keys(&[0x5B, 0x4E]), // Win + N
        "desktop" => win::send_keys(&[0x5B, 0x44]),
        "volup" => win::send_keys(&[0xAF]),
        "voldown" => win::send_keys(&[0xAE]),
        _ => {}
    }
}

#[derive(serde::Serialize)]
pub struct OpenApp {
    exe: String,
    title: String,
    icon: Option<String>,
    front: bool,
}
#[derive(serde::Serialize)]
pub struct DockRunning {
    pins: Vec<bool>,
    front: Vec<bool>,
    extra: Vec<OpenApp>,
}
/// Which taskbar apps are open, plus open apps that are not pinned (each program once).
#[tauri::command]
pub async fn dock_running(pins: Vec<String>) -> DockRunning {
    use windows::Win32::UI::WindowsAndMessaging::GetWindowTextW;
    let wins = app_windows();
    let flags = pins.iter().map(|t| wins.iter().any(|(_, exe)| target_matches(t, exe))).collect();
    // the program of the window in front (gets the wide bar, like on the Windows taskbar)
    let fg = unsafe { windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow() }.0 as isize;
    let fg_exe = wins.iter().find(|(h, _)| *h == fg).map(|(_, e)| e.clone()).unwrap_or_default();
    let front = pins.iter().map(|t| !fg_exe.is_empty() && target_matches(t, &fg_exe)).collect();
    let mut extra: Vec<OpenApp> = Vec::new();
    for (h, key) in &wins {
        let exe = &key.split('\u{1}').next().unwrap_or("").to_string();
        if exe.ends_with("\\mydesk.exe") || exe.ends_with("\\applicationframehost.exe") || exe.ends_with("\\textinputhost.exe") || exe.ends_with("\\shellexperiencehost.exe") || exe.ends_with("\\searchhost.exe") || exe.ends_with("\\startmenuexperiencehost.exe") {
            continue;
        }
        if pins.iter().any(|t| target_matches(t, key)) || extra.iter().any(|o| &o.exe == exe) {
            continue;
        }
        let hw = windows::Win32::Foundation::HWND(*h as *mut _);
        let mut buf = [0u16; 256];
        let n = unsafe { GetWindowTextW(hw, &mut buf) };
        // games and tools run by Java / Python / Node: use the window's own icon, not the runtime's
        let name = exe.rsplit('\\').next().unwrap_or("");
        let host = matches!(name, "java.exe" | "javaw.exe" | "python.exe" | "pythonw.exe" | "node.exe" | "py.exe" | "pyw.exe" | "electron.exe" | "rundll32.exe" | "dllhost.exe");
        let icon = if host {
            // read once per program, not on every refresh
            static ICONS: Mutex<Option<std::collections::HashMap<String, Option<String>>>> = Mutex::new(None);
            let cached = ICONS.lock().unwrap().as_ref().and_then(|m| m.get(exe).cloned());
            match cached {
                Some(v) => v,
                None => {
                    let v = win::window_icon(hw);
                    ICONS.lock().unwrap().get_or_insert_with(Default::default).insert(exe.clone(), v.clone());
                    v
                }
            }
        } else {
            None
        };
        extra.push(OpenApp { exe: exe.clone(), title: String::from_utf16_lossy(&buf[..n.max(0) as usize]), icon, front: *key == fg_exe });
    }
    DockRunning { pins: flags, front, extra }
}

// ---------------- keep the PC awake ----------------
static AWAKE: AtomicBool = AtomicBool::new(false);
static AWAKE_SCREEN: AtomicBool = AtomicBool::new(true);
static AWAKE_THREAD: AtomicBool = AtomicBool::new(false);
fn start_awake() {
    if AWAKE_THREAD.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(|| {
        use windows::Win32::System::Power::*;
        loop {
            if AWAKE.load(Ordering::SeqCst) {
                let mut f = ES_SYSTEM_REQUIRED;
                if AWAKE_SCREEN.load(Ordering::SeqCst) {
                    f |= ES_DISPLAY_REQUIRED;
                }
                unsafe { SetThreadExecutionState(f) };
            }
            std::thread::sleep(Duration::from_secs(30));
        }
    });
}

// ---------------- window tools ----------------
/// Keep the window in front above all others (press again to undo).
pub fn toggle_on_top() {
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe {
        let h = GetForegroundWindow();
        if h.0.is_null() {
            return;
        }
        let top = (GetWindowLongW(h, GWL_EXSTYLE) as u32) & WS_EX_TOPMOST.0 != 0;
        let _ = SetWindowPos(h, Some(if top { HWND_NOTOPMOST } else { HWND_TOPMOST }), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE);
        dlog(&format!("always on top: {}", !top));
    }
}

/// Right-click actions for an app in the dock.
#[tauri::command]
pub async fn app_action(target: String, what: String) {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::*;
    let wins: Vec<isize> = app_windows().into_iter().filter(|(_, exe)| target_matches(&target, exe)).map(|(h, _)| h).collect();
    match what.as_str() {
        "close" => {
            for h in wins {
                unsafe { let _ = PostMessageW(Some(HWND(h as *mut _)), WM_CLOSE, WPARAM(0), LPARAM(0)); }
            }
        }
        "min" => {
            for h in wins {
                unsafe { let _ = ShowWindow(HWND(h as *mut _), SW_MINIMIZE); }
            }
        }
        "front" => {
            for h in wins.iter().rev() {
                let h = HWND(*h as *mut _);
                unsafe {
                    if IsIconic(h).as_bool() {
                        let _ = ShowWindow(h, SW_RESTORE);
                    }
                }
                win::force_foreground(h);
            }
        }
        "reveal" => {
            let t = target.trim();
            let p = if t.to_lowercase().ends_with(".lnk") { win::lnk_target(t).unwrap_or_else(|| t.to_string()) } else { t.to_string() };
            win::reveal(&p);
        }
        _ => {}
    }
}

/// Puts the window you are using in the middle of its screen.
pub fn center_window() {
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe {
        let h = GetForegroundWindow();
        if h.0.is_null() {
            return;
        }
        if IsZoomed(h).as_bool() {
            let _ = ShowWindow(h, SW_RESTORE);
        }
        let mut r = windows::Win32::Foundation::RECT::default();
        if GetWindowRect(h, &mut r).is_err() {
            return;
        }
        let a = win::area_at((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        let k = a.work;
        let (w, hh) = ((r.right - r.left).min(k.right - k.left), (r.bottom - r.top).min(k.bottom - k.top));
        let _ = SetWindowPos(h, None, k.left + (k.right - k.left - w) / 2, k.top + (k.bottom - k.top - hh) / 2, w, hh, SWP_NOZORDER | SWP_NOACTIVATE);
    }
}

static FADED: Mutex<Vec<isize>> = Mutex::new(Vec::new());
/// Makes the window you are using see-through (press again to undo).
pub fn fade_window() {
    use windows::Win32::UI::WindowsAndMessaging::*;
    unsafe {
        let h = GetForegroundWindow();
        if h.0.is_null() {
            return;
        }
        let mut list = FADED.lock().unwrap();
        let ex = GetWindowLongW(h, GWL_EXSTYLE) as u32;
        if let Some(i) = list.iter().position(|x| *x == h.0 as isize) {
            list.remove(i);
            let _ = SetLayeredWindowAttributes(h, windows::Win32::Foundation::COLORREF(0), 255, LWA_ALPHA);
            SetWindowLongW(h, GWL_EXSTYLE, (ex & !WS_EX_LAYERED.0) as i32);
        } else {
            list.push(h.0 as isize);
            SetWindowLongW(h, GWL_EXSTYLE, (ex | WS_EX_LAYERED.0) as i32);
            let _ = SetLayeredWindowAttributes(h, windows::Win32::Foundation::COLORREF(0), 185, LWA_ALPHA);
        }
    }
}

/// The color of the pixel under the mouse; shown (and copied) in the popup.
pub fn pick_color(app: &AppHandle) {
    use windows::Win32::Graphics::Gdi::*;
    let (x, y) = win::cursor();
    let c = unsafe {
        let dc = GetDC(None);
        let c = GetPixel(dc, x, y);
        ReleaseDC(None, dc);
        c.0
    };
    let hex = format!("#{:02x}{:02x}{:02x}", c & 0xff, (c >> 8) & 0xff, (c >> 16) & 0xff);
    dlog(&format!("color under the mouse: {hex}"));
    trigger(app, format!("__color__:{hex}"), true);
}

fn note_file(app: &AppHandle) -> std::path::PathBuf {
    let d = app.path().app_data_dir().unwrap_or_default();
    let _ = std::fs::create_dir_all(&d);
    d.join("note.txt")
}
#[tauri::command]
pub fn note_load(app: AppHandle) -> String {
    std::fs::read_to_string(note_file(&app)).unwrap_or_default()
}
#[tauri::command]
pub fn note_save(app: AppHandle, text: String) {
    let _ = std::fs::write(note_file(&app), text);
}

// ---------------- taskbar guard ----------------
// While the dock replaces the taskbar, a small copy of MyDesk ("MyDeskGuard.exe", no window,
// no web view) waits for MyDesk to end. If MyDesk ends without putting the taskbar back
// (crash, "End task", uninstall), the guard puts it back.

static GUARD: AtomicBool = AtomicBool::new(false);

fn start_guard() {
    use std::os::windows::process::CommandExt;
    if GUARD.swap(true, Ordering::SeqCst) {
        return;
    }
    let Ok(me) = std::env::current_exe() else { return };
    let dir = tb_state_file().parent().map(|p| p.to_path_buf()).unwrap_or_default();
    let _ = std::fs::create_dir_all(&dir);
    let guard = dir.join("MyDeskGuard.exe");
    // a separate name, so closing MyDesk (or the installer closing it) does not close the guard
    let same = std::fs::metadata(&guard).map(|m| m.len()).ok() == std::fs::metadata(&me).map(|m| m.len()).ok();
    if !same && std::fs::copy(&me, &guard).is_err() {
        dlog("guard: could not copy");
        GUARD.store(false, Ordering::SeqCst);
        return;
    }
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const DETACHED_PROCESS: u32 = 0x0000_0008;
    match std::process::Command::new(&guard).arg("--guard").arg(std::process::id().to_string()).creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS).spawn() {
        Ok(_) => dlog("guard started"),
        Err(e) => {
            dlog(&format!("guard failed: {e}"));
            GUARD.store(false, Ordering::SeqCst);
        }
    }
}

/// Runs in the guard process: wait for MyDesk to end, then put the taskbar back if needed.
pub fn guard_main(pid: u32) {
    use windows::Win32::System::Threading::*;
    unsafe {
        if let Ok(h) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
            WaitForSingleObject(h, INFINITE);
            let _ = windows::Win32::Foundation::CloseHandle(h);
        }
    }
    // MyDesk deletes this file when it puts the taskbar back itself
    std::thread::sleep(Duration::from_millis(300));
    if tb_state_file().exists() {
        taskbar_restore_force();
    }
}

/// Shows the taskbar again no matter what (used by the guard and the uninstaller).
pub fn taskbar_restore_force() {
    TB_HIDDEN.store(true, Ordering::SeqCst);
    taskbar_restore();
}
