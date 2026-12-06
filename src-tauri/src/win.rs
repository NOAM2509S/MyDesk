// Windows-only helpers: shortcuts with their own taskbar identity, icons,
// launching, installed-app list and popup placement.
// MyDesk by NOAM2509_S

use base64::Engine;
use serde::Serialize;
use std::path::Path;
use windows::core::{Interface, HSTRING, PCWSTR, PWSTR};
use windows::Win32::Foundation::{HWND, POINT, RECT, SIZE};
use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND};
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Storage::EnhancedStorage::PKEY_AppUserModel_ID;
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::System::Com::*;
use windows::Win32::System::Variant::VT_LPWSTR;
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
use windows::Win32::UI::Shell::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub fn com() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }
}

pub fn set_process_aumid(id: &str) {
    unsafe {
        let _ = SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(id));
    }
}

/// Lets the already-running instance bring its popup to the front.
pub fn allow_foreground() {
    unsafe {
        let _ = AllowSetForegroundWindow(ASFW_ANY);
    }
}

pub fn round_corners(hwnd: HWND) {
    corners(hwnd, "round");
}

/// "round" (Windows 11 default), "small" or "square".
pub fn corners(hwnd: HWND, mode: &str) {
    use windows::Win32::Graphics::Dwm::{DWMWCP_DONOTROUND, DWMWCP_ROUNDSMALL};
    unsafe {
        let pref = match mode {
            "small" => DWMWCP_ROUNDSMALL,
            "square" => DWMWCP_DONOTROUND,
            _ => DWMWCP_ROUND,
        };
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &pref as *const _ as *const core::ffi::c_void,
            std::mem::size_of_val(&pref) as u32,
        );
    }
}

pub fn show_normal(hwnd: HWND) {
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        }
    }
}

/// Brings our window to the front even when another app owns the foreground
/// (attaches to that app's input thread for a moment - the standard trick).
pub fn force_foreground(hwnd: HWND) {
    use windows::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows::Win32::UI::Input::KeyboardAndMouse::SetFocus;
    unsafe {
        let fg = GetForegroundWindow();
        if fg == hwnd {
            return;
        }
        let me = GetCurrentThreadId();
        let other = GetWindowThreadProcessId(fg, None);
        let attached = other != 0 && other != me && AttachThreadInput(me, other, true).as_bool();
        let _ = BringWindowToTop(hwnd);
        let _ = SetForegroundWindow(hwnd);
        let _ = SetFocus(Some(hwnd));
        if attached {
            let _ = AttachThreadInput(me, other, false);
        }
    }
}

