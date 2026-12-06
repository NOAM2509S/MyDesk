// MyDesk manager: Extras page (all off by default) + first-run tour. By NOAM2509_S
'use strict';

const EXTRAS_DEFAULT = {
  desktop: { on: false, groups: [] },
  dock: { on: false, pos: 'bottom', autohide: true, size: 48, magnify: true, magAmount: 1.6, groups: [], showGroups: true, replace: false, white: true, allScreens: true, wheelVolume: true, trash: false, taskbarApps: true, showOpen: true, running: true, bounce: true, downloads: false },
  search: { on: false, hotkey: 'Alt+Space', web: true },
  corners: { on: false, tl: 'none', tr: 'none', bl: 'none', br: 'none', delay: 250 },
  menu: { on: false, middle: true, hotkey: '' },
  awake: { on: false, screen: true },
  tools: { on: false, topKey: 'Ctrl+Super+KeyT', centerKey: 'Ctrl+Super+KeyC', fadeKey: 'Ctrl+Super+KeyO' },
  note: { on: false, hotkey: 'Ctrl+Super+KeyN' },
  color: { on: false, hotkey: 'Ctrl+Super+KeyP' },
};
function mergeExtras(e) {
  const out = JSON.parse(JSON.stringify(EXTRAS_DEFAULT));
  for (const k of Object.keys(out)) Object.assign(out[k], (e && e[k]) || {});
  return out;
}
function applyExtras() {
  inv('apply_extras', { json: JSON.stringify(C.settings.extras) }).catch(() => {});
}
function saveExtras() { save({ icon: false, shortcut: false }); clearTimeout(saveExtras.t); saveExtras.t = setTimeout(() => { applyExtras(); applyHotkeys(); }, 350); }

// ---------- Extras page ----------
let page = 'group';
let XFIND = '';
const hkRow = (id, label, v) => `<div class="field"><label>${label}</label><div class="hk"><input class="txt" id="${id}" readonly value="${esc(prettyKey(v)) || 'None'}"><button class="btn sm" id="${id}Clear">Clear</button></div></div>`;
function openExtras() { page = 'extras'; selId = null; renderSide(); renderMain(); document.querySelectorAll('.navBtn').forEach(b => b.classList.toggle('on', b.id === 'btnExtras')); }

