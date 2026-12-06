// MyDesk manager window. Created by NOAM2509_S
'use strict';
const TA = window.__TAURI__;
const inv = TA ? TA.core.invoke : mockInvoke;
const listen = TA ? TA.event.listen : () => {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

let C = null;        // config
let selId = null;    // selected group id
let pinned = {};     // id -> bool
let missing = {};    // item id -> true when its file is gone
const iconURL = {};  // id -> small icon data url (side bar)

const EMOJIS = '📁🎮🛠️💬🎵🎬🎨💻🌐📚⭐🔥🚀🧪📦🗂️⚙️🎧📷🖥️🧰🕹️👾🏆💼📝📊🔒🧠❤️💎🌙☀️⚡🌈🍕☕🐱🐶🦊🐉🌲🌊🏠🎯🛒💰📌🔔🎁'.match(/\p{Extended_Pictographic}\uFE0F?/gu);

// ---------- config ----------
function defaults() {
  return { version: 1, settings: { blur: true, closeOnLaunch: true, autostartAsked: false }, groups: [] };
}
function newGroup(name) {
  return { id: uid(), name: name || 'New group', iconMode: 'auto', emoji: '📁', image: null, color: 0, cols: 4, iconSize: 40, labels: true, layout: 'grid', sort: 'manual', hotkey: '', items: [], shortcutPath: null };
}
let saveT = null, shortcutT = null;
function save(opts = {}) {
  clearTimeout(saveT);
  saveT = setTimeout(() => inv('save_config', { json: JSON.stringify(C) }), 250);
  if (opts.icon !== false) refreshIcon(curGroup());
  if (opts.shortcut !== false) {
    const g = curGroup();
    if (g && g.shortcutPath) { clearTimeout(shortcutT); shortcutT = setTimeout(() => makeShortcut(g, true), 1200); }
  }
}
const curGroup = () => C.groups.find(g => g.id === selId);
const realItems = g => (g.items || []).filter(it => it.kind !== 'sep');

// ---------- UI helpers ----------
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('on'), 2600); }
function modal({ title, body, foot, wide, onClose }) {
  const ov = document.createElement('div'); ov.className = 'ov';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}"><div class="mh"><b>${title}</b><button class="x" title="Close">${ico('x', 16)}</button></div><div class="mb"></div>${foot !== false ? '<div class="mf"></div>' : ''}</div>`;
  const mb = ov.querySelector('.mb'); if (typeof body === 'string') mb.innerHTML = body; else if (body) mb.append(body);
  const close = () => { ov.remove(); document.removeEventListener('keydown', k); onClose && onClose(); };
  const k = e => { if (e.key === 'Escape' && document.querySelector('.ov:last-of-type') === ov) { e.preventDefault(); close(); } };
  document.addEventListener('keydown', k);
  ov.querySelector('.x').onclick = close;
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  if (foot) foot.forEach(([label, cls, fn]) => { const b = document.createElement('button'); b.className = 'btn ' + (cls || ''); b.innerHTML = label; b.onclick = () => fn(close, ov); ov.querySelector('.mf').append(b); });
  document.body.append(ov);
  return { ov, close, mb };
}
function ask(title, fields, okLabel = 'OK') {
  return new Promise(res => {
    const body = fields.map((f, i) => `<div class="field"><label>${f.label}</label><input class="txt" data-i="${i}" value="${esc(f.value || '')}" placeholder="${esc(f.ph || '')}"></div>`).join('');
    let done = false;
    const m = modal({
      title, body, onClose: () => { if (!done) res(null); },
      foot: [[okLabel, 'pri', close => { done = true; res([...m.mb.querySelectorAll('input')].map(i => i.value.trim())); close(); }], ['Cancel', '', close => close()]]
    });
    const first = m.mb.querySelector('input'); first && (first.focus(), first.select());
    m.mb.addEventListener('keydown', e => { if (e.key === 'Enter') m.ov.querySelector('.btn.pri').click(); });
  });
}
function confirmBox(title, text, okLabel = 'Yes', danger) {
  return new Promise(res => {
    let done = false;
    modal({ title, body: `<p style="margin:4px 0">${text}</p>`, onClose: () => { if (!done) res(false); },
      foot: [[okLabel, danger ? 'pri danger' : 'pri', c => { done = true; res(true); c(); }], ['Cancel', '', c => c()]] });
  });
}

// ---------- side bar ----------
async function refreshIcon(g) {
  if (!g) return;
  iconURL[g.id] = await groupIconURL(g, 64);
  const el = document.querySelector(`.gItem[data-id="${g.id}"] img`); if (el) el.src = iconURL[g.id];
  const big = document.querySelector('.bigIcon img'); if (big && g.id === selId) big.src = await groupIconURL(g, 168);
}
function renderSide() {
  const list = $('#groupList');
  list.innerHTML = (C.groups.length ? '<div class="listTitle">Groups</div>' : '') + (C.groups.map(g => `<div class="gItem ${g.id === selId ? 'sel' : ''}" data-id="${g.id}">
    <img src="${iconURL[g.id] || 'icon.png'}" alt=""><div class="t"><b>${esc(g.name)}</b><small>${g.type === 'folder' ? 'Live folder' : realItems(g).length + (realItems(g).length === 1 ? ' item' : ' items')}</small></div>
    ${pinned[g.id] ? '<span class="pinDot" title="Pinned to the taskbar"></span>' : ''}</div>`).join('') ||
    '<div style="color:var(--dim);padding:14px;text-align:center;font-size:13px">No groups yet</div>');
  list.querySelectorAll('.gItem').forEach(el => el.onclick = () => select(el.dataset.id));
  C.groups.forEach(g => { if (!iconURL[g.id]) refreshIcon(g); });
}
function select(id) { selId = id; page = 'group'; document.querySelectorAll('.navBtn').forEach(b => b.classList.remove('on')); renderSide(); renderMain(); }