/// The order of the pinned taskbar apps: Explorer keeps it in "Taskband\Favorites", a blob
/// where every pinned shortcut's file name appears (as UTF-16) in taskbar order.
pub fn taskbar_order() -> Vec<String> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_BINARY};
    let key = HSTRING::from("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Taskband");
    let val = HSTRING::from("Favorites");
    let mut len = 0u32;
    unsafe {
        if RegGetValueW(HKEY_CURRENT_USER, &key, &val, RRF_RT_REG_BINARY, None, None, Some(&mut len)).is_err() || len == 0 {
            return vec![];
        }
    }
    let mut buf = vec![0u8; len as usize];
    let r = unsafe { RegGetValueW(HKEY_CURRENT_USER, &key, &val, RRF_RT_REG_BINARY, None, Some(buf.as_mut_ptr() as *mut _), Some(&mut len)) };
    if r.is_err() {
        return vec![];
    }
    // the long names sit at both byte alignments (each pin is a shell item list of its own),
    // so read both and sort by where in the blob the name was found = taskbar order.
    // A run can start with a few junk characters, so callers match with ends_with.
    let mut found: Vec<(usize, String)> = Vec::new();
    for start in 0..2 {
        let words: Vec<u16> = buf[start..].chunks(2).filter(|c| c.len() == 2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        let mut cur = String::new();
        for (i, w) in words.iter().enumerate() {
            match char::from_u32(*w as u32) {
                Some(ch) if *w >= 0x20 && *w != 0xFFFF => cur.push(ch),
                _ => {
                    let low = cur.to_lowercase();
                    if low.ends_with(".lnk") {
                        found.push((start + i * 2, low.rsplit('\\').next().unwrap_or(&low).to_string()));
                    } else if low.contains('!') {
                        // Microsoft Store apps are pinned by app id ("Company.App_xxxx!App"), not by a shortcut
                        for tok in low.split(|c: char| !(c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-' | '!'))) {
                            if tok.len() >= 8 && tok.matches('!').count() == 1 && tok.split('!').next().map(|p| p.contains('_')).unwrap_or(false) {
                                found.push((start + i * 2, format!("aumid:{tok}")));
                            }
                        }
                    }
                    cur.clear();
                }
            }
        }
    }
    // Explorer writes the newest pin first, so the blob runs right-to-left
    found.sort_by_key(|f| std::cmp::Reverse(f.0));
    found.into_iter().map(|f| f.1).collect()
}

/// The app id Windows groups a window under on the taskbar ("" when it has none of its own).
pub fn window_aumid(hwnd: HWND) -> String {
    unsafe {
        let Ok(store) = windows::Win32::UI::Shell::PropertiesSystem::SHGetPropertyStoreForWindow::<IPropertyStore>(hwnd) else { return String::new() };
        let Ok(pv) = store.GetValue(&PKEY_AppUserModel_ID) else { return String::new() };
        match windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc(&pv) {
            Ok(p) => take_str(p).to_lowercase(),
            Err(_) => String::new(),
        }
    }
}

/// A shortcut's program, its arguments and its app id (all lower case), cached.
pub fn lnk_info(path: &str) -> (String, String, String) {
    use std::collections::HashMap;
    use std::sync::Mutex;
    static CACHE: Mutex<Option<HashMap<String, (String, String, String)>>> = Mutex::new(None);
    if let Some(v) = CACHE.lock().unwrap().as_ref().and_then(|m| m.get(path).cloned()) {
        return v;
    }
    com();
    let res = unsafe {
        (|| -> Option<(String, String, String)> {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
            let pf: IPersistFile = link.cast().ok()?;
            pf.Load(&HSTRING::from(path), STGM_READ).ok()?;
            let mut buf = [0u16; 520];
            let _ = link.GetPath(&mut buf, std::ptr::null_mut(), 0);
            let n = buf.iter().position(|c| *c == 0).unwrap_or(0);
            let exe = String::from_utf16_lossy(&buf[..n]).to_lowercase();
            let mut a = vec![0u16; 1024];
            let _ = link.GetArguments(&mut a);
            let n = a.iter().position(|c| *c == 0).unwrap_or(0);
            let args = String::from_utf16_lossy(&a[..n]).to_lowercase();
            let id = link.cast::<IPropertyStore>().ok().and_then(|st| st.GetValue(&PKEY_AppUserModel_ID).ok()).and_then(|pv| windows::Win32::System::Com::StructuredStorage::PropVariantToStringAlloc(&pv).ok()).map(|p| take_str(p).to_lowercase()).unwrap_or_default();
            Some((exe, args, id))
        })()
    }
    .unwrap_or_default();
    CACHE.lock().unwrap().get_or_insert_with(HashMap::new).insert(path.to_string(), res.clone());
    res
}

/// Where a .lnk shortcut points (the program's path), cached.
pub fn lnk_target(path: &str) -> Option<String> {
    use std::collections::HashMap;
    use std::sync::Mutex;
    static CACHE: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);
    if let Some(v) = CACHE.lock().unwrap().as_ref().and_then(|m| m.get(path).cloned()) {
        return v;
    }
    com();
    let res = unsafe {
        (|| -> Option<String> {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
            let pf: IPersistFile = link.cast().ok()?;
            pf.Load(&HSTRING::from(path), STGM_READ).ok()?;
            let mut buf = [0u16; 520];
            link.GetPath(&mut buf, std::ptr::null_mut(), 0).ok()?;
            let n = buf.iter().position(|c| *c == 0).unwrap_or(0);
            let s = String::from_utf16_lossy(&buf[..n]);
            if s.is_empty() { None } else { Some(s.to_lowercase()) }
        })()
    };
    CACHE.lock().unwrap().get_or_insert_with(HashMap::new).insert(path.to_string(), res.clone());
    res
}