function featureCard(key, title, text, pic, inner) {
  const on = C.settings.extras[key].on;
  return `<div class="feat ${on ? 'on' : ''}" data-f="${key}">
    <div class="featHead"><div class="featPic">${pic}</div><div class="featTx"><b>${title}</b><small>${text}</small></div><div class="sw-t ${on ? 'on' : ''}" data-tog="${key}" title="Turn on or off"></div></div>
    <div class="featBody">${inner}</div></div>`;
}
function groupChecks(list, key) {
  if (!C.groups.length) return '<p class="hint">Create a group first.</p>';
  return `<div class="checks" data-list="${key}">${C.groups.map(g => `<label class="chk"><input type="checkbox" value="${g.id}" ${list.includes(g.id) ? 'checked' : ''}><img src="${iconURL[g.id] || 'icon.png'}" alt=""><span>${esc(g.name)}</span></label>`).join('')}</div>`;
}
function cornerSelect(id, val) {
  const opts = [['none', 'Nothing'], ['desktop', 'Show the desktop'], ['taskview', 'Task view (all windows)'], ['start', 'Start menu'], ['search', 'Quick search'], ['menu', 'Groups menu'], ['downloads', 'Downloads'], ['mydesk', 'Open MyDesk'], ['lock', 'Lock the PC'], ['monitor', 'Turn off the screen'],
    ...C.groups.map(g => ['group:' + g.id, 'Open "' + g.name + '"'])];
  return `<select class="txt sel" id="${id}">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}

function renderExtras() {
  const E = C.settings.extras;
  const main = $('#main');
  main.innerHTML = `<div class="wrap">
    <h1 class="pageTitle">Extras</h1>
    <p class="pageSub">More ways to use your groups. Everything here is off until you turn it on, and you can turn it off again at any time.</p>
    <div class="xFind">${ico('search', 16)}<input class="txt" id="xFind" placeholder="Search extras - try dock, volume, shortcut, color" value="${esc(XFIND)}"></div>
    <p class="hint" id="xNone" style="display:none">Nothing matches. Try another word.</p>
    ${featureCard('desktop', 'Groups on the desktop', 'Show groups as boxes on your desktop. Drag the title to move a box, drag its corner to resize, and roll it up with the arrow.', PIC.desktop,
      `<div class="field"><label>Groups to show on the desktop</label>${groupChecks(E.desktop.groups, 'desktop')}</div>`)}
    ${featureCard('dock', 'Dock', 'A glass bar at the edge of the screen with your groups and apps. Open apps get a dot, clicking one brings it to the front, and icons grow under the mouse - like on a Mac.', PIC.dock,
      `<div class="field"><label>Position</label><div class="seg" id="xDockPos"><button data-v="bottom">Bottom</button><button data-v="left">Left</button><button data-v="right">Right</button><button data-v="top">Top</button></div></div>
       <div class="toggle hero"><div>Replace the Windows taskbar<small>The taskbar goes away and the dock takes its place, with a Start button, the clock and Wi-Fi / sound. Turn this off and the taskbar comes back as it was.</small></div><div class="sw-t ${E.dock.replace ? 'on' : ''}" id="xDockRep"></div></div>
       <div class="toggle"><div>White background<small>A soft white bar that is easy to read on any wallpaper. Off: see-through glass that follows the light or dark theme.</small></div><div class="sw-t ${E.dock.white ? 'on' : ''}" id="xDockWhite"></div></div>
       <div class="toggle"><div>On every screen<small>With more than one screen, each one gets its own dock.</small></div><div class="sw-t ${E.dock.allScreens ? 'on' : ''}" id="xDockAll"></div></div>
       <div class="toggle"><div>Apps from my taskbar<small>Everything you pinned to the taskbar shows up in the dock. Pin or unpin apps the usual way and the dock follows.</small></div><div class="sw-t ${E.dock.taskbarApps ? 'on' : ''}" id="xDockTb"></div></div>
       <div class="toggle"><div>Show open apps<small>Apps that are open but not pinned appear at the end of the dock while they run.</small></div><div class="sw-t ${E.dock.showOpen ? 'on' : ''}" id="xDockOpen"></div></div>
       <div class="toggle"><div>Dot under open apps<small>Click an open app to bring it to the front, click again to minimize it.</small></div><div class="sw-t ${E.dock.running ? 'on' : ''}" id="xDockRun"></div></div>
       <div class="toggle"><div>Bounce when an app starts<small>The icon hops while the app is loading.</small></div><div class="sw-t ${E.dock.bounce ? 'on' : ''}" id="xDockBnc"></div></div>
       <div class="toggle"><div>Scroll to change the volume<small>Turn the mouse wheel over the dock.</small></div><div class="sw-t ${E.dock.wheelVolume ? 'on' : ''}" id="xDockVol"></div></div>
       <div class="toggle"><div>Recycle Bin<small>At the end of the dock, like the Trash on a Mac.</small></div><div class="sw-t ${E.dock.trash ? 'on' : ''}" id="xDockBin"></div></div>
       <div class="toggle"><div>Downloads stack<small>A Downloads folder at the end of the dock that shows your newest files.</small></div><div class="sw-t ${E.dock.downloads ? 'on' : ''}" id="xDockDl"></div></div>
       <div class="toggle"><div>Hide when not in use<small>Move the mouse to that screen edge to bring it up.</small></div><div class="sw-t ${E.dock.autohide ? 'on' : ''}" id="xDockHide"></div></div>
       <div class="toggle"><div>Grow under the mouse<small>The Mac magnify effect.</small></div><div class="sw-t ${E.dock.magnify ? 'on' : ''}" id="xDockMag"></div></div>
       <div class="field" style="margin-top:12px"><label>Icon size <b id="xDockSizeV">${E.dock.size}</b></label><input type="range" min="32" max="72" step="4" value="${E.dock.size}" id="xDockSize"></div>
       <div class="field" id="xMagRow" style="${E.dock.magnify ? '' : 'display:none'}"><label>How much they grow <b id="xMagV">${Math.round(E.dock.magAmount * 100)}%</b></label><input type="range" min="1.2" max="2.4" step="0.1" value="${E.dock.magAmount}" id="xMag"></div>
       <div class="toggle"><div>Show groups in the dock<small>Turn off for a dock with apps only.</small></div><div class="sw-t ${E.dock.showGroups ? 'on' : ''}" id="xDockGr"></div></div>
       <div class="field" id="xDockGrRow" style="${E.dock.showGroups ? '' : 'display:none'}"><label>Which groups <small style="color:var(--dim)">(none checked = all)</small></label>${groupChecks(E.dock.groups, 'dock')}</div>`)}
    ${featureCard('search', 'Quick search', 'Press a shortcut anywhere and type to open any app, group or file in it. It also does sums (type 12*7) and opens websites - like Spotlight on a Mac.', PIC.search,
      `<div class="field"><label>Keyboard shortcut</label><div class="hk"><input class="txt" id="xSHk" readonly value="${esc(prettyKey(E.search.hotkey)) || 'None'}"><button class="btn sm" id="xSHkClear">Clear</button></div></div>
       <div class="toggle"><div>Offer a web search<small>The last result searches Google for what you typed.</small></div><div class="sw-t ${E.search.web ? 'on' : ''}" id="xSWeb"></div></div>
       <p class="hint">Enter opens the first result, arrow keys move, Esc closes. A hot corner can open it too.</p>`)}
    ${featureCard('awake', 'Keep awake', 'Stop the PC from going to sleep while this is on - for downloads, renders or a long video call. Like Amphetamine on a Mac.', PIC.awake,
      `<div class="toggle"><div>Keep the screen on too<small>Off: the screen may turn off, but the PC keeps running.</small></div><div class="sw-t ${E.awake.screen ? 'on' : ''}" id="xAwScr"></div></div>`)}
    ${featureCard('tools', 'Window tools', 'Keyboard shortcuts for the window you are using: keep it above all others, put it in the middle of the screen, or make it see-through. Press again to undo.', PIC.tools,
      hkRow('xTopHk', 'Keep on top', E.tools.topKey) + hkRow('xCenHk', 'Move to the middle of the screen', E.tools.centerKey) + hkRow('xFadeHk', 'See-through (press again for normal)', E.tools.fadeKey))}
    ${featureCard('note', 'Quick note', 'A scratch pad that opens with a shortcut, wherever you are. It saves as you type and is still there next time.', PIC.note, hkRow('xNoteHk', 'Keyboard shortcut', E.note.hotkey))}
    ${featureCard('color', 'Color picker', 'Point the mouse at anything on the screen and press the shortcut: you get the color, already copied as HEX.', PIC.color, hkRow('xColHk', 'Keyboard shortcut', E.color.hotkey))}
    ${featureCard('corners', 'Hot corners', 'Push the mouse into a corner of the screen to do something - show the desktop, open a group, lock the PC and more.', PIC.corners,
      `<div class="cornerGrid">
         <div><label>Top left</label>${cornerSelect('xTL', E.corners.tl)}</div><div><label>Top right</label>${cornerSelect('xTR', E.corners.tr)}</div>
         <div><label>Bottom left</label>${cornerSelect('xBL', E.corners.bl)}</div><div><label>Bottom right</label>${cornerSelect('xBR', E.corners.br)}</div></div>
       <div class="field" style="margin-top:12px"><label>Wait before it happens <b id="xDelayV">${E.corners.delay} ms</b></label><input type="range" min="0" max="1000" step="50" value="${E.corners.delay}" id="xDelay"></div>
       <p class="hint">Tip: a short wait stops it from firing by accident when you move fast.</p>`)}
    ${featureCard('menu', 'Groups menu', 'One menu with all your groups. Open it with a middle click on the empty desktop, or with a keyboard shortcut.', PIC.menu,
      `<div class="toggle"><div>Middle click on the desktop<small>Click the mouse wheel on an empty part of the desktop.</small></div><div class="sw-t ${E.menu.middle ? 'on' : ''}" id="xMid"></div></div>
       <div class="field" style="margin-top:12px"><label>Keyboard shortcut</label><div class="hk"><input class="txt" id="xHk" readonly value="${esc(prettyKey(E.menu.hotkey)) || 'None'}"><button class="btn sm" id="xHkClear">Clear</button></div></div>`)}
  </div>`;
  // search: show only the cards that match every word (their switches and options count too)
  const find = () => {
    XFIND = $('#xFind').value; const words = XFIND.toLowerCase().split(/\s+/).filter(Boolean); let any = false;
    main.querySelectorAll('.feat').forEach(f => { const ok = words.every(w => f.textContent.toLowerCase().includes(w)); f.style.display = ok ? '' : 'none'; f.classList.toggle('hit', ok && words.length > 0); any = any || ok; });
    $('#xNone').style.display = any ? 'none' : '';
  };
  $('#xFind').oninput = find; find();
  // on/off switches
  main.querySelectorAll('[data-tog]').forEach(t => t.onclick = () => {
    const k = t.dataset.tog; E[k].on = !E[k].on;
    t.classList.toggle('on', E[k].on); t.closest('.feat').classList.toggle('on', E[k].on);
    if (k === 'desktop' && E.desktop.on && !E.desktop.groups.length && C.groups.length) { E.desktop.groups = [C.groups[0].id]; renderExtras(); }
    saveExtras();
    toast(E[k].on ? 'Turned on' : 'Turned off');
  });
  main.querySelectorAll('.checks').forEach(box => box.onchange = () => {
    const vals = [...box.querySelectorAll('input:checked')].map(i => i.value);
    E[box.dataset.list].groups = vals; saveExtras();
  });
  segment('#xDockPos', E.dock.pos, v => { E.dock.pos = v; saveExtras(); });
  $('#xDockHide').onclick = e => { E.dock.autohide = !E.dock.autohide; e.target.classList.toggle('on', E.dock.autohide); saveExtras(); };
  $('#xDockMag').onclick = e => { E.dock.magnify = !E.dock.magnify; e.target.classList.toggle('on', E.dock.magnify); $('#xMagRow').style.display = E.dock.magnify ? '' : 'none'; saveExtras(); };
  $('#xDockSize').oninput = e => { E.dock.size = +e.target.value; $('#xDockSizeV').textContent = E.dock.size; saveExtras(); };
  $('#xMag').oninput = e => { E.dock.magAmount = +e.target.value; $('#xMagV').textContent = Math.round(E.dock.magAmount * 100) + '%'; saveExtras(); };
  const flip = (id, obj, key, after) => $('#' + id).onclick = e => { obj[key] = !obj[key]; e.target.classList.toggle('on', obj[key]); after && after(); saveExtras(); };
  flip('xDockRun', E.dock, 'running'); flip('xDockBnc', E.dock, 'bounce'); flip('xDockDl', E.dock, 'downloads'); flip('xSWeb', E.search, 'web');
  flip('xDockGr', E.dock, 'showGroups', () => $('#xDockGrRow').style.display = E.dock.showGroups ? '' : 'none');
  flip('xDockAll', E.dock, 'allScreens'); flip('xDockWhite', E.dock, 'white'); flip('xDockVol', E.dock, 'wheelVolume'); flip('xDockBin', E.dock, 'trash'); flip('xAwScr', E.awake, 'screen');
  hkRecorder('xTopHk', 'xTopHkClear', () => E.tools.topKey, v => { E.tools.topKey = v; saveExtras(); });
  hkRecorder('xCenHk', 'xCenHkClear', () => E.tools.centerKey, v => { E.tools.centerKey = v; saveExtras(); });
  hkRecorder('xFadeHk', 'xFadeHkClear', () => E.tools.fadeKey, v => { E.tools.fadeKey = v; saveExtras(); });
  hkRecorder('xNoteHk', 'xNoteHkClear', () => E.note.hotkey, v => { E.note.hotkey = v; saveExtras(); });
  hkRecorder('xColHk', 'xColHkClear', () => E.color.hotkey, v => { E.color.hotkey = v; saveExtras(); });
  flip('xDockTb', E.dock, 'taskbarApps'); flip('xDockOpen', E.dock, 'showOpen');
  // replacing the taskbar: the dock should stay up, like the taskbar did
  flip('xDockRep', E.dock, 'replace', () => {
    if (E.dock.replace) { E.dock.autohide = false; $('#xDockHide').classList.remove('on'); toast('The taskbar is hidden. Turn this off to bring it back.'); }
    else toast('The taskbar is back');
  });
  hkRecorder('xSHk', 'xSHkClear', () => E.search.hotkey, v => { E.search.hotkey = v; saveExtras(); });
  [['xTL', 'tl'], ['xTR', 'tr'], ['xBL', 'bl'], ['xBR', 'br']].forEach(([id, k]) => $('#' + id).onchange = e => { E.corners[k] = e.target.value; saveExtras(); });
  $('#xDelay').oninput = e => { E.corners.delay = +e.target.value; $('#xDelayV').textContent = E.corners.delay + ' ms'; saveExtras(); };
  $('#xMid').onclick = e => { E.menu.middle = !E.menu.middle; e.target.classList.toggle('on', E.menu.middle); saveExtras(); };
  hkRecorder('xHk', 'xHkClear', () => E.menu.hotkey, v => { E.menu.hotkey = v; saveExtras(); });
}

// records a key combination into a read-only box
function hkRecorder(inputId, clearId, get, set) {
  const E = C.settings.extras;
  const inp = $('#' + inputId);
  inp.onclick = () => { inp.classList.add('rec'); inp.value = 'Press a key combination…'; inp.focus(); };
  inp.onblur = () => { inp.classList.remove('rec'); inp.value = prettyKey(get()) || 'None'; };
  inp.onkeydown = e => {
    if (!inp.classList.contains('rec')) return;
    e.preventDefault();
    if (['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
    if (e.code === 'Escape') return inp.blur();
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    if (!mods.length && !/^F\d+$/.test(e.code)) { toast('Use Ctrl, Alt or Shift together with a key'); return; }
    const k = [...mods, e.code].join('+');
    const used = C.groups.find(x => x.hotkey === k);
    if (used) { toast(`Already used by "${used.name}"`); return; }
    if (k !== get() && [E.menu.hotkey, E.search.hotkey, E.tools.topKey, E.tools.centerKey, E.tools.fadeKey, E.note.hotkey, E.color.hotkey].includes(k)) { toast('Already used by another extra'); return; }
    set(k); inp.blur();
  };
  $('#' + clearId).onclick = () => { set(''); inp.value = 'None'; };
}

// ---------- small drawings (flat, no emoji) ----------
const PIC = {
  desktop: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><rect x="6" y="6" width="24" height="18" rx="3" fill="var(--acc)" opacity=".25" stroke="var(--acc)"/><rect x="34" y="6" width="24" height="12" rx="3" fill="var(--acc)" opacity=".15" stroke="var(--acc)"/><g fill="var(--acc)"><rect x="9" y="12" width="5" height="5" rx="1"/><rect x="16" y="12" width="5" height="5" rx="1"/><rect x="23" y="12" width="5" height="5" rx="1" opacity=".6"/></g></svg>`,
  dock: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><rect x="12" y="30" width="40" height="10" rx="5" fill="var(--acc)" opacity=".2" stroke="var(--acc)"/><g fill="var(--acc)"><rect x="16" y="32" width="6" height="6" rx="1.5"/><rect x="25" y="28" width="9" height="9" rx="2"/><rect x="37" y="32" width="6" height="6" rx="1.5" opacity=".7"/></g></svg>`,
  corners: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><path d="M1 12V5a4 4 0 0 1 4-4h7" stroke="var(--acc)" stroke-width="3" fill="none"/><path d="M52 43h7a4 4 0 0 0 4-4v-7" stroke="var(--acc)" stroke-width="3" fill="none" opacity=".5"/><path d="M40 24l12 12M46 36h6v-6" stroke="var(--text2)" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`,
  search: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><rect x="10" y="10" width="44" height="24" rx="4" fill="var(--side)" stroke="var(--acc)"/><circle cx="18" cy="17" r="3.2" fill="none" stroke="var(--acc)" stroke-width="1.5"/><path d="M20.4 19.4l2.2 2.2" stroke="var(--acc)" stroke-width="1.5" stroke-linecap="round"/><rect x="26" y="15.5" width="18" height="3" rx="1.5" fill="var(--text2)" opacity=".5"/><rect x="14" y="26" width="5" height="5" rx="1" fill="var(--acc)"/><rect x="22" y="27.2" width="20" height="2.6" rx="1.3" fill="var(--text2)" opacity=".35"/></svg>`,
  awake: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><path d="M20 12h12a0 0 0 0 1 0 0v4c0 6-3 9-6 9s-6-3-6-9v-4z" fill="none" stroke="var(--acc)" stroke-width="1.6"/><path d="M32 15h3a3 3 0 0 1 0 6h-3.6" fill="none" stroke="var(--acc)" stroke-width="1.6"/><path d="M17 30h20" stroke="var(--text2)" stroke-width="1.6" stroke-linecap="round"/><path d="M42 10c2 2 2 4 0 6M46 8c3 3 3 7 0 10" stroke="var(--acc)" stroke-width="1.4" fill="none" stroke-linecap="round" opacity=".6"/></svg>`,
  tools: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><rect x="8" y="14" width="30" height="22" rx="3" fill="var(--side)" stroke="var(--line2)"/><rect x="22" y="7" width="34" height="24" rx="3" fill="var(--side)" stroke="var(--acc)"/><rect x="22" y="7" width="34" height="6" rx="3" fill="var(--acc)" opacity=".35"/><path d="M50 18v8M47 21l3-3 3 3" stroke="var(--acc)" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>`,
  note: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><rect x="16" y="7" width="32" height="30" rx="3" fill="var(--side)" stroke="var(--acc)"/><path d="M21 15h22M21 21h22M21 27h14" stroke="var(--text2)" stroke-width="1.6" stroke-linecap="round" opacity=".6"/><path d="M40 27l6-6 3 3-6 6h-3z" fill="var(--acc)"/></svg>`,
  color: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><circle cx="24" cy="20" r="9" fill="#ff6b6b" opacity=".85"/><circle cx="34" cy="20" r="9" fill="#4cc2ff" opacity=".85"/><circle cx="29" cy="28" r="9" fill="#6ccb5f" opacity=".85"/><path d="M44 30l8-8M50 20l4 4" stroke="var(--text2)" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  menu: `<svg viewBox="0 0 64 44"><rect x="1" y="1" width="62" height="42" rx="4" fill="var(--card2)" stroke="var(--line2)"/><rect x="18" y="8" width="28" height="22" rx="3" fill="var(--side)" stroke="var(--acc)"/><g fill="var(--acc)"><rect x="22" y="12" width="6" height="6" rx="1"/><rect x="30" y="12" width="6" height="6" rx="1" opacity=".7"/><rect x="38" y="12" width="5" height="6" rx="1" opacity=".5"/><rect x="22" y="21" width="6" height="6" rx="1" opacity=".5"/></g><path d="M44 34c0-2 1.5-3 3-3s3 1 3 3v4c0 2-1.5 3-3 3s-3-1-3-3z" fill="none" stroke="var(--text2)"/><path d="M47 31v3" stroke="var(--text2)"/></svg>`,
};