// ---------- main panel ----------
function renderMain() {
  if (typeof page !== 'undefined' && page === 'extras') return renderExtras();
  const g = curGroup();
  const main = $('#main');
  if (!g) { renderWelcome(); return; }
  const isPinned = pinned[g.id];
  main.innerHTML = `<div class="wrap">
    <div class="head">
      <div class="bigIcon" id="bigIcon" title="Change the icon"><img alt=""></div>
      <input class="nameIn" id="gName" value="${esc(g.name)}" maxlength="40" spellcheck="false" title="Rename">
      <div class="headBtns">
        <button class="btn" id="btnTry" title="Open the popup, just like clicking the group on the taskbar">${ico('play', 16)}Preview</button>
        <button class="btn icon" id="btnDup" title="Duplicate group">${ico('copy', 16)}</button>
        <button class="btn icon danger" id="btnDel" title="Delete group">${ico('trash', 16)}</button>
      </div>
    </div>
    <div class="pinState ${isPinned ? 'on' : 'off'}">
      ${ico(isPinned ? 'check' : 'pin', 22)}
      <div class="tx">${isPinned
        ? '<b>Pinned to the taskbar</b><small>Changes you make here show up there automatically.</small>'
        : '<b>Not on the taskbar yet</b><small>Pin it once - it takes two clicks.</small>'}</div>
      <button class="btn ${isPinned ? '' : 'pri'}" id="btnPin">${isPinned ? ico('refresh', 16) + 'Rebuild shortcut' : ico('pin', 16) + 'Pin to taskbar'}</button>
    </div>
    <div class="section">Items</div>
    <div class="card" id="itemsCard">
      <p class="sub">Drag to reorder. You can also drop files, folders and shortcuts from File Explorer onto this window.</p>
      <div id="items"></div>
      <div class="addBar">
        <button class="btn pri" id="addApp">${ico('app', 16)}Installed app</button>
        <button class="btn" id="addFile">${ico('file', 16)}File or program</button>
        <button class="btn" id="addFolder">${ico('folder', 16)}Folder</button>
        <button class="btn" id="addUrl">${ico('globe', 16)}Website</button>
        <button class="btn" id="addPins" title="Move apps that are already pinned to your taskbar into this group">${ico('taskbar', 16)}From my taskbar</button>
        <button class="btn" id="addSep" title="A heading that splits the group into sections">${ico('sep', 16)}Separator</button>
      </div>
    </div>
    <div class="grid2">
      <div>
        <div class="section">Taskbar icon</div>
        <div class="card">
          <div class="field"><div class="seg" id="iconMode"><button data-v="auto">Automatic</button><button data-v="emoji">Emoji</button><button data-v="image">Picture</button></div></div>
          <div class="field" id="emojiField"><label>Emoji</label><div class="row"><span style="font-size:28px" id="curEmoji">${g.emoji || '📁'}</span><button class="btn sm" id="pickEmoji">Choose…</button></div></div>
          <div class="field" id="imgField"><label>Picture</label><button class="btn sm" id="pickImg">Choose a picture…</button></div>
          <div class="field" id="colorField" style="margin-bottom:0"><label>Background</label><div class="swatches" id="swatches"></div></div>
        </div>
      </div>
      <div>
        <div class="section">Popup</div>
        <div class="card">
          <div class="field"><div class="seg" id="layout"><button data-v="grid">Grid</button><button data-v="list">List</button></div></div>
          <div class="field" id="colsField"><label>Columns <b id="colsV">${g.cols}</b></label><input type="range" min="1" max="8" value="${g.cols}" id="cols"></div>
          <div class="field"><label>Icon size <b id="sizeV">${g.iconSize}</b></label><input type="range" min="24" max="64" step="4" value="${g.iconSize}" id="isize"></div>
          <div class="field"><label>Order</label><div class="seg" id="sort"><button data-v="manual">My order</button><button data-v="used">Most used</button><button data-v="recent">Recently used</button><button data-v="name">A-Z</button></div></div>
          <div class="toggle"><div>Show names<small>A label under every icon</small></div><div class="sw-t ${g.labels ? 'on' : ''}" id="labels"></div></div>
          <div class="field" style="margin:12px 0 0"><label>Keyboard shortcut</label>
            <div class="hk"><input class="txt" id="hk" readonly value="${esc(prettyKey(g.hotkey)) || 'None'}"><button class="btn sm" id="hkClear">Clear</button></div></div>
        </div>
      </div>
    </div>
  </div>`;
  refreshIcon(g);
  if (g.type === 'folder') renderFolderCard(g); else { renderItems(); checkMissing(g); }
  $('#btnDup').onclick = () => {
    const copy = JSON.parse(JSON.stringify(g)); copy.id = uid(); copy.name = g.name + ' (copy)'; copy.shortcutPath = null; copy.hotkey = '';
    copy.items = (copy.items || []).map(it => ({ ...it, id: uid() }));
    C.groups.push(copy); save({ shortcut: false }); select(copy.id); toast('Group duplicated');
  };
  $('#gName').oninput = e => { g.name = e.target.value || 'Group'; const s = document.querySelector(`.gItem[data-id="${g.id}"] b`); if (s) s.textContent = g.name; save({ icon: false }); };
  $('#btnTry').onclick = () => { if (!realItems(g).length && g.type !== 'folder') return toast('Add something to the group first'); inv('preview_group', { id: g.id }); };
  $('#btnDel').onclick = () => delGroup(g);
  $('#btnPin').onclick = () => pinFlow(g);
  $('#bigIcon').onclick = () => { if (g.iconMode === 'auto') { g.iconMode = 'emoji'; save(); renderMain(); } $('#iconMode').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  if (g.type === 'folder') { finishGroupUI(g); return; }
  $('#addApp').onclick = () => appPicker(g);
  $('#addFile').onclick = async () => addPaths(g, await inv('pick_files', { folder: false }));
  $('#addFolder').onclick = async () => addPaths(g, await inv('pick_files', { folder: true }), 'folder');
  $('#addPins').onclick = () => taskbarPicker(g);
  $('#addSep').onclick = async () => {
    const r = await ask('Add a separator', [{ label: 'Heading (optional)', ph: 'e.g. Tools' }], 'Add'); if (!r) return;
    g.items.push({ id: uid(), kind: 'sep', name: r[0] || '', target: '' }); save(); renderItems();
  };
  $('#addUrl').onclick = async () => {
    const r = await ask('Add a website', [{ label: 'Address', ph: 'https://youtube.com' }, { label: 'Name (optional)', ph: 'YouTube' }], 'Add');
    if (!r || !r[0]) return;
    let url = r[0]; if (!/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
    let name = r[1]; if (!name) { try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { name = url; } }
    toast('Getting the site icon…');
    const icon = (await inv('fetch_favicon', { url }).catch(() => null)) || (await inv('get_icons', { targets: [url], size: 64 }))[0];
    g.items.push({ id: uid(), name, target: url, kind: 'url', icon, emoji: '' }); save(); renderItems(); renderSide();
  };
  finishGroupUI(g);
}
// icon + popup look (shared by normal and live-folder groups)
function finishGroupUI(g) {
  segment('#iconMode', g.iconMode, v => { g.iconMode = v; save(); showIconFields(); if (v === 'image' && !g.image) $('#pickImg').click(); });
  const showIconFields = () => {
    $('#emojiField').style.display = g.iconMode === 'emoji' ? '' : 'none';
    $('#imgField').style.display = g.iconMode === 'image' ? '' : 'none';
    $('#colorField').style.display = g.iconMode === 'image' ? 'none' : '';
  };
  showIconFields();
  $('#pickEmoji').onclick = () => emojiPicker(e => { g.emoji = e; $('#curEmoji').textContent = e; save(); });
  $('#pickImg').onclick = async () => { const d = await inv('pick_image'); if (d) { g.image = d; g.iconMode = 'image'; save(); renderMain(); } };
  $('#swatches').innerHTML = COLORS.map((c, i) => `<div class="sw ${i === (g.color ?? 0) ? 'on' : ''}" data-i="${i}" title="${i === COLORS.length - 1 ? 'Transparent' : ''}" style="background:${c[0] === '#ffffff00' ? 'repeating-conic-gradient(#808080 0 25%,#b0b0b0 0 50%) 0/10px 10px' : `linear-gradient(135deg,${c[0]},${c[1]})`}"></div>`).join('');
  $('#swatches').onclick = e => { const s = e.target.closest('.sw'); if (!s) return; g.color = +s.dataset.i; $('#swatches .on')?.classList.remove('on'); s.classList.add('on'); save(); };
  segment('#layout', g.layout || 'grid', v => { g.layout = v; $('#colsField').style.display = v === 'grid' ? '' : 'none'; save({ icon: false, shortcut: false }); });
  $('#colsField').style.display = (g.layout || 'grid') === 'grid' ? '' : 'none';
  segment('#sort', g.sort || 'manual', v => { g.sort = v; save({ icon: false, shortcut: false }); });
  if (g.type === 'folder') $('#sort').closest('.field').style.display = 'none';
  $('#cols').oninput = e => { g.cols = +e.target.value; $('#colsV').textContent = g.cols; save({ icon: false, shortcut: false }); };
  $('#isize').oninput = e => { g.iconSize = +e.target.value; $('#sizeV').textContent = g.iconSize; save({ icon: false, shortcut: false }); };
  $('#labels').onclick = e => { g.labels = !g.labels; e.target.classList.toggle('on', g.labels); save({ icon: false, shortcut: false }); };
  hotkeyRecorder(g);
}
function segment(sel, val, fn) {
  const el = $(sel);
  el.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === val); b.onclick = () => { el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }; });
}