/// The user's Windows accent colors (AccentPalette: 8 shades, light to dark) as "#rrggbb".
pub fn accent_palette() -> Vec<String> {
    use windows::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_BINARY};
    let mut buf = [0u8; 32];
    let mut len = buf.len() as u32;
    let r = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            &HSTRING::from("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Accent"),
            &HSTRING::from("AccentPalette"),
            RRF_RT_REG_BINARY,
            None,
            Some(buf.as_mut_ptr() as *mut _),
            Some(&mut len),
        )
    };
    if r.is_err() || len < 32 {
        return vec![];
    }
    buf.chunks(4).map(|c| format!("#{:02x}{:02x}{:02x}", c[0], c[1], c[2])).collect()
}

pub fn is_foreground(hwnd: HWND) -> bool {
    unsafe { GetForegroundWindow() == hwnd }
}

pub fn mouse_down() -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON};
    unsafe {
        [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON]
            .iter()
            .any(|k| (GetAsyncKeyState(k.0 as i32) as u16) & 0x8000 != 0)
    }
}

pub fn point_in_window(hwnd: HWND, x: i32, y: i32) -> bool {
    let mut r = RECT::default();
    unsafe {
        if GetWindowRect(hwnd, &mut r).is_err() {
            return true;
        }
    }
    x >= r.left && x < r.right && y >= r.top && y < r.bottom
}

pub fn cursor() -> (i32, i32) {
    let mut p = POINT::default();
    unsafe {
        let _ = GetCursorPos(&mut p);
    }
    (p.x, p.y)
}

#[derive(Clone, Copy)]
pub struct Area {
    pub mon: RECT,
    pub work: RECT,
    pub scale: f64,
}

/// Lets mouse clicks pass through a window (or not), touching only those two style bits.
pub fn click_through(hwnd: HWND, on: bool) {
    unsafe {
        let ex = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        let bits = WS_EX_TRANSPARENT.0 | WS_EX_LAYERED.0;
        let new = if on { ex | bits } else { ex & !WS_EX_TRANSPARENT.0 };
        if new != ex {
            SetWindowLongW(hwnd, GWL_EXSTYLE, new as i32);
        }
    }
}