// ---------- first-run tour ----------
const TOUR_PIC = {
  intro: `<svg viewBox="0 0 320 150"><rect x="0" y="0" width="320" height="150" rx="10" fill="var(--card2)"/>
    <rect x="96" y="22" width="128" height="78" rx="8" fill="var(--side)" stroke="var(--line2)"/>
    <text x="108" y="40" font-size="10" fill="var(--text2)" font-family="Segoe UI">Games</text>
    <g fill="var(--acc)"><rect x="108" y="50" width="20" height="20" rx="5"/><rect x="134" y="50" width="20" height="20" rx="5" opacity=".75"/><rect x="160" y="50" width="20" height="20" rx="5" opacity=".55"/><rect x="186" y="50" width="20" height="20" rx="5" opacity=".35"/></g>
    <g fill="var(--text2)" opacity=".5"><rect x="108" y="76" width="20" height="4" rx="2"/><rect x="134" y="76" width="20" height="4" rx="2"/><rect x="160" y="76" width="20" height="4" rx="2"/><rect x="186" y="76" width="20" height="4" rx="2"/></g>
    <rect x="0" y="124" width="320" height="26" fill="var(--side)"/>
    <g fill="var(--text2)" opacity=".35"><rect x="112" y="130" width="14" height="14" rx="3"/><rect x="132" y="130" width="14" height="14" rx="3"/><rect x="172" y="130" width="14" height="14" rx="3"/><rect x="192" y="130" width="14" height="14" rx="3"/></g>
    <rect x="152" y="130" width="14" height="14" rx="3" fill="var(--acc)"/><rect x="154" y="146" width="10" height="2" rx="1" fill="var(--acc)"/>
    <path d="M159 104v16" stroke="var(--acc)" stroke-width="1.5" stroke-dasharray="3 3"/></svg>`,
  pin: `<svg viewBox="0 0 320 150"><rect x="0" y="0" width="320" height="150" rx="10" fill="var(--card2)"/>
    <rect x="30" y="20" width="150" height="104" rx="6" fill="var(--side)" stroke="var(--line2)"/><rect x="30" y="20" width="150" height="16" rx="6" fill="var(--card)"/>
    <rect x="44" y="50" width="22" height="22" rx="5" fill="var(--acc)"/><text x="40" y="86" font-size="9" fill="var(--text2)" font-family="Segoe UI">Games.lnk</text>
    <rect x="80" y="58" width="128" height="62" rx="6" fill="var(--card)" stroke="var(--line2)"/>
    <text x="92" y="76" font-size="10" fill="var(--text2)" font-family="Segoe UI">Open</text>
    <rect x="86" y="84" width="116" height="16" rx="3" fill="var(--acc)" opacity=".25"/><text x="92" y="96" font-size="10" fill="var(--text)" font-family="Segoe UI" font-weight="600">Pin to taskbar</text>
    <text x="92" y="113" font-size="10" fill="var(--text2)" font-family="Segoe UI">Properties</text>
    <path d="M232 70h40" stroke="var(--acc)" stroke-width="2" marker-end="url(#a)"/><defs><marker id="a" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0l8 4-8 4z" fill="var(--acc)"/></marker></defs>
    <rect x="248" y="112" width="60" height="22" rx="4" fill="var(--side)"/><rect x="270" y="116" width="14" height="14" rx="3" fill="var(--acc)"/></svg>`,
};
let tourStep = 0;
function startTour() {
  tourStep = 0;
  const ov = document.createElement('div'); ov.className = 'ov tourOv';
  ov.innerHTML = `<div class="tour"><div class="tourBody"></div><div class="tourFoot"><div class="dots"></div><div class="grow"></div><button class="btn ghost" data-a="skip">Skip</button><button class="btn" data-a="back">Back</button><button class="btn pri" data-a="next">Next</button></div></div>`;
  document.body.append(ov);
  const steps = tourSteps();
  const draw = () => {
    const st = steps[tourStep];
    ov.querySelector('.tourBody').innerHTML = `<div class="tourPic">${st.pic || ''}</div><div class="tourStepN">Step ${tourStep + 1} of ${steps.length}</div><h2>${st.title}</h2>${st.html}`;
    ov.querySelector('.dots').innerHTML = steps.map((_, i) => `<i class="${i === tourStep ? 'on' : ''}"></i>`).join('');
    ov.querySelector('[data-a=back]').style.visibility = tourStep ? '' : 'hidden';
    ov.querySelector('[data-a=next]').textContent = tourStep === steps.length - 1 ? 'Start using MyDesk' : 'Next';
    ov.querySelector('[data-a=skip]').style.visibility = tourStep === steps.length - 1 ? 'hidden' : '';
    st.after && st.after(ov.querySelector('.tourBody'));
  };
  const end = () => { ov.remove(); C.settings.tourDone = true; save({ icon: false, shortcut: false }); renderSide(); renderMain(); };
  ov.querySelector('[data-a=next]').onclick = () => { if (tourStep < steps.length - 1) { tourStep++; draw(); } else end(); };
  ov.querySelector('[data-a=back]').onclick = () => { if (tourStep) { tourStep--; draw(); } };
  ov.querySelector('[data-a=skip]').onclick = end;
  ov.tourEnd = end;
  ov.draw = draw;
  draw();
}
function tourSteps() {
  const E = C.settings.extras;
  return [
    { title: 'Your taskbar, organized', pic: TOUR_PIC.intro,
      html: `<p>MyDesk puts <b>groups</b> on your taskbar. A group is one taskbar button that opens a small window with whatever you put in it: apps, games, files, folders and websites.</p>
             <p>Instead of twenty icons squeezed at the bottom of the screen, you get a few tidy buttons like Games, Work and Tools.</p>` },
    { title: 'Make your first group', pic: '',
      html: `<p>Pick a starting point. You can change everything later.</p><div class="tpls" id="tourStart">
        <button class="tpl" data-k="pins">${ico('taskbar', 24)}<div><b>From my taskbar</b><small>Move the apps you already pinned</small></div></button>
        <button class="tpl" data-k="suggest">${ico('app', 24)}<div><b>Use a suggestion</b><small>Games, Browsers, Chat and more - found on this PC</small></div></button>
        <button class="tpl" data-k="empty">${ico('plus', 24)}<div><b>Start empty</b><small>Add things yourself</small></div></button></div>
        <p class="hint" id="tourMade">${C.groups.length ? `You already have ${C.groups.length} group${C.groups.length > 1 ? 's' : ''}. You can skip this step.` : ''}</p>`,
      after: body => body.querySelectorAll('#tourStart .tpl').forEach(b => b.onclick = async () => {
        const k = b.dataset.k;
        const ov = document.querySelector('.tourOv'); ov.style.display = 'none';
        if (k === 'pins') await taskbarPicker(null);
        else if (k === 'suggest') await addGroup();
        else await createGroupFrom('empty');
        // come back to the tour once the window they opened is closed
        const wait = setInterval(() => { if (!document.querySelector('.ov:not(.tourOv)')) { clearInterval(wait); ov.style.display = ''; tourStep = 2; ov.draw(); } }, 300);
      }) },
    { title: 'Pin it to the taskbar', pic: TOUR_PIC.pin,
      html: `<p>Windows does not let apps pin themselves, so this is a quick one-time step for each group:</p>
        <div class="pinSteps"><div><div><b>Click "Pin to taskbar"</b><small>On the group's page. File Explorer opens with the shortcut already selected.</small></div></div>
        <div><div><b>Right-click it and choose "Pin to taskbar"</b><small>On Windows 11 it may be under "Show more options".</small></div></div></div>
        <p class="hint">After that, everything you change in MyDesk shows up on the taskbar by itself.</p>` },
    { title: 'Extras, if you want them', pic: '',
      html: `<p>These are all <b>off</b>. Turn on anything that sounds useful - you can change it later on the Extras page.</p>
        <div class="tourFeats">${[['desktop', 'Groups on the desktop', 'Boxes with your groups, right on the desktop'], ['dock', 'Dock', 'A Mac-style bar with your groups and apps'], ['search', 'Quick search', 'Alt + Space, type, Enter - like Spotlight'], ['corners', 'Hot corners', 'Push the mouse into a corner to do something'], ['menu', 'Groups menu', 'Middle click the desktop for all your groups']]
          .map(([k, t, d]) => `<div class="tourFeat"><div class="featPic">${PIC[k]}</div><div class="featTx"><b>${t}</b><small>${d}</small></div><div class="sw-t ${E[k].on ? 'on' : ''}" data-tour="${k}"></div></div>`).join('')}</div>`,
      after: body => body.querySelectorAll('[data-tour]').forEach(t => t.onclick = () => {
        const k = t.dataset.tour; E[k].on = !E[k].on; t.classList.toggle('on', E[k].on);
        if (k === 'desktop' && E.desktop.on && !E.desktop.groups.length && C.groups.length) E.desktop.groups = [C.groups[0].id];
        saveExtras();
      }) },
    { title: 'You are all set', pic: '',
      html: `<div class="tips">
        <div>${ico('keyboard', 20)}<div><b>Keyboard in the popup</b><small>Numbers 1-9 open items, arrows move, typing searches, Esc closes.</small></div></div>
        <div>${ico('edit', 20)}<div><b>Right-click an item in the popup</b><small>Run as administrator, open its folder, copy its path.</small></div></div>
        <div>${ico('settings', 20)}<div><b>Make it yours</b><small>Liquid Glass, colors, size and animations are in Settings.</small></div></div>
        <div>${ico('help', 20)}<div><b>Need a reminder?</b><small>"How it works" in the side bar, where you can also take this tour again.</small></div></div></div>` },
  ];
}