// ---------- welcome ----------
async function renderWelcome() {
  const main = $('#main');
  main.innerHTML = `<div class="welcome"><img src="icon.png" alt="">
    <h1>Welcome to MyDesk</h1>
    <p>Turn a crowded taskbar into a few tidy groups. Each group is one taskbar button that opens a small popup with your apps, files, folders and websites.</p>
    <div class="row"><button class="btn pri" id="wNew">${ico('plus', 16)}Create a group</button><button class="btn" id="wPins">${ico('taskbar', 16)}Group my pinned apps</button></div>
    <div class="h4" id="sugT" style="display:none">Suggested for this PC</div><div class="suggest" id="sug"></div>
    <div class="steps">
      <div><span class="n">1</span><b>Create a group</b><small>Give it a name and an icon, then add apps, files, folders or websites.</small></div>
      <div><span class="n">2</span><b>Pin it</b><small>Click "Pin to taskbar", then right-click the shortcut and pick "Pin to taskbar".</small></div>
      <div><span class="n">3</span><b>Use it</b><small>Click the group on the taskbar and choose what to open.</small></div>
    </div></div>`;
  $('#wNew').onclick = addGroup;
  $('#wPins').onclick = () => taskbarPicker(null);
  // show templates that actually match apps installed here
  if (!APPS) APPS = await inv('list_apps').catch(() => []);
  const sug = TEMPLATES.map((t, i) => ({ t, i, n: matchTemplate(t).length })).filter(x => x.n >= 2);
  if (!sug.length || !$('#sug')) return;
  $('#sugT').style.display = '';
  $('#sug').innerHTML = sug.map(x => `<button class="tpl" data-k="t${x.i}"><span class="em">${x.t.emoji}</span><div><b>${esc(x.t.name)}</b><small>${x.n} apps found</small></div></button>`).join('');
  $('#sug').querySelectorAll('.tpl').forEach(b => b.onclick = () => createGroupFrom(b.dataset.k));
}