/// Every screen, the main one first.
pub fn monitors() -> Vec<Area> {
    use windows::Win32::Foundation::LPARAM;
    unsafe extern "system" fn cb(hm: HMONITOR, _dc: HDC, _r: *mut RECT, lp: LPARAM) -> windows::core::BOOL {
        let out = &mut *(lp.0 as *mut Vec<(bool, Area)>);
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(hm, &mut mi);
        let (mut dx, mut dy) = (96u32, 96u32);
        let _ = GetDpiForMonitor(hm, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
        out.push((mi.dwFlags & 1 != 0, Area { mon: mi.rcMonitor, work: mi.rcWork, scale: dx as f64 / 96.0 }));
        true.into()
    }
    let mut v: Vec<(bool, Area)> = Vec::new();
    unsafe {
        let _ = EnumDisplayMonitors(None, None, Some(cb), LPARAM(&mut v as *mut _ as isize));
    }
    v.sort_by_key(|(p, _)| !*p);
    let out: Vec<Area> = v.into_iter().map(|(_, a)| a).collect();
    if out.is_empty() { vec![area_at(0, 0)] } else { out }
}

pub fn area_at(x: i32, y: i32) -> Area {
    unsafe {
        let hm = MonitorFromPoint(POINT { x, y }, MONITOR_DEFAULTTONEAREST);
        let mut mi = MONITORINFO { cbSize: std::mem::size_of::<MONITORINFO>() as u32, ..Default::default() };
        let _ = GetMonitorInfoW(hm, &mut mi);
        let (mut dx, mut dy) = (96u32, 96u32);
        let _ = GetDpiForMonitor(hm, MDT_EFFECTIVE_DPI, &mut dx, &mut dy);
        Area { mon: mi.rcMonitor, work: mi.rcWork, scale: dx as f64 / 96.0 }
    }
}

// ---------- launching ----------

pub fn launch(target: &str) -> Result<(), String> {
    launch_ex(target, "", false)
}

/// Launch with optional command-line arguments and "Run as administrator".
pub fn launch_ex(target: &str, args: &str, admin: bool) -> Result<(), String> {
    let t = target.trim();
    if (admin || !args.trim().is_empty()) && !t.to_lowercase().starts_with("shell:") {
        let dir = Path::new(t).parent().filter(|p| !p.as_os_str().is_empty() && p.is_dir()).map(|p| HSTRING::from(p.as_os_str()));
        let a = HSTRING::from(args.trim());
        unsafe {
            let r = ShellExecuteW(
                None,
                &HSTRING::from(if admin { "runas" } else { "open" }),
                &HSTRING::from(t),
                if args.trim().is_empty() { PCWSTR::null() } else { PCWSTR(a.as_ptr()) },
                match &dir {
                    Some(d) => PCWSTR(d.as_ptr()),
                    None => PCWSTR::null(),
                },
                SW_SHOWNORMAL,
            );
            return if r.0 as isize > 32 { Ok(()) } else { Err(format!("Could not open: {t}")) };
        }
    }
    // Start-menu apps (shell:AppsFolder\<id>): ShellExecute "succeeds" without
    // starting them, so open them the way the Start menu does - via Explorer.
    if t.to_lowercase().starts_with("shell:") {
        return std::process::Command::new("explorer.exe")
            .arg(t)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Could not open: {t} ({e})"));
    }
    let dir = Path::new(t)
        .parent()
        .filter(|p| !p.as_os_str().is_empty() && p.is_dir())
        .map(|p| HSTRING::from(p.as_os_str()));
    unsafe {
        let r = ShellExecuteW(
            None,
            &HSTRING::from("open"),
            &HSTRING::from(t),
            PCWSTR::null(),
            match &dir {
                Some(d) => PCWSTR(d.as_ptr()),
                None => PCWSTR::null(),
            },
            SW_SHOWNORMAL,
        );
        if r.0 as isize > 32 {
            Ok(())
        } else {
            Err(format!("Could not open: {t}"))
        }
    }
}

/// Opens Explorer with the file selected (the official shell API; more
/// reliable than `explorer /select,`).
pub fn reveal(path: &str) {
    com();
    unsafe {
        let mut pidl: *mut windows::Win32::UI::Shell::Common::ITEMIDLIST = std::ptr::null_mut();
        if SHParseDisplayName(&HSTRING::from(path), None, &mut pidl, 0, None).is_ok() && !pidl.is_null() {
            let ok = SHOpenFolderAndSelectItems(pidl, None, 0).is_ok();
            CoTaskMemFree(Some(pidl as *const _));
            if ok {
                return;
            }
        }
    }
    // fallback: just open the folder
    if let Some(dir) = Path::new(path).parent() {
        let _ = std::process::Command::new("explorer.exe").arg(dir).spawn();
    }
}

// ---------- icons ----------

fn default_browser() -> Option<String> {
    unsafe {
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        AssocQueryStringW(
            ASSOCF_NONE,
            ASSOCSTR_EXECUTABLE,
            &HSTRING::from("http"),
            &HSTRING::from("open"),
            Some(PWSTR(buf.as_mut_ptr())),
            &mut len,
        )
        .ok()
        .ok()?;
        let s = String::from_utf16_lossy(&buf[..(len as usize).saturating_sub(1)]);
        if s.is_empty() { None } else { Some(s) }
    }
}

fn hbitmap_rgba(hbm: HBITMAP) -> Option<(u32, u32, Vec<u8>)> {
    unsafe {
        let mut bm = BITMAP::default();
        if GetObjectW(hbm.into(), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut _ as *mut _)) == 0 {
            return None;
        }
        let (w, h) = (bm.bmWidth, bm.bmHeight.abs());
        let mut bi = BITMAPINFO::default();
        bi.bmiHeader = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: w,
            biHeight: -h,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let mut px = vec![0u8; (w * h * 4) as usize];
        let dc = GetDC(None);
        let n = GetDIBits(dc, hbm, 0, h as u32, Some(px.as_mut_ptr() as *mut _), &mut bi, DIB_RGB_COLORS);
        ReleaseDC(None, dc);
        if n == 0 {
            return None;
        }
        let any_alpha = px.chunks(4).any(|c| c[3] != 0);
        for c in px.chunks_mut(4) {
            let (b, g, r, a) = (c[0], c[1], c[2], c[3]);
            let a = if any_alpha { a } else { 255 };
            // shell images are premultiplied
            let un = |v: u8| if a == 0 || a == 255 { v } else { ((v as u32 * 255 + a as u32 / 2) / a as u32).min(255) as u8 };
            c[0] = un(r);
            c[1] = un(g);
            c[2] = un(b);
            c[3] = a;
        }
        Some((w as u32, h as u32, px))
    }
}

