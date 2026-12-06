# Updates from GitHub Releases: check, show a bar, download + install silently, start again. By NOAM2509_S
def rw(p, pairs):
    s = open(p, encoding='utf8').read()
    for old, new in pairs:
        assert old in s, (p, old[:70])
        s = s.replace(old, new)
    open(p, 'w', encoding='utf8').write(s)

RS = r'''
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
    let v: serde_json::Value = resp.into_json().ok()?;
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
'''
s = open('src-tauri/src/main.rs', encoding='utf8').read()
i = s.index('fn main() {')
s = s[:i] + RS.lstrip() + '\n' + s[i:]
s = s.replace("            known_folder\n        ])", "            known_folder,\n            check_update,\n            install_update,\n            app_version\n        ])")
assert 'install_update,' in s
open('src-tauri/src/main.rs', 'w', encoding='utf8').write(s)

rw('ui/app.js', [
  ("""    <div class="toggle"><div>Close after opening something<small>""", """    <div class="toggle"><div>Check for updates<small>Looks at MyDesk's GitHub page once a day and tells you when a new version is out. Nothing about you is sent.</small></div><div class="sw-t ${s.autoUpdate !== false ? 'on' : ''}" data-k="autoUpdate"></div></div>
    <div class="toggle"><div>Close after opening something<small>"""),
  ("""<div style="margin-top:18px;color:var(--dim);font-size:12.5px">MyDesk 1.2.0 · by""", """<div class="row" style="margin-top:14px"><button class="btn sm" id="sUpd">${ico('refresh', 16)}Check for updates now</button><span id="sUpdS" style="color:var(--dim);font-size:12.5px"></span></div>
    <div style="margin-top:18px;color:var(--dim);font-size:12.5px">MyDesk 1.2.0 · by"""),
  ("""  body.querySelector('#sExport').onclick""", """  body.querySelector('#sUpd').onclick = async () => {
    const st = body.querySelector('#sUpdS'); st.textContent = 'Checking…';
    const u = await inv('check_update').catch(() => null);
    if (u) { st.textContent = ''; showUpdate.manual = true; showUpdate(u); } else st.textContent = 'You have the newest version.';
  };
  body.querySelector('#sExport').onclick"""),
  ("""  if (!C.settings.tourDone) setTimeout(startTour, 300);""", """  if (!C.settings.tourDone) setTimeout(startTour, 300);
  // updates: once at start and then once a day
  const updCheck = async () => { if (C.settings.autoUpdate === false) return; const u = await inv('check_update').catch(() => null); if (u) showUpdate(u); };
  setTimeout(updCheck, 4000); setInterval(updCheck, 24 * 3600 * 1000);"""),
  ("// ---------- boot ----------", """// ---------- updates ----------
function showUpdate(u) {
  if (C.settings.skipVersion === u.version && !showUpdate.manual) return;
  let bar = $('#updBar');
  if (!bar) { bar = document.createElement('div'); bar.id = 'updBar'; document.body.append(bar); }
  bar.innerHTML = `${ico('download', 18)}<div class="grow"><b>MyDesk ${esc(u.version)} is out</b><small>Install it now - MyDesk closes for a few seconds and opens again.</small></div>
    <button class="btn ghost sm" id="updLater">Later</button><button class="btn pri sm" id="updGo">Update</button>`;
  bar.querySelector('#updLater').onclick = () => { C.settings.skipVersion = u.version; save({ icon: false, shortcut: false }); bar.remove(); };
  bar.querySelector('#updGo').onclick = async () => {
    const b = bar.querySelector('#updGo'); b.disabled = true; b.textContent = 'Downloading…';
    try { await inv('install_update', { url: u.url }); b.textContent = 'Installing…'; }
    catch (e) { b.disabled = false; b.textContent = 'Update'; toast('Could not update: ' + e); }
  };
}

// ---------- boot ----------"""),
])
rw('ui/style.css', [(".toggle.hero {", """#updBar { position: fixed; right: 18px; bottom: 18px; z-index: 50; display: flex; align-items: center; gap: 12px; max-width: 460px; padding: 12px 14px; border-radius: 8px;
  background: var(--card); border: 1px solid var(--line2); box-shadow: var(--shadow); color: var(--acc); }
#updBar .grow { flex: 1; color: var(--text); } #updBar b { display: block; font-size: 13.5px; } #updBar small { color: var(--dim); font-size: 12px; }
.toggle.hero {""")])
print('ok')