// ---------- items ----------
function itemIcon(it) {
  if (it.emoji) return `<span>${it.emoji}</span>`;
  if (it.icon) return `<img src="${it.icon}" alt="">`;
  return `<span>${defaultEmoji(it)}</span>`;
}
async function checkMissing(g) {
  const items = realItems(g); if (!items.length) return;
  const ok = await inv('check_paths', { paths: items.map(i => i.target) }).catch(() => null);
  if (!ok) return;
  let changed = false;
  items.forEach((it, k) => { const m = !ok[k]; if (!!missing[it.id] !== m) { missing[it.id] = m; changed = true; } });
  if (changed && curGroup() === g) renderItems();
}
function renderItems() {
  const g = curGroup(); const box = $('#items'); if (!g || !box) return;
  if (!g.items.length) {
    box.innerHTML = `<div class="empty"><b>This group is empty</b>Add apps with the buttons below, or drop files here from File Explorer.</div>`;
    return;
  }
  let num = 0;
  box.innerHTML = g.items.map((it, i) => {
    if (it.kind === 'sep') return `<div class="it sepItem" data-i="${i}"><div class="nm">${esc(it.name || 'Separator')}</div>
      <div class="acts"><button data-a="edit" title="Rename">${ico('edit', 14)}</button><button data-a="del" title="Remove">${ico('x', 14)}</button></div></div>`;
    num++;
    const miss = missing[it.id];
    return `<div class="it ${miss ? 'missing' : ''}" data-i="${i}" title="${esc(miss ? 'Not found: ' + it.target : it.target)}">
    ${miss ? `<span class="miss">${ico('warn', 14)}</span>` : num <= 9 ? `<span class="num">${num}</span>` : ''}
    <div class="ico">${itemIcon(it)}</div><div class="nm">${esc(it.name)}</div>
    <div class="acts"><button data-a="edit" title="Edit">${ico('edit', 14)}</button><button data-a="del" title="Remove">${ico('x', 14)}</button></div></div>`;
  }).join('');
  box.querySelectorAll('.it').forEach(el => {
    const i = +el.dataset.i;
    el.querySelector('[data-a=del]').onclick = e => { e.stopPropagation(); g.items.splice(i, 1); save(); renderItems(); renderSide(); };
    el.querySelector('[data-a=edit]').onclick = async e => {
      e.stopPropagation();
      const it = g.items[i];
      if (it.kind === 'sep') { const r = await ask('Rename separator', [{ label: 'Heading', value: it.name }], 'Save'); if (r) { it.name = r[0]; save(); renderItems(); } return; }
      editItem(g, it);
    };
    if (g.items[i].kind !== 'sep') el.ondblclick = () => inv('launch', { target: g.items[i].target, hide: false }).catch(err => toast(String(err)));
    el.onpointerdown = e => startReorder(e, el, g);
  });
}
function startReorder(e, el, g) {
  if (e.button !== 0 || e.target.closest('.acts')) return;
  const sx = e.clientX, sy = e.clientY; let ghost = null, over = null;
  const from = +el.dataset.i;
  const move = ev => {
    if (!ghost) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      ghost = el.cloneNode(true); ghost.classList.add('ghost-drag'); ghost.style.width = el.offsetWidth + 'px'; document.body.append(ghost); el.classList.add('drag');
    }
    ghost.style.left = ev.clientX - el.offsetWidth / 2 + 'px'; ghost.style.top = ev.clientY - 30 + 'px';
    const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.it');
    if (over && over !== t) over.classList.remove('over');
    over = t && t !== el ? t : null; over && over.classList.add('over');
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    if (!ghost) return;
    ghost.remove(); el.classList.remove('drag');
    if (over) { const to = +over.dataset.i; const [it] = g.items.splice(from, 1); g.items.splice(to, 0, it); save(); }
    renderItems();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
function baseName(p) {
  const n = p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p;
  return n.replace(/\.(lnk|exe|url|appref-ms|bat|cmd)$/i, '');
}
async function addPaths(g, paths, kind) {
  if (!paths || !paths.length || !g) return;
  const icons = await inv('get_icons', { targets: paths, size: 64 });
  paths.forEach((p, i) => g.items.push({ id: uid(), name: baseName(p), target: p, kind: kind || (/\.[a-z0-9]{1,6}$/i.test(p) ? 'file' : 'folder'), icon: icons[i], emoji: '' }));
  save(); renderItems(); renderSide();
  toast(paths.length === 1 ? `Added ${baseName(paths[0])}` : `Added ${paths.length} items`);
}
function editItem(g, it) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="field"><label>Name</label><input class="txt" id="eName" value="${esc(it.name)}"></div>
    <div class="field"><label>What to open (path, app or web address)</label><input class="txt" id="eTarget" value="${esc(it.target)}"></div>
    <div class="field"><label>Icon</label><div class="row"><div style="width:44px;height:44px;display:grid;place-items:center;font-size:32px" id="eIco">${itemIcon(it)}</div>
    <button class="btn sm" id="eEmoji">Use an emoji</button><button class="btn sm" id="eReal">Original icon</button></div></div>
    ${it.kind === 'url' ? '' : `<div class="field"><label>Start options (optional)</label><input class="txt" id="eArgs" placeholder="e.g. --fullscreen" value="${esc(it.args || '')}"></div>
    <div class="toggle"><div>Run as administrator<small>Windows asks for permission every time. For programs that need admin rights.</small></div><div class="sw-t ${it.admin ? 'on' : ''}" id="eAdmin"></div></div>`}`;
  const adm = body.querySelector('#eAdmin'); if (adm) adm.onclick = () => adm.classList.toggle('on');
  const m = modal({ title: 'Edit item', body, foot: [
    ['Save', 'pri', async c => {
      it.name = body.querySelector('#eName').value.trim() || it.name;
      if (body.querySelector('#eArgs')) { it.args = body.querySelector('#eArgs').value.trim(); it.admin = body.querySelector('#eAdmin').classList.contains('on'); }
      const t = body.querySelector('#eTarget').value.trim();
      if (t && t !== it.target) { it.target = t; const [ic] = await inv('get_icons', { targets: [t], size: 64 }); it.icon = ic; delete missing[it.id]; }
      save(); renderItems(); checkMissing(g); c();
    }],
    ['Test', '', () => inv('launch', { target: body.querySelector('#eTarget').value.trim(), hide: false, args: body.querySelector('#eArgs')?.value.trim() || null, admin: !!body.querySelector('#eAdmin.on') }).catch(e => toast(String(e)))],
    ['Cancel', '', c => c()]] });
  body.querySelector('#eEmoji').onclick = () => emojiPicker(e => { it.emoji = e; body.querySelector('#eIco').innerHTML = itemIcon(it); });
  body.querySelector('#eReal').onclick = () => { it.emoji = ''; body.querySelector('#eIco').innerHTML = itemIcon(it); };
  return m;
}
function emojiPicker(cb) {
  const body = document.createElement('div');
  body.innerHTML = `<div class="emojiGrid">${EMOJIS.map(e => `<button>${e}</button>`).join('')}</div>
    <div class="field" style="margin-top:12px"><label>Or paste your own (Win + .)</label><input class="txt" id="ownE" maxlength="8"></div>`;
  const m = modal({ title: 'Choose an emoji', body, foot: [['OK', 'pri', c => { const v = body.querySelector('#ownE').value.trim(); if (v) cb(v); c(); }], ['Cancel', '', c => c()]] });
  body.querySelectorAll('.emojiGrid button').forEach(b => b.onclick = () => { cb(b.textContent); m.close(); });
}

// ---------- installed apps picker ----------
let APPS = null;
const appIcon = {};
async function appPicker(g, onDone) {
  const body = document.createElement('div');
  body.innerHTML = `<input class="txt" id="aq" placeholder="Search apps"><div class="appList" id="al"><div style="color:var(--dim);padding:20px">Loading your apps…</div></div>`;
  const chosen = new Set();
  const m = modal({ title: 'Add apps', body, wide: true, foot: [
    ['Add', 'pri', async c => {
      if (!chosen.size) return c();
      if (onDone) { const ic = await inv('get_icons', { targets: [...chosen], size: 64 }); onDone([...chosen].map((t, k) => ({ name: APPS.find(x => x.target === t).name, target: t, icon: appIcon[t] || ic[k] || null }))); return c(); }
      for (const t of chosen) { const a = APPS.find(x => x.target === t); g.items.push({ id: uid(), name: a.name, target: a.target, kind: 'app', icon: appIcon[t] || null, emoji: '' }); }
      const miss = g.items.filter(i => chosen.has(i.target) && !i.icon);
      if (miss.length) { const ic = await inv('get_icons', { targets: miss.map(i => i.target), size: 64 }); miss.forEach((i, k) => i.icon = ic[k]); }
      save(); renderItems(); renderSide(); toast(`Added ${chosen.size} app${chosen.size > 1 ? 's' : ''}`); c();
    }], ['Cancel', '', c => c()]] });
  const addBtn = m.ov.querySelector('.btn.pri');
  const upd = () => addBtn.textContent = chosen.size ? `Add (${chosen.size})` : 'Add';
  if (!APPS) APPS = await inv('list_apps');
  const al = body.querySelector('#al');
  const io = lazyIcons(m.mb, appIcon);
  const draw = q => {
    q = q.trim().toLowerCase();
    const list = APPS.filter(a => !q || a.name.toLowerCase().includes(q));
    al.innerHTML = list.map(a => `<div class="app ${chosen.has(a.target) ? 'on' : ''}" data-t="${esc(a.target)}" title="${esc(a.name)}"><div class="ai">${appIcon[a.target] ? `<img src="${appIcon[a.target]}">` : ''}</div><span>${esc(a.name)}</span></div>`).join('') || '<div style="color:var(--dim);padding:20px">Nothing found</div>';
    al.querySelectorAll('.app').forEach(el => {
      if (!appIcon[el.dataset.t]) io.observe(el);
      el.onclick = () => { const t = el.dataset.t; chosen.has(t) ? chosen.delete(t) : chosen.add(t); el.classList.toggle('on'); upd(); };
      el.ondblclick = () => { chosen.add(el.dataset.t); addBtn.click(); };
    });
  };
  draw('');
  const q = body.querySelector('#aq'); q.focus(); q.oninput = () => draw(q.value);
}
function lazyIcons(root, cache) {
  const io = new IntersectionObserver(async ents => {
    const need = ents.filter(e => e.isIntersecting).map(e => e.target).filter(el => !el._req);
    if (!need.length) return;
    need.forEach(el => { el._req = 1; io.unobserve(el); });
    for (let i = 0; i < need.length; i += 16) {
      const part = need.slice(i, i + 16);
      const icons = await inv('get_icons', { targets: part.map(el => el.dataset.t), size: 64 });
      part.forEach((el, k) => { if (icons[k]) { cache[el.dataset.t] = icons[k]; el.querySelector('.ai').innerHTML = `<img src="${icons[k]}" alt="">`; } });
    }
  }, { root });
  return io;
}

// ---------- import from the taskbar ----------
async function taskbarPicker(g) {
  const pins = (await inv('list_taskbar_pins').catch(() => [])).filter(p => !p.group);
  if (!pins.length) return toast('No pinned apps found on the taskbar');
  const body = document.createElement('div');
  body.innerHTML = `<p style="margin:0 0 10px">Pick the taskbar apps to put ${g ? `into <b>${esc(g.name)}</b>` : 'into a new group'}. Afterwards you can unpin them from the taskbar (right-click, Unpin from taskbar) to free up space.</p><div class="appList" id="tl"></div>`;
  const chosen = new Set(pins.map(p => p.target));
  const m = modal({ title: 'Group my pinned apps', body, wide: true, foot: [
    [`Add (${chosen.size})`, 'pri', async c => {
      if (!chosen.size) return c();
      let target = g;
      if (!target) { target = newGroup('My apps'); target.emoji = '📌'; target.color = 5; C.groups.push(target); }
      const list = pins.filter(p => chosen.has(p.target));
      const icons = await inv('get_icons', { targets: list.map(p => p.target), size: 64 });
      list.forEach((p, k) => target.items.push({ id: uid(), name: p.name, target: p.target, kind: 'app', icon: icons[k] || pinIcon[p.target] || null, emoji: '' }));
      save({ shortcut: false }); c(); select(target.id); toast(`Added ${list.length} apps`);
    }], ['Cancel', '', c => c()]] });
  const btn = m.ov.querySelector('.btn.pri');
  const pinIcon = {};
  const tl = body.querySelector('#tl');
  tl.innerHTML = pins.map(p => `<div class="app on" data-t="${esc(p.target)}"><div class="ai"></div><span>${esc(p.name)}</span></div>`).join('');
  const io = lazyIcons(m.mb, pinIcon);
  tl.querySelectorAll('.app').forEach(el => {
    io.observe(el);
    el.onclick = () => { const t = el.dataset.t; chosen.has(t) ? chosen.delete(t) : chosen.add(t); el.classList.toggle('on'); btn.textContent = `Add (${chosen.size})`; };
  });
}

// ---------- hotkeys ----------
function prettyKey(k) { return (k || '').replace(/Key([A-Z])/g, '$1').replace(/Digit(\d)/g, '$1').replace(/\+/g, ' + '); }
function hotkeyRecorder(g) {
  const inp = $('#hk');
  inp.onclick = () => { inp.classList.add('rec'); inp.value = 'Press a key combination…'; inp.focus(); };
  inp.onblur = () => { inp.classList.remove('rec'); inp.value = prettyKey(g.hotkey) || 'None'; };
  inp.onkeydown = e => {
    if (!inp.classList.contains('rec')) return;
    e.preventDefault();
    if (['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'ShiftLeft', 'ShiftRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
    if (e.code === 'Escape') return inp.blur();
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    if (!mods.length && !/^F\d+$/.test(e.code)) { toast('Use Ctrl, Alt or Shift together with a key'); return; }
    const used = C.groups.find(x => x !== g && x.hotkey === [...mods, e.code].join('+'));
    if (used) { toast(`Already used by "${used.name}"`); return; }
    g.hotkey = [...mods, e.code].join('+');
    save({ icon: false, shortcut: false }); applyHotkeys(); inp.blur();
  };
  $('#hkClear').onclick = () => { g.hotkey = ''; inp.value = 'None'; save({ icon: false, shortcut: false }); applyHotkeys(); };
}
async function applyHotkeys() {
  const list = C.groups.filter(g => g.hotkey).map(g => [g.hotkey, g.id]);
  const M = C.settings.extras && C.settings.extras.menu;
  if (M && M.on && M.hotkey) list.push([M.hotkey, '__menu__']);
  const S = C.settings.extras && C.settings.extras.search;
  if (S && S.on && S.hotkey) list.push([S.hotkey, '__search__']);
  const W = C.settings.extras && C.settings.extras.tools;
  if (W && W.on) { if (W.topKey) list.push([W.topKey, '__ontop__']); if (W.centerKey) list.push([W.centerKey, '__center__']); if (W.fadeKey) list.push([W.fadeKey, '__fade__']); }
  const N = C.settings.extras && C.settings.extras.note; if (N && N.on && N.hotkey) list.push([N.hotkey, '__note__']);
  const K = C.settings.extras && C.settings.extras.color; if (K && K.on && K.hotkey) list.push([K.hotkey, '__color__']);
  const failed = await inv('set_hotkeys', { list });
  if (failed && failed.length) toast(`${prettyKey(failed[0])} is already taken by another program`);
  renderSide();
}

// ---------- groups ----------
// ready-made groups: they look for matching apps that are installed on this PC
const TEMPLATES = [
  { name: 'Games', emoji: '🎮', color: 4, keys: ['steam', 'epic games', 'minecraft launcher', 'lunar client', 'modrinth', 'xbox', 'battle.net', 'riot', 'ea app', 'ubisoft', 'gog galaxy', 'roblox', 'labymod', 'curseforge', 'prism', 'hytale', 'bluestacks', 'playnite', 'rockstar'] },
  { name: 'Development', emoji: '💻', color: 5, keys: ['visual studio code', 'visual studio 20', 'terminal', 'windows powershell', 'git bash', 'github desktop', 'node.js command', 'python 3', 'intellij', 'pycharm', 'webstorm', 'android studio', 'postman', 'docker', 'winscp', 'putty', 'cursor', 'sublime', 'notepad++'] },
  { name: 'Creative', emoji: '🎨', color: 1, keys: ['photoshop', 'premiere', 'after effects', 'illustrator', 'lightroom', 'capcut', 'obs studio', 'davinci', 'blender', 'cinema 4d', 'clipchamp', 'blockbench', 'audacity', 'figma', 'krita', 'gimp', 'paint.net', 'inkscape'] },
  { name: 'Chat', emoji: '💬', color: 3, keys: ['discord', 'whatsapp', 'telegram', 'teams', 'slack', 'zoom', 'signal', 'messenger', 'skype'] },
  { name: 'Browsers', emoji: '🌐', color: 0, keys: ['google chrome', 'microsoft edge', 'firefox', 'opera', 'brave', 'vivaldi', 'arc', 'tor browser'] },
  { name: 'Office', emoji: '📝', color: 6, keys: ['word', 'excel', 'powerpoint', 'outlook', 'onenote', 'libreoffice', 'notepad', 'calculator', 'sticky notes', 'snipping tool', 'notion', 'obsidian'] },
  { name: 'Media', emoji: '🎵', color: 7, keys: ['spotify', 'vlc', 'media player', 'netflix', 'apple music', 'itunes', 'plex', 'youtube', 'audible'] },
];
const BAD_APP = /uninstall|help|documentation|release notes|manual|faq|website|readme|setup|install|update|check for|configure|developer command|sample|tools for|ise|\(x86\)|module docs/i;
function matchTemplate(t) {
  const found = [];
  for (const key of t.keys) {
    const a = (APPS || []).find(x => x.name.toLowerCase().includes(key) && !BAD_APP.test(x.name) && !found.includes(x));
    if (a) found.push(a);
    if (found.length >= 12) break;
  }
  return found;
}
async function addGroup() {
  if (!APPS) APPS = await inv('list_apps').catch(() => []);
  const tplHTML = TEMPLATES.map((t, i) => ({ t, i, n: matchTemplate(t).length }))
    .map(x => `<button class="tpl" data-k="t${x.i}"><span class="em">${x.t.emoji}</span><div><b>${esc(x.t.name)}</b><small>${x.n ? x.n + ' apps found on this PC' : 'No matching apps yet'}</small></div></button>`).join('');
  const body = document.createElement('div');
  body.innerHTML = `<div class="tplHead">Start</div><div class="tpls">
      <button class="tpl" data-k="empty">${ico('plus', 24)}<div><b>Empty group</b><small>Start from scratch</small></div></button>
      <button class="tpl" data-k="pins">${ico('taskbar', 24)}<div><b>From my taskbar</b><small>Group the apps you pinned</small></div></button></div>
    <div class="tplHead">Suggested</div><div class="tpls">${tplHTML}</div>
    <div class="tplHead">Live folders - always show what is inside</div><div class="tpls">
      <button class="tpl" data-k="downloads">${ico('download', 24)}<div><b>Downloads</b><small>Your newest downloads</small></div></button>
      <button class="tpl" data-k="desktop">${ico('window', 24)}<div><b>Desktop</b><small>Everything on your desktop</small></div></button>
      <button class="tpl" data-k="folder">${ico('live', 24)}<div><b>Any folder…</b><small>Pick a folder to show</small></div></button></div>`;
  const m = modal({ title: 'New group', body, wide: true, foot: false });
  body.querySelectorAll('.tpl').forEach(b => b.onclick = () => { m.close(); b.dataset.k === 'pins' ? taskbarPicker(null) : createGroupFrom(b.dataset.k); });
}
async function createGroupFrom(k) {
  let g;
  if (k === 'empty') {
    const r = await ask('New group', [{ label: 'Group name', ph: 'e.g. Games' }], 'Create'); if (!r) return;
    g = newGroup(r[0] || 'New group'); g.color = C.groups.length % (COLORS.length - 1);
  } else if (k[0] === 't') {
    const t = TEMPLATES[+k.slice(1)];
    g = newGroup(t.name); g.color = t.color; g.emoji = t.emoji;
    if (!APPS) APPS = await inv('list_apps');
    const found = matchTemplate(t);
    if (found.length) {
      const icons = await inv('get_icons', { targets: found.map(a => a.target), size: 64 });
      found.forEach((a, i) => g.items.push({ id: uid(), name: a.name, target: a.target, kind: 'app', icon: icons[i], emoji: '' }));
      toast(`Found ${found.length} apps`);
    } else toast('No matching apps found - you can add them yourself');
  } else {
    let path = null;
    if (k === 'folder') { const p = await inv('pick_files', { folder: true }); if (!p || !p.length) return; path = p[0]; }
    else path = await inv('known_folder', { name: k });
    if (!path) return toast('Could not find that folder');
    g = newGroup(k === 'downloads' ? 'Downloads' : k === 'desktop' ? 'Desktop' : baseName(path));
    Object.assign(g, { type: 'folder', folder: path, folderSort: 'date', folderLimit: 24, iconMode: 'emoji', emoji: k === 'downloads' ? '📥' : k === 'desktop' ? '🖥️' : '📂', layout: 'list', color: 5 });
  }
  C.groups.push(g); save({ shortcut: false }); select(g.id);
}
function renderFolderCard(g) {
  const card = $('#itemsCard');
  card.previousElementSibling.textContent = 'Live folder';
  card.innerHTML = `<p class="sub">The popup shows the files in this folder and refreshes every time it opens.</p>
    <div class="field"><label>Folder</label><div class="row"><input class="txt" id="fPath" readonly value="${esc(g.folder || '')}" style="flex:1"><button class="btn sm" id="fPick">Change…</button><button class="btn sm" id="fOpen">Open</button></div></div>
    <div class="field"><label>Order</label><div class="seg" id="fSort"><button data-v="date">Newest first</button><button data-v="name">By name</button></div></div>
    <div class="field"><label>Files to show <b id="fLimV">${g.folderLimit || 24}</b></label><input type="range" min="6" max="60" step="2" value="${g.folderLimit || 24}" id="fLim"></div>
    <div class="hint" id="fPrev"></div>`;
  const prev = async () => {
    try { const l = await inv('list_folder', { path: g.folder, limit: g.folderLimit || 24, sort: g.folderSort || 'date' }); $('#fPrev').textContent = l.length ? 'Now in the folder: ' + l.slice(0, 6).map(x => x.name).join(', ') + (l.length > 6 ? '…' : '') : 'The folder is empty.'; }
    catch { $('#fPrev').textContent = 'Could not read this folder.'; }
  };
  $('#fPick').onclick = async () => { const p = await inv('pick_files', { folder: true }); if (p && p.length) { g.folder = p[0]; $('#fPath').value = g.folder; save({ icon: false, shortcut: false }); prev(); } };
  $('#fOpen').onclick = () => inv('launch', { target: g.folder, hide: false });
  segment('#fSort', g.folderSort || 'date', v => { g.folderSort = v; save({ icon: false, shortcut: false }); prev(); });
  $('#fLim').oninput = e => { g.folderLimit = +e.target.value; $('#fLimV').textContent = g.folderLimit; save({ icon: false, shortcut: false }); };
  $('#fLim').onchange = prev;
  prev();
}
async function delGroup(g) {
  const ok = await confirmBox('Delete group', `Delete "${esc(g.name)}"?${pinned[g.id] ? '<br><br>It is pinned to the taskbar. After deleting, right-click it there and choose "Unpin from taskbar".' : ''}`, 'Delete', true);
  if (!ok) return;
  inv('delete_group_files', { id: g.id, path: g.shortcutPath });
  C.groups = C.groups.filter(x => x !== g); selId = C.groups[0]?.id || null;
  save({ icon: false, shortcut: false }); applyHotkeys(); renderSide(); renderMain();
}

// ---------- shortcut + pin ----------
async function makeShortcut(g, quiet) {
  const sizes = [256, 64, 48, 32, 24, 16];
  const pngs = [];
  for (const s of sizes) pngs.push(await groupIconURL(g, s));
  try {
    const info = await inv('make_shortcut', { id: g.id, name: g.name, pngs, oldPath: g.shortcutPath });
    g.shortcutPath = info.path; pinned[g.id] = info.pinned;
    inv('save_config', { json: JSON.stringify(C) });
    if (!quiet) renderSide();
    return info;
  } catch (e) { toast('Could not create the shortcut: ' + e); return null; }
}
async function pinFlow(g) {
  if (!realItems(g).length && g.type !== 'folder' && !(await confirmBox('This group is empty', 'Pin it anyway? You can add items later.', 'Pin anyway'))) return;
  const info = await makeShortcut(g);
  if (!info) return;
  inv('reveal', { path: info.path });
  let timer;
  const body = document.createElement('div');
  body.innerHTML = `<p style="margin:0 0 12px">Windows does not let apps pin themselves, so this is a one-time step. File Explorer is now open with the shortcut already selected.</p>
    <div class="pinSteps">
      <div><div><b>Right-click "${esc(g.name)}"</b><small>In the File Explorer window that just opened.</small></div></div>
      <div><div><b>Choose "Pin to taskbar"</b><small>Don't see it? Click "Show more options" first (or press <kbd>Shift</kbd> + <kbd>F10</kbd>).</small></div></div>
      <div><div><b>Done</b><small>The group is on your taskbar. Drag it wherever you like.</small></div></div>
    </div><div id="pinOk"></div>`;
  const m = modal({ title: 'Pin to taskbar', body, onClose: () => clearInterval(timer),
    foot: [['Open the folder again', '', () => inv('reveal', { path: info.path })], ['Close', 'pri', c => c()]] });
  timer = setInterval(async () => {
    const [p] = await inv('pinned_state', { ids: [g.id] });
    if (p) {
      clearInterval(timer); pinned[g.id] = true; renderSide(); renderMain();
      body.querySelector('#pinOk').innerHTML = `<div class="okMsg">${ico('check', 18)}Pinned. Try clicking it on the taskbar.</div>`;
      makeShortcut(g, true);
    }
  }, 1500);
  m.ov.addEventListener('remove', () => clearInterval(timer));
}

// ---------- settings / help ----------
async function openSettings() {
  const auto = await inv('get_autostart');
  const s = C.settings;
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="toggle"><div>Start with Windows<small>Recommended. Groups then open instantly when you click them.</small></div><div class="sw-t ${auto ? 'on' : ''}" data-k="auto"></div></div>
    <div class="toggle"><div>Check for updates<small>Looks at MyDesk's GitHub page once a day and tells you when a new version is out. Nothing about you is sent.</small></div><div class="sw-t ${s.autoUpdate !== false ? 'on' : ''}" data-k="autoUpdate"></div></div>
    <div class="toggle"><div>Close after opening something<small>Hold Ctrl while clicking to keep the popup open.</small></div><div class="sw-t ${s.closeOnLaunch ? 'on' : ''}" data-k="closeOnLaunch"></div></div>
    <div class="h4">Popup look</div>
    <div class="field"><label>Style</label><div class="seg" id="sStyle"><button data-v="glass">Liquid Glass</button><button data-v="acrylic">Frosted (Acrylic)</button><button data-v="mica">Mica</button><button data-v="solid">Solid</button></div></div>
    <div class="field" id="tintRow"><label>Transparency <b id="sTintV">${100 - (s.tint ?? 42)}%</b></label><input type="range" id="sTint" min="5" max="90" value="${100 - (s.tint ?? 42)}"></div>
    <div class="field"><label>Size</label><div class="seg" id="sSize"><button data-v="compact">Compact</button><button data-v="normal">Normal</button><button data-v="large">Large</button></div></div>
    <div class="field"><label>Highlight color</label><div class="swatches" id="sHl"></div></div>
    <div class="toggle"><div>Show the group name<small>The title bar at the top of the popup</small></div><div class="sw-t ${s.showTitle !== false ? 'on' : ''}" data-k="showTitle"></div></div>
    <div class="toggle"><div>Show number hints<small>Small 1-9 numbers for opening items with the keyboard</small></div><div class="sw-t ${s.showNumbers !== false ? 'on' : ''}" data-k="showNumbers"></div></div>
    <div class="field" style="margin-top:12px"><label>Theme</label><div class="seg" id="sTheme"><button data-v="system">Match Windows</button><button data-v="dark">Dark</button><button data-v="light">Light</button><button data-v="accent">Accent</button></div></div>
    <div class="field"><label>Animation</label><div class="seg" id="sAnim"><button data-v="slide">Slide</button><button data-v="zoom">Zoom</button><button data-v="pop">Pop</button><button data-v="fade">Fade</button><button data-v="none">None</button></div></div>
    <div class="field"><label>Opens</label><div class="seg" id="sPos"><button data-v="taskbar">Above the taskbar</button><button data-v="cursor">At the mouse</button><button data-v="center">In the middle</button></div></div>
    <div class="field"><label>Animation speed <b id="sAsV">${speedName(s.animSpeed ?? 1)}</b></label><input type="range" id="sAs" min="0.4" max="2" step="0.1" value="${2.4 - (s.animSpeed ?? 1)}"></div>
    <div class="field"><label>Corners</label><div class="seg" id="sRound"><button data-v="round">Rounded</button><button data-v="small">Slightly rounded</button><button data-v="square">Square</button></div></div>
    <div class="h4">This window</div>
    <div class="field"><label>Theme</label><div class="seg" id="sAppTheme"><button data-v="system">Match Windows</button><button data-v="light">Light</button><button data-v="dark">Dark</button></div></div>
    <div class="field"><label>Accent color</label><div class="swatches" id="sAppAcc"></div></div>
    <div class="h4">Backup</div>
    <div class="row"><button class="btn sm" id="sExport">${ico('download', 16)}Save a backup</button><button class="btn sm" id="sImport">${ico('upload', 16)}Restore a backup</button></div>
    <div class="row" style="margin-top:14px"><button class="btn sm" id="sUpd">${ico('refresh', 16)}Check for updates now</button><span id="sUpdS" style="color:var(--dim);font-size:12.5px"></span></div>
    <div style="margin-top:18px;color:var(--dim);font-size:12.5px">MyDesk 1.2.2 · by <b style="color:var(--text)">NOAM2509_S</b><br>Closing the main window keeps MyDesk running next to the clock - it is needed for the groups to open.</div>`;
  body.querySelectorAll('.sw-t').forEach(t => t.onclick = async () => {
    const k = t.dataset.k;
    if (k === 'auto') { const on = await inv('set_autostart', { on: !t.classList.contains('on') }); t.classList.toggle('on', on); return; }
    s[k] = !t.classList.contains('on'); t.classList.toggle('on', s[k]); save({ icon: false, shortcut: false });
  });
  const segIn = (sel, key, def) => {
    const el = body.querySelector(sel);
    el.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === (s[key] || def)); b.onclick = () => { s[key] = b.dataset.v; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); save({ icon: false, shortcut: false }); }; });
  };
  // migrate the old on/off blur switch to the new style choice
  if (!s.popStyle) s.popStyle = s.blur === false ? 'solid' : 'acrylic';
  segIn('#sStyle', 'popStyle', 'acrylic');
  body.querySelector('#sStyle').addEventListener('click', () => { s.blur = s.popStyle !== 'solid'; body.querySelector('#tintRow').style.display = s.popStyle === 'solid' ? 'none' : ''; save({ icon: false, shortcut: false }); });
  body.querySelector('#tintRow').style.display = s.popStyle === 'solid' ? 'none' : '';
  body.querySelector('#sTint').oninput = e => { s.tint = 100 - +e.target.value; body.querySelector('#sTintV').textContent = e.target.value + '%'; save({ icon: false, shortcut: false }); };
  segIn('#sSize', 'popSize', 'normal');
  body.querySelector('#sAs').oninput = e => { s.animSpeed = +(2.4 - +e.target.value).toFixed(1); body.querySelector('#sAsV').textContent = speedName(s.animSpeed); save({ icon: false, shortcut: false }); };
  colorPicker(body.querySelector('#sHl'), s.highlight || 'none', v => { s.highlight = v; save({ icon: false, shortcut: false }); }, true);
  segIn('#sAppTheme', 'appTheme', 'system');
  body.querySelector('#sAppTheme').addEventListener('click', applyAppTheme);
  colorPicker(body.querySelector('#sAppAcc'), s.appAccent || 'default', v => { s.appAccent = v; save({ icon: false, shortcut: false }); applyAppTheme(); }, false);
  segIn('#sTheme', 'theme', 'system'); segIn('#sAnim', 'anim', 'slide'); segIn('#sPos', 'pos', 'taskbar'); segIn('#sRound', 'round', 'round');
  body.querySelector('#sUpd').onclick = async () => {
    const st = body.querySelector('#sUpdS'); st.textContent = 'Checking…';
    const u = await inv('check_update').catch(() => null);
    if (u) { st.textContent = ''; showUpdate.manual = true; showUpdate(u); } else st.textContent = 'You have the newest version.';
  };
  body.querySelector('#sExport').onclick = async () => { if (await inv('export_backup', { json: JSON.stringify(C, null, 2) })) toast('Backup saved'); };
  body.querySelector('#sImport').onclick = async () => {
    const raw = await inv('import_backup'); if (!raw) return;
    let data; try { data = JSON.parse(raw); } catch { return toast('That file is not a MyDesk backup'); }
    if (!data || !Array.isArray(data.groups)) return toast('That file is not a MyDesk backup');
    const have = new Set(C.groups.map(g => g.id)); let added = 0;
    data.groups.forEach(g => { if (!have.has(g.id)) { g.shortcutPath = null; C.groups.push(g); added++; } });
    save({ icon: false, shortcut: false }); renderSide(); renderMain(); toast(`Restored ${added} group${added === 1 ? '' : 's'}`);
  };
  modal({ title: 'Settings', wide: true, body, foot: [['Quit MyDesk', 'danger', () => inv('quit_app')], ['Done', 'pri', c => c()]] });
}
function openHelp() {
  modal({ title: 'How it works', wide: true, body: `
    <div class="pinSteps">
      <div><div><b>Create a group</b><small>Click "New group", give it a name and add apps, files, programs, folders or websites. You can also drop files from File Explorer.</small></div></div>
      <div><div><b>Pin it to the taskbar</b><small>Click "Pin to taskbar". In the File Explorer window that opens, right-click the shortcut and choose "Pin to taskbar". Once per group.</small></div></div>
      <div><div><b>Use it</b><small>Click the group on the taskbar to open the popup, then click what you want. Click the group again to close it.</small></div></div>
    </div>
    <div class="h4">In the popup</div>
    <div><kbd>1</kbd>…<kbd>9</kbd> open by number · arrow keys move · <kbd>Enter</kbd> opens · type to search · <kbd>Ctrl</kbd> + click keeps it open · right-click for more · <kbd>Esc</kbd> closes</div>
    <div class="h4">Tips</div>
    <div style="line-height:1.8">Renaming, new icons and new items update the pinned group automatically.<br>Give a group a keyboard shortcut (for example <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>G</kbd>) to open it at the mouse.<br>Use separators to split a big group into sections.<br>Double-click an item here to test it.<br>To remove a group from the taskbar, right-click it and choose "Unpin from taskbar".</div>`,
    foot: [['Take the tour again', '', c => { c(); startTour(); }], ['Got it', 'pri', c => c()]] });
}