fn png_data_url(w: u32, h: u32, rgba: Vec<u8>) -> Option<String> {
    let img = image::RgbaImage::from_raw(w, h, rgba)?;
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Png).ok()?;
    Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(out.into_inner())))
}

/// Real thumbnail (image/video/pdf preview) when Windows has one, else the icon.
pub fn thumb(path: &str, size: i32) -> Option<String> {
    unsafe {
        let f: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(path), None).ok()?;
        let hbm = f.GetImage(SIZE { cx: size, cy: size }, SIIGBF_BIGGERSIZEOK).ok()?;
        let res = hbitmap_rgba(hbm);
        let _ = DeleteObject(hbm.into());
        let (w, h, px) = res?;
        png_data_url(w, h, px)
    }
}

/// Runs a shell verb on a file: "runas" (as admin), "properties", ...
pub fn shell_verb(path: &str, verb: &str) -> Result<(), String> {
    unsafe {
        let v = HSTRING::from(verb);
        let f = HSTRING::from(path);
        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_INVOKEIDLIST,
            lpVerb: PCWSTR(v.as_ptr()),
            lpFile: PCWSTR(f.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };
        ShellExecuteExW(&mut info).map_err(|e| e.to_string())
    }
}

/// The icon a window shows for itself (Minecraft's own icon instead of Java's, for example).
pub fn window_icon(hwnd: HWND) -> Option<String> {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    unsafe {
        let mut r: usize = 0;
        let _ = SendMessageTimeoutW(hwnd, WM_GETICON, WPARAM(ICON_BIG as usize), LPARAM(0), SMTO_ABORTIFHUNG, 200, Some(&mut r));
        if r == 0 {
            r = GetClassLongPtrW(hwnd, GCLP_HICON);
        }
        if r == 0 {
            return None;
        }
        let mut ii = ICONINFO::default();
        GetIconInfo(HICON(r as *mut _), &mut ii).ok()?;
        let res = if ii.hbmColor.is_invalid() { None } else { hbitmap_rgba(ii.hbmColor) };
        if !ii.hbmColor.is_invalid() {
            let _ = DeleteObject(ii.hbmColor.into());
        }
        if !ii.hbmMask.is_invalid() {
            let _ = DeleteObject(ii.hbmMask.into());
        }
        let (w, h, px) = res?;
        png_data_url(w, h, px)
    }
}