// ---------- look of this window ----------
const ACC_CHOICES = ['#60cdff', '#4cc2ff', '#6ccb5f', '#ffb900', '#ff8c00', '#e74856', '#c239b3', '#8e8cd8', '#00b7c3', '#ff4f9a'];
function speedName(v) { return v <= 0.6 ? 'Very fast' : v <= 0.9 ? 'Fast' : v <= 1.2 ? 'Normal' : v <= 1.6 ? 'Slow' : 'Very slow'; }
function colorPicker(box, cur, onPick, withNone) {
  const opts = [...(withNone ? [['none', 'Default']] : [['default', 'Default']]), ['windows', 'Windows accent'], ...ACC_CHOICES.map(c => [c, c])];
  box.innerHTML = opts.map(([v, t]) => `<div class="sw ${v === cur ? 'on' : ''}" data-v="${v}" title="${t}" style="background:${v === 'none' || v === 'default' ? 'var(--card2);box-shadow:inset 0 0 0 1px var(--line2)' : v === 'windows' ? 'conic-gradient(#0078d4,#60cdff,#0078d4)' : v}"></div>`).join('');
  box.onclick = e => { const sw = e.target.closest('.sw'); if (!sw) return; box.querySelectorAll('.sw').forEach(x => x.classList.toggle('on', x === sw)); onPick(sw.dataset.v); };
}
const THEMES = {
  dark: { '--bg': '#1c1c1c', '--side': '#202020', '--card': '#2b2b2b', '--card2': '#323232', '--hover': '#3a3a3a', '--line': 'rgba(255,255,255,.08)', '--line2': 'rgba(255,255,255,.14)', '--text': '#ffffff', '--text2': 'rgba(255,255,255,.79)', '--dim': 'rgba(255,255,255,.55)', '--ok': '#6ccb5f', '--bad': '#ff99a4', '--warn': '#fce100', '--shadow': '0 8px 32px rgba(0,0,0,.35)' },
  light: { '--bg': '#f3f3f3', '--side': '#ebebeb', '--card': '#fbfbfb', '--card2': '#f6f6f6', '--hover': '#eaeaea', '--line': 'rgba(0,0,0,.08)', '--line2': 'rgba(0,0,0,.15)', '--text': '#1b1b1b', '--text2': 'rgba(0,0,0,.78)', '--dim': 'rgba(0,0,0,.55)', '--ok': '#0f7b0f', '--bad': '#c42b1c', '--warn': '#9d5d00', '--shadow': '0 8px 32px rgba(0,0,0,.14)' },
};
let WIN_ACCENT = null;
async function applyAppTheme() {
  const s = (C && C.settings) || {};
  let mode = s.appTheme || 'system';
  if (mode === 'system') mode = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(THEMES[mode])) root.setProperty(k, v);
  let acc = mode === 'light' ? '#005fb8' : '#60cdff';
  const pick = s.appAccent || 'default';
  if (pick === 'windows') {
    if (!WIN_ACCENT) WIN_ACCENT = await inv('accent_colors').catch(() => null);
    if (WIN_ACCENT && WIN_ACCENT.length >= 6) acc = mode === 'light' ? WIN_ACCENT[4] : WIN_ACCENT[1];
  } else if (pick !== 'default') acc = pick;
  root.setProperty('--acc', acc);
  // readable text on the accent color
  const n = parseInt(acc.slice(1), 16), lum = (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255;
  root.setProperty('--acc-text', lum > 0.6 ? '#000' : '#fff');
}
matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => applyAppTheme());