pub fn icon(target: &str, size: i32) -> Option<String> {
    let mut t = target.trim().to_string();
    let lower = t.to_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") {
        t = default_browser()?;
    }
    unsafe {
        let f: IShellItemImageFactory = SHCreateItemFromParsingName(&HSTRING::from(t.as_str()), None).ok()?;
        let hbm = f
            .GetImage(SIZE { cx: size, cy: size }, SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK)
            .ok()?;
        let res = hbitmap_rgba(hbm);
        let _ = DeleteObject(hbm.into());
        let (w, h, px) = res?;
        png_data_url(w, h, px)
    }
}

// ---------- installed apps (Start menu "All apps") ----------

#[derive(Serialize, Clone)]
pub struct AppEntry {
    pub name: String,
    pub target: String,
}

unsafe fn take_str(p: PWSTR) -> String {
    let s = p.to_string().unwrap_or_default();
    CoTaskMemFree(Some(p.0 as *const _));
    s
}

pub fn list_apps() -> Vec<AppEntry> {
    let mut out = Vec::new();
    unsafe {
        let Ok(folder) = SHGetKnownFolderItem::<IShellItem>(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, None) else {
            return out;
        };
        let Ok(en) = folder.BindToHandler::<_, IEnumShellItems>(None, &BHID_EnumItems) else {
            return out;
        };
        loop {
            let mut arr: [Option<IShellItem>; 1] = [None];
            let mut n = 0u32;
            let hr = en.Next(&mut arr, Some(&mut n));
            if hr.is_err() || n == 0 {
                break;
            }
            let Some(it) = arr[0].take() else { break };
            let name = it.GetDisplayName(SIGDN_NORMALDISPLAY).map(|p| take_str(p)).unwrap_or_default();
            let id = it.GetDisplayName(SIGDN_PARENTRELATIVEPARSING).map(|p| take_str(p)).unwrap_or_default();
            if name.is_empty() || id.is_empty() {
                continue;
            }
            let low = name.to_lowercase();
            if low.contains("uninstall") || low.contains("הסר") {
                continue;
            }
            out.push(AppEntry { name, target: format!("shell:AppsFolder\\{id}") });
        }
    }
    out.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    out.dedup_by(|a, b| a.name == b.name);
    out
}

// ---------- shortcuts ----------

pub fn create_link(lnk: &Path, exe: &Path, args: &str, ico: &Path, desc: &str, aumid: &str) -> Result<(), String> {
    unsafe {
        let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).map_err(|e| e.to_string())?;
        link.SetPath(&HSTRING::from(exe.as_os_str())).map_err(|e| e.to_string())?;
        link.SetArguments(&HSTRING::from(args)).map_err(|e| e.to_string())?;
        if let Some(d) = exe.parent() {
            let _ = link.SetWorkingDirectory(&HSTRING::from(d.as_os_str()));
        }
        link.SetIconLocation(&HSTRING::from(ico.as_os_str()), 0).map_err(|e| e.to_string())?;
        let _ = link.SetDescription(&HSTRING::from(desc));
        set_aumid(&link, aumid)?;
        let pf: IPersistFile = link.cast().map_err(|e| e.to_string())?;
        pf.Save(&HSTRING::from(lnk.as_os_str()), true).map_err(|e| e.to_string())?;
    }
    Ok(())
}

unsafe fn set_aumid(link: &IShellLinkW, aumid: &str) -> Result<(), String> {
    let store: IPropertyStore = link.cast().map_err(|e| e.to_string())?;
    let mut wide: Vec<u16> = aumid.encode_utf16().chain(std::iter::once(0)).collect();
    let mut pv = std::mem::ManuallyDrop::new(PROPVARIANT::default());
    (*pv.Anonymous.Anonymous).vt = VT_LPWSTR;
    (*pv.Anonymous.Anonymous).Anonymous.pwszVal = PWSTR(wide.as_mut_ptr());
    store.SetValue(&PKEY_AppUserModel_ID, &*pv).map_err(|e| e.to_string())?;
    store.Commit().map_err(|e| e.to_string())?;
    Ok(())
}

fn pinned_dir() -> Option<std::path::PathBuf> {
    let appdata = std::env::var_os("APPDATA")?;
    Some(Path::new(&appdata).join("Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar"))
}

/// Finds taskbar-pinned copies of a group's shortcut (matched by arguments).
pub fn pinned_links(args: &str) -> Vec<std::path::PathBuf> {
    let mut found = Vec::new();
    let Some(dir) = pinned_dir() else { return found };
    let Ok(rd) = std::fs::read_dir(dir) else { return found };
    for e in rd.flatten() {
        let p = e.path();
        if p.extension().map(|x| x.eq_ignore_ascii_case("lnk")) != Some(true) {
            continue;
        }
        unsafe {
            let Ok(link) = CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER) else { continue };
            let Ok(pf) = link.cast::<IPersistFile>() else { continue };
            if pf.Load(&HSTRING::from(p.as_os_str()), STGM_READ).is_err() {
                continue;
            }
            let mut buf = vec![0u16; 1024];
            if link.GetArguments(&mut buf).is_err() {
                continue;
            }
            let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
            if String::from_utf16_lossy(&buf[..end]).trim() == args {
                found.push(p);
            }
        }
    }
    found
}

/// Points already-pinned copies at the new icon so the taskbar updates.
pub fn update_pinned(args: &str, ico: &Path, desc: &str, aumid: &str) {
    let exe = std::env::current_exe().unwrap_or_default();
    for p in pinned_links(args) {
        let _ = create_link(&p, &exe, args, ico, desc, aumid);
    }
    unsafe {
        SHChangeNotify(SHCNE_ASSOCCHANGED, SHCNF_IDLIST, None, None);
    }
}

/// Shows a window without taking keyboard focus (dock).
pub fn show_no_activate(hwnd: HWND) {
    unsafe {
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
    }
}

/// Presses and releases keys (virtual-key codes), e.g. Win + D.
pub fn send_keys(keys: &[u16]) {
    use windows::Win32::UI::Input::KeyboardAndMouse::*;
    let mut inputs = Vec::new();
    for &k in keys {
        inputs.push(INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(k), ..Default::default() } } });
    }
    for &k in keys.iter().rev() {
        inputs.push(INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VIRTUAL_KEY(k), dwFlags: KEYEVENTF_KEYUP, ..Default::default() } } });
    }
    unsafe {
        SendInput(&inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

pub fn lock() {
    unsafe {
        let _ = windows::Win32::System::Shutdown::LockWorkStation();
    }
}

pub fn monitor_off() {
    unsafe {
        let _ = PostMessageW(Some(HWND_BROADCAST), WM_SYSCOMMAND, windows::Win32::Foundation::WPARAM(SC_MONITORPOWER as usize), windows::Win32::Foundation::LPARAM(2));
    }
}

/// True when the point is on the empty desktop (the icons area), not on a window.
pub fn is_desktop_at(x: i32, y: i32) -> bool {
    unsafe {
        let h = WindowFromPoint(POINT { x, y });
        if h.0.is_null() {
            return false;
        }
        let root = GetAncestor(h, GA_ROOT);
        let mut buf = [0u16; 64];
        let n = GetClassNameW(root, &mut buf);
        let cls = String::from_utf16_lossy(&buf[..n.max(0) as usize]);
        cls == "Progman" || cls == "WorkerW"
    }
}