// ---------- drag & drop from File Explorer ----------
listen('tauri://drag-enter', () => { if (curGroup() && curGroup().type !== 'folder') $('#dropOv').classList.add('on'); });
listen('tauri://drag-leave', () => $('#dropOv').classList.remove('on'));
listen('tauri://drag-drop', e => {
  $('#dropOv').classList.remove('on');
  const g = curGroup(); if (!g) return toast('Select or create a group first');
  if (g.type === 'folder') return;
  addPaths(g, e.payload.paths || []);
});
listen('select-group', e => { if (C.groups.some(g => g.id === e.payload)) select(e.payload); });

// ---------- updates ----------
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

// ---------- boot ----------
async function boot() {
  $('#btnNew').innerHTML = ico('plus', 16) + 'New group';
  $('#btnHelp').innerHTML = ico('help') + 'How it works';
  $('#btnSettings').innerHTML = ico('settings') + 'Settings';
  $('#btnExtras').innerHTML = ico('app') + 'Extras';
  let raw = await inv('load_config');
  try { C = raw ? JSON.parse(raw) : null; } catch { C = null; }
  if (!C || !Array.isArray(C.groups)) C = defaults();
  C.settings = Object.assign(defaults().settings, C.settings || {});
  C.settings.extras = mergeExtras(C.settings.extras);
  // people who used MyDesk before the tour existed have already set things up
  if (C.settings.tourDone === undefined) C.settings.tourDone = C.groups && C.groups.length > 0 ? true : false;
  C.groups.forEach(g => { g.items = Array.isArray(g.items) ? g.items : []; g.items.forEach(it => { if (!it.id) it.id = uid(); }); });
  if (!C.settings.autostartAsked) { C.settings.autostartAsked = true; inv('set_autostart', { on: true }); inv('save_config', { json: JSON.stringify(C) }); }
  applyAppTheme();
  selId = C.groups[0]?.id || null;
  const ps = await inv('pinned_state', { ids: C.groups.map(g => g.id) });
  C.groups.forEach((g, i) => pinned[g.id] = ps[i]);
  renderSide(); renderMain(); applyHotkeys();
  $('#btnNew').onclick = addGroup;
  $('#btnSettings').onclick = openSettings;
  $('#btnHelp').onclick = openHelp;
  $('#btnExtras').onclick = openExtras;
  applyExtras();
  if (!C.settings.tourDone) setTimeout(startTour, 300);
  if (!TA && location.hash === '#extras') openExtras(); // browser preview only
  // updates: once at start and then once a day
  const updCheck = async () => { if (C.settings.autoUpdate === false) return; const u = await inv('check_update').catch(() => null); if (u) showUpdate(u); };
  setTimeout(updCheck, 4000); setInterval(updCheck, 24 * 3600 * 1000);
  // pinned state can change while we are open (the user unpins)
  setInterval(async () => {
    if (document.hidden || !C.groups.length) return;
    const ps = await inv('pinned_state', { ids: C.groups.map(g => g.id) });
    let changed = false; C.groups.forEach((g, i) => { if (pinned[g.id] !== ps[i]) { pinned[g.id] = ps[i]; changed = true; } });
    if (changed) { renderSide(); if (!document.querySelector('.ov')) renderMain(); }
  }, 5000);
}
document.addEventListener('contextmenu', e => { if (!e.target.closest('input')) e.preventDefault(); });
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.code === 'KeyN') { e.preventDefault(); addGroup(); }
  if (e.code === 'F5' || (e.ctrlKey && e.code === 'KeyR')) e.preventDefault();
});
boot();

// ---------- browser mock (for testing outside the app) ----------
function mockInvoke(cmd, a) {
  const DEMO = window.parent !== window && !!window.parent.MYDESK_DEMO; // README pictures
  const ls = window.localStorage;
  const fake = n => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="12" fill="hsl(${(n * 47) % 360},70%,55%)"/></svg>`)}`;
  switch (cmd) {
    case 'load_config': return Promise.resolve(ls.getItem('mydesk') || '');
    case 'save_config': ls.setItem('mydesk', a.json); return Promise.resolve();
    case 'pinned_state': return Promise.resolve(a.ids.map(() => DEMO));
    case 'list_apps': return Promise.resolve(['Google Chrome', 'Discord', 'Spotify', 'Minecraft Launcher', 'Visual Studio Code', 'Steam', 'OBS Studio', 'Notepad', 'Calculator', 'Paint', 'WhatsApp', 'Microsoft Edge', 'Epic Games Launcher'].map(n => ({ name: n, target: 'shell:AppsFolder\\' + n })));
    case 'list_taskbar_pins': return Promise.resolve(['Google Chrome', 'Discord', 'File Explorer', 'Spotify'].map(n => ({ name: n, target: 'C:\\pins\\' + n + '.lnk' })));
    case 'check_paths': return Promise.resolve(a.paths.map((p, i) => DEMO || i !== 1));
    case 'get_icons': return Promise.resolve(a.targets.map((t, i) => fake(t.length + i)));
    case 'pick_files': return Promise.resolve(a.folder ? ['C:\\Users\\me\\Documents'] : ['C:\\Games\\game.exe']);
    case 'make_shortcut': return Promise.resolve({ path: 'C:\\x\\' + a.name + '.lnk', pinned: false });
    case 'get_autostart': return Promise.resolve(true);
    case 'set_autostart': return Promise.resolve(a.on);
    case 'set_hotkeys': return Promise.resolve([]);
    case 'apply_extras': return Promise.resolve();
    case 'accent_colors': return Promise.resolve(['#99ebff', '#4cc2ff', '#0091f8', '#0078d4', '#005eb7', '#003d92', '#001968', '#0063b1']);
    default: console.log('mock', cmd, a); return Promise.resolve(null);
  }
}
