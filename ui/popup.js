// MyDesk popup (opens from the taskbar). Created by NOAM2509_S
'use strict';
const inv = window.__TAURI__.core.invoke;
const listen = window.__TAURI__.event.listen;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let C = null, G = null, ITEMS = [], view = [], sel = -1, busy = false, query = '', USAGE = {}, menuFor = null;
const L = m => inv('log', { msg: String(m) }).catch(() => {});
window.onerror = (m, src, line) => L(`error ${m} @${line}`);
window.onunhandledrejection = e => L(`reject ${e.reason}`);
const iconCache = new Map();

const extOf = n => { const m = /\.([^.\\]+)$/.exec(n || ''); return m ? m[1].toLowerCase() : ''; };
const ukey = it => it.uk || `${G.id}:${it.id || it.target}`;
// ---------- quick search (Spotlight style): every group item + every installed app ----------
let APPS = null, APPS_T = 0;
const SVG = {
  search: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>',
  calc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h1M12 12h1M15.5 12h0M8.5 15.5h1M12 15.5h1M15.5 15.5h0"/></svg>',
  web: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  min: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 17h14"/></svg>',
  folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v8.8A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3.5l7 2.6v5.4c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6.1z"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="#ff6b6b" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  go: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 5h5v5M19 5l-8 8M17 14v4a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 4 18V8a1.5 1.5 0 0 1 1.5-1.5H10"/></svg>',
};
async function buildSearch() {
  const out = [], seen = new Set();
  const groups = C.groups || [];
  const gi = await Promise.all(groups.map(g => groupIconURL(g, 64)));
  groups.forEach((g, i) => out.push({ id: g.id, name: g.name, kind: 'group', target: g.id, icon: gi[i], sub: 'Group', uk: '__search__:g:' + g.id }));
  for (const g of groups) for (const it of g.items || []) {
    if (it.kind === 'sep' || !it.target) continue;
    const k = it.target.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    out.push({ ...it, sub: g.name, uk: `${g.id}:${it.id || it.target}` });
  }
  if (!APPS || Date.now() - APPS_T > 600000) { APPS = await inv('list_apps').catch(() => []); APPS_T = Date.now(); }
  for (const a of APPS) {
    const k = a.target.toLowerCase(); if (seen.has(k)) continue; seen.add(k);
    out.push({ name: a.name, target: a.target, kind: 'app', sub: 'App', uk: '__search__:' + a.target });
  }
  return out;
}
function calcValue(q) {
  if (!/^[\d\s.+\-*/()%^]+$/.test(q) || !/\d\s*[+\-*/%^]\s*[\d(]/.test(q)) return null;
  try { const v = Function('"use strict";return (' + q.replace(/\^/g, '**') + ')')(); return Number.isFinite(v) ? +v.toPrecision(12) : null; } catch { return null; }
}
// KNOWN_SITES (sites.js): well-known sites that scammers copy with one or two letters changed
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
function typoOf(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  for (const real of KNOWN_SITES) {
    if (host === real || host.endsWith('.' + real)) return null;
  }
  const labels = host.split('.');
  for (const real of KNOWN_SITES) {
    const parts = real.split('.'), n = parts.length, name = parts[0], suffix = parts.slice(1).join('.');
    // short names (x.com, ea.com, hp.com) sit one letter away from lots of real sites, so they are not checked
    if (name.length < 5 || labels.length < n) continue;
    // same name with another ending (google.de) is a real site; only a changed name with the same ending is a typo
    if (labels.slice(-n + 1).join('.') !== suffix) continue;
    const dist = editDistance(labels[labels.length - n], name);
    if (dist > 0 && dist <= (name.length >= 10 ? 2 : 1)) {
      const fixedHost = labels.slice(0, -n).concat(real).join('.');
      u.hostname = (u.hostname.toLowerCase().startsWith('www.') ? 'www.' : '') + fixedHost;
      return { real, fixed: u.href.replace(/\/$/, '') };
    }
  }
  return null;
}
function searchResults() {
  const q = query.trim().toLowerCase();
  if (!q) {
    // nothing typed yet: what you opened last
    const recent = ITEMS.filter(it => USAGE[it.uk]).sort((a, b) => (USAGE[b.uk].t || 0) - (USAGE[a.uk].t || 0)).slice(0, 8);
    return recent.length ? recent : ITEMS.filter(it => it.kind !== 'app').slice(0, 8);
  }
  const score = it => {
    const n = it.name.toLowerCase();
    let s = n === q ? 100 : n.startsWith(q) ? 60 : n.split(/[\s\-_.]+/).some(w => w.startsWith(q)) ? 40 : n.includes(q) ? 20 : 0;
    if (!s) { let i = 0; for (const ch of n) if (ch === q[i]) i++; if (i === q.length && q.length > 1) s = 5; }
    if (!s) return 0;
    return s + Math.min(15, (USAGE[it.uk]?.n || 0)) + (it.kind === 'group' ? 3 : it.kind !== 'app' ? 2 : 0);
  };
  const res = ITEMS.map(it => [it, score(it)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 7).map(x => x[0]);
  const v = calcValue(query.trim());
  if (v !== null) res.unshift({ name: '= ' + v.toLocaleString('en-US', { maximumFractionDigits: 10 }), kind: 'calc', value: String(v), svg: SVG.calc, sub: 'Enter copies it' });
  const raw = query.trim();
  if (/^[a-z]:\\/i.test(raw) || /^https?:\/\//i.test(raw) || /^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(raw)) {
    const target = /^[a-z]:\\|^https?:/i.test(raw) ? raw : 'https://' + raw;
    const typo = /^https?:/i.test(target) && typoOf(target);
    if (typo) {
      // scammers buy misspelled addresses (githut.io, gooogle.com); offer the real one first
      res.unshift({ name: 'Open ' + typo.fixed.replace(/^https:\/\//, ''), kind: 'go', target: typo.fixed, svg: SVG.go, sub: `Did you mean ${typo.real}?` });
      res.push({ name: 'Open ' + raw + ' anyway', kind: 'go', target, svg: SVG.go, sub: `Careful: looks like a misspelling of ${typo.real}` });
    } else res.push({ name: 'Open ' + raw, kind: 'go', target, svg: SVG.go, sub: '' });
  }
  if (C.settings?.extras?.search?.web !== false) res.push({ name: `Search the web for "${raw}"`, kind: 'web', target: 'https://www.google.com/search?q=' + encodeURIComponent(raw), svg: SVG.web, sub: '' });
  return res.slice(0, 8);
}
async function fillSearchIcons(list) {
  const need = list.filter(it => !it.icon && !it.svg && !it.emoji && it.target && !iconCache.has(it.target));
  if (!need.length) return;
  const res = await inv('get_icons', { targets: need.map(i => i.target), size: 48 }).catch(() => []);
  need.forEach((it, i) => iconCache.set(it.target, res[i] || ''));
  ITEMS.forEach(it => { if (!it.icon && iconCache.get(it.target)) it.icon = iconCache.get(it.target); });
  if (G && G.id === '__search__') render();
}


async function loadItems() {
  if (G.type !== 'folder') return G.items || [];
  // live folder: newest files, read fresh every time the popup opens
  let list = [];
  try { list = await inv('list_folder', { path: G.folder, limit: G.folderLimit || 24, sort: G.folderSort || 'date' }); } catch { list = []; }
  const items = list.map(f => ({ name: f.name, target: f.path, kind: f.dir ? 'folder' : 'file', dir: f.dir, key: f.dir ? 'dir' : (['exe', 'lnk', 'ico', 'url', ''].includes(extOf(f.name)) ? f.path : '.' + extOf(f.name)) }));
  const need = [...new Map(items.filter(i => !iconCache.has(i.key)).map(i => [i.key, i.target])).entries()];
  if (need.length) {
    const res = await inv('get_icons', { targets: need.map(n => n[1]), size: 48 });
    need.forEach(([k], i) => iconCache.set(k, res[i] || ''));
  }
  items.forEach(i => i.icon = iconCache.get(i.key) || '');
  return items;
}

async function show() {
  const p = $('#p').getBoundingClientRect();
  const st = popStyle(C.settings || {});
  await inv('popup_show', { w: Math.ceil(p.width), h: Math.ceil(p.height), blur: st !== 'solid', pos: G && G.id === '__search__' ? 'center' : C.settings?.pos || 'taskbar', round: C.settings?.round || 'round', effect: st, light: document.body.classList.contains('th-light') });
}
async function open(id) {
  if (busy) return; busy = true;
  try {
    const raw = await inv('load_config');
    C = raw ? JSON.parse(raw) : { settings: {}, groups: [] };
    if (id === '__menu__') {
      // the groups menu: every group as one button
      const groups = C.groups || [];
      const icons = await Promise.all(groups.map(g => groupIconURL(g, 96)));
      G = { id: '__menu__', name: 'Groups', cols: Math.min(4, Math.max(1, groups.length)), iconSize: 44, labels: true, layout: 'grid', sort: 'manual',
        items: groups.map((g, i) => ({ id: g.id, name: g.name, kind: 'group', target: g.id, icon: icons[i] })) };
    } else if (id.startsWith('__app__:')) {
      // right-click on an app in the dock
      const [name, target, run] = id.slice(8).split('\u0001');
      const A = (act, n, svg) => ({ kind: 'act', act, name: n, target, svg });
      const items = run === '1'
        ? [A('front', 'Show', SVG.go), A('new', 'Open a new window', SVG.plus), A('min', 'Minimize', SVG.min), A('reveal', 'Open file location', SVG.folder), A('admin', 'Run as administrator', SVG.shield), A('close', 'Close', SVG.close)]
        : [A('new', 'Open', SVG.go), A('admin', 'Run as administrator', SVG.shield), A('reveal', 'Open file location', SVG.folder)];
      G = { id: '__app__', name, cols: 1, iconSize: 20, labels: true, layout: 'list', sort: 'manual', items };
    } else if (id === '__note__') {
      G = { id: '__note__', name: 'Quick note', items: [] };
      NOTE = await inv('note_load').catch(() => '');
    } else if (id.startsWith('__color__:')) {
      G = { id: '__color__', name: 'Color', color: id.slice(10), items: [] };
      try { await navigator.clipboard.writeText(G.color); } catch {}
    } else if (id === '__search__') {
      G = { id: '__search__', name: 'Search', cols: 1, iconSize: 28, labels: true, layout: 'list', sort: 'manual', items: [] };
    } else if (id === '__downloads__') {
      // the Downloads stack from the dock: newest files first
      const path = await inv('known_folder', { name: 'downloads' });
      G = { id: '__downloads__', name: 'Downloads', type: 'folder', folder: path, folderLimit: 24, folderSort: 'date', cols: 4, iconSize: 40, labels: true, layout: 'grid' };
    } else G = (C.groups || []).find(g => g.id === id);
    if (!G) return;
    ITEMS = G.id === '__search__' ? await buildSearch() : await loadItems();
    USAGE = (G.sort === 'used' || G.sort === 'recent' || G.id === '__search__') ? await inv('get_usage').catch(() => ({})) : {};
    query = ''; menuFor = null;
    render();
    document.body.classList.remove('in');
    await show();
    void document.body.offsetWidth; document.body.classList.add('in');
    window.focus();
    if (G.id === '__note__') { const t = $('#note'); t.focus(); t.selectionStart = t.selectionEnd = t.value.length; }
  } finally { busy = false; }
}

function popStyle(s) { return s.popStyle || (s.blur === false ? 'solid' : 'acrylic'); }
let ACCENT = null;
function themeClass(s) {
  let t = s.theme || 'system';
  if (t === 'system') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  return `th-${t} an-${s.anim || 'slide'} rd-${s.round || 'round'}`;
}

// items in the order the group wants, with separators kept only in "my order"
function ordered() {
  if (G.id === '__search__') return searchResults();
  const q = query.toLowerCase();
  let list = ITEMS;
  const sort = G.type === 'folder' ? 'manual' : (G.sort || 'manual');
  if (q || sort !== 'manual') list = list.filter(it => it.kind !== 'sep');
  if (q) list = list.filter(it => it.name.toLowerCase().includes(q));
  if (sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (sort === 'used') list = [...list].sort((a, b) => (USAGE[ukey(b)]?.n || 0) - (USAGE[ukey(a)]?.n || 0));
  if (sort === 'recent') list = [...list].sort((a, b) => (USAGE[ukey(b)]?.t || 0) - (USAGE[ukey(a)]?.t || 0));
  // drop separators at the very start/end or doubled
  // a named heading may start the group; empty separators only between items
  return list.filter((it, i, a) => it.kind !== 'sep' || (i < a.length - 1 && a[i + 1].kind !== 'sep' && (i > 0 || !!it.name)));
}

function render() {
  const s = C.settings || {};
  const list = G.layout === 'list';
  const st = popStyle(s);
  document.body.className = (st !== 'solid' ? 'blur' : 'solid') + ` fx-${st} sz-${s.popSize || 'normal'}` + (list ? ' list' : '') + ' ' + themeClass(s) +
    (s.showTitle === false ? ' notitle' : '') + (s.showNumbers === false ? ' nonum' : '') + (query ? ' searching' : '') + (menuFor ? ' inmenu' : '') + (G && G.id === '__search__' ? ' spot nonum' : '') + (G && ['__app__', '__note__', '__color__'].includes(G.id) ? ' appmenu' : '') +
    (s.highlight && s.highlight !== 'none' ? ' hl' : '') + (document.body.classList.contains('in') ? ' in' : '');
  const bs = document.body.style;
  bs.setProperty('--tint', ((s.tint ?? 42) / 100).toFixed(2));
  bs.setProperty('--as', String(s.animSpeed ?? 1));
  if (s.highlight === 'windows') { if (ACCENT) bs.setProperty('--acc', ACCENT); else inv('accent_colors').then(a => { if (a && a.length) { ACCENT = a[2]; bs.setProperty('--acc', ACCENT); } }).catch(() => {}); }
  else if (s.highlight && s.highlight !== 'none') bs.setProperty('--acc', s.highlight);
  if (menuFor) return renderMenu();
  if (G.id === '__note__') return renderNote();
  if (G.id === '__color__') return renderColor();
  const entries = ordered();
  view = entries.filter(it => it.kind !== 'sep');
  const spot = G.id === '__search__';
  if (spot) { $('#t').innerHTML = query ? esc(query) + '<i class="car"></i>' : '<i class="car"></i><span class="ph">Search apps, groups, files - or type a sum</span>'; if (!$('.hd svg')) $('.hd').insertAdjacentHTML('afterbegin', SVG.search); }
  else { $('.hd svg') && $('.hd svg').remove(); $('#t').innerHTML = query ? `<span class="q">Search: ${esc(query)}</span>` : esc(G.name); }
  const size = G.iconSize || 40;
  const labels = G.labels !== false;
  const total = ITEMS.filter(it => it.kind !== 'sep').length, n = view.length;
  const cols = list ? 1 : Math.max(1, Math.min(G.cols || 4, total || 1));
  const cellW = spot ? 560 : list ? 260 : Math.max(size + 22, labels ? Math.max(78, size + 30) : size + 22);
  const g = $('#g');
  g.style.gridTemplateColumns = `repeat(${cols}, ${cellW}px)`;
  $('#p').style.width = (cols * cellW + (cols - 1) * 4 + 24) + 'px';
  if (!total && !spot) {
    g.style.gridTemplateColumns = '220px';
    $('#p').style.width = '244px';
    g.innerHTML = G.type === 'folder' ? `<div class="emp">This folder is empty</div>` : `<div class="emp">This group is empty<br><button id="addNow">Add apps</button></div>`;
    $('#addNow') && ($('#addNow').onclick = () => inv('open_manager', { group: G.id }));
    return;
  }
  if (!n) { g.innerHTML = `<div class="emp" style="grid-column:1/-1">${spot && !query ? 'Start typing to search' : `Nothing matches "${esc(query)}"`}</div>`; sel = -1; return; }
  let k = -1;
  g.innerHTML = entries.map(it => {
    if (it.kind === 'sep') return `<div class="sep">${it.name ? `<span>${esc(it.name)}</span>` : ''}</div>`;
    k++;
    return `<div class="i" data-k="${k}" title="${esc(it.name)}${it.admin ? ' (administrator)' : ''}">
    ${k < 9 ? `<span class="k">${k + 1}</span>` : ''}${it.admin ? '<span class="adm">🛡️</span>' : ''}
    <div class="ic" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.82)}px">${it.emoji ? it.emoji : it.svg ? it.svg : it.icon ? `<img src="${it.icon}" alt="">` : spot ? '' : defaultEmoji(it)}</div>
    ${labels || list ? `<div class="n">${esc(it.name)}</div>` : ''}${spot && it.sub ? `<span class="sub">${esc(it.sub)}</span>` : ''}</div>`;
  }).join('');
  g.querySelectorAll('.i').forEach(el => {
    el.onclick = e => go(+el.dataset.k, e.ctrlKey);
    el.onauxclick = e => { if (e.button === 1) go(+el.dataset.k, true); };
    el.oncontextmenu = e => { e.preventDefault(); const it = view[+el.dataset.k]; if (G.id !== '__menu__' && it && it.target && !['group', 'calc', 'web', 'go', 'act'].includes(it.kind)) openMenu(+el.dataset.k); };
    el.onmouseenter = () => setSel(+el.dataset.k);
  });
  sel = query || spot ? 0 : -1; if (query || spot) setSel(0);
  if (spot) fillSearchIcons(view);
}

// right-click: a small list of actions in place of the grid
function openMenu(k) {
  const it = view[k]; if (!it) return;
  menuFor = it; render(); show();
}
function renderMenu() {
  const it = menuFor;
  const isUrl = /^[a-z]+:\/\//i.test(it.target || '');
  const canReveal = !isUrl && /[\\/]/.test(it.target || '');
  $('#t').innerHTML = `<span class="back" id="back">‹</span> ${esc(it.name)}`;
  $('#g').style.gridTemplateColumns = '220px';
  $('#p').style.width = '244px';
  $('#g').innerHTML = `<div class="menu">
    <button data-a="open">Open</button>
    ${!isUrl ? '<button data-a="admin">Run as administrator</button>' : ''}
    ${canReveal ? '<button data-a="reveal">Open file location</button>' : ''}
    <button data-a="copy">Copy path</button>
    ${G.type !== 'folder' ? '<button data-a="edit">Edit group</button>' : ''}
  </div>`;
  $('#back').onclick = () => { menuFor = null; render(); show(); };
  $('#g').querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    const a = b.dataset.a;
    if (a === 'open') launch(it, true);
    if (a === 'admin') launch({ ...it, admin: true }, true);
    if (a === 'reveal') { inv('reveal', { path: it.target }); inv('popup_hide'); }
    if (a === 'copy') { try { await navigator.clipboard.writeText(it.target); } catch {} inv('popup_hide'); }
    if (a === 'edit') inv('open_manager', { group: G.id });
  });
}

function setSel(k) {
  sel = k;
  document.querySelectorAll('.i').forEach(el => el.classList.toggle('sel', +el.dataset.k === k));
}
async function launch(it, closeAfter) {
  if (it.kind === 'group') { inv('preview_group', { id: it.id }); if (it.uk) inv('bump_usage', { key: it.uk }).catch(() => {}); return; }
  if (it.kind === 'act') {
    if (it.act === 'new') inv('launch', { target: it.target, hide: true }).catch(() => {});
    else if (it.act === 'admin') inv('launch', { target: it.target, hide: true, admin: true }).catch(() => {});
    else { inv('app_action', { target: it.target, what: it.act }); inv('popup_hide'); }
    return;
  }
  if (it.kind === 'calc') { try { await navigator.clipboard.writeText(it.value); } catch {} inv('popup_hide'); return; }
  try {
    await inv('launch', { target: it.target, hide: closeAfter, args: it.args || null, admin: !!it.admin });
    if (G.type !== 'folder' && it.kind !== 'web' && it.kind !== 'go') inv('bump_usage', { key: ukey(it) }).catch(() => {});
  } catch (e) { menuFor = null; render(); $('#t').textContent = String(e); }
}
function go(k, keepOpen) {
  const it = view[k]; if (!it) return;
  launch(it, (C.settings?.closeOnLaunch !== false) && !keepOpen);
}

$('#all').onclick = async () => {
  if (G.type === 'folder') { inv('launch', { target: G.folder, hide: true }).catch(() => {}); return; }
  for (const it of view.slice(0, 20)) { try { await inv('launch', { target: it.target, hide: false, args: it.args || null, admin: !!it.admin }); } catch {} }
  inv('popup_hide');
};
$('#ed').onclick = () => inv('open_manager', { group: G.id.startsWith('__') ? null : G.id });

document.addEventListener('keydown', e => {
  if (!G) return;
  if (G.id === '__note__' || G.id === '__color__') { if (e.code === 'Escape') inv('popup_hide'); return; }
  if (menuFor) { if (e.code === 'Escape' || e.code === 'Backspace') { menuFor = null; render(); show(); } return; }
  const n = view.length, list = G.layout === 'list';
  const total = ITEMS.filter(it => it.kind !== 'sep').length;
  const cols = list ? 1 : Math.max(1, Math.min(G.cols || 4, total || 1));
  if (e.code === 'Escape') { if (query) { query = ''; render(); } else inv('popup_hide'); return; }
  if (e.code === 'Backspace') { if (query) { query = query.slice(0, -1); render(); } return; }
  const d = !query && G.id !== '__search__' && (/^Digit([1-9])$/.exec(e.code) || /^Numpad([1-9])$/.exec(e.code));
  if (d) return go(+d[1] - 1, e.ctrlKey);
  if (e.code === 'Enter' && sel >= 0) return go(sel, e.ctrlKey);
  if (e.code === 'ContextMenu' && sel >= 0) return openMenu(sel);
  const mv = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: cols, ArrowUp: -cols, Tab: e.shiftKey ? -1 : 1 }[e.code];
  if (mv) { e.preventDefault(); setSel(sel < 0 ? 0 : Math.min(n - 1, Math.max(0, sel + mv))); return; }
  // type to search inside the group
  if (e.key.length === 1 && !e.ctrlKey && !e.altKey && (query || G.id === '__search__' || !/[0-9]/.test(e.key))) { e.preventDefault(); query += e.key; render(); }
});
document.addEventListener('contextmenu', e => e.preventDefault());
// Ctrl+V pastes into the search, so addresses do not have to be typed by hand
document.addEventListener('paste', e => {
  if (!G || menuFor || G.id === '__note__' || G.id === '__color__') return;
  const t = (e.clipboardData?.getData('text') || '').replace(/\s+/g, ' ').trim();
  if (!t) return;
  e.preventDefault(); query += t.slice(0, 300); render();
});

listen('show-group', async () => { const id = await inv('popup_take'); if (id) open(id); });
listen('popup-hidden', () => { setSel(-1); query = ''; menuFor = null; document.body.classList.remove('in'); });
// cold start: the app was launched by the taskbar click itself
inv('popup_take').then(id => { if (id) open(id); });

// ---------- quick note: one scratch pad that saves itself ----------
let NOTE = '', noteT = 0;
function renderNote() {
  $('#t').textContent = 'Quick note';
  $('#g').style.gridTemplateColumns = '380px';
  $('#p').style.width = '404px';
  $('#g').innerHTML = `<textarea id="note" spellcheck="false" placeholder="Write anything - it is saved as you type."></textarea><div class="noteFoot"><span id="noteS">Saved</span><button id="noteCopy">Copy all</button></div>`;
  const t = $('#note'); t.value = NOTE;
  t.oninput = () => { NOTE = t.value; $('#noteS').textContent = 'Saving…'; clearTimeout(noteT); noteT = setTimeout(async () => { await inv('note_save', { text: NOTE }); $('#noteS').textContent = 'Saved'; }, 400); };
  $('#noteCopy').onclick = async () => { try { await navigator.clipboard.writeText(t.value); $('#noteS').textContent = 'Copied'; } catch {} };
}
// ---------- color picker result ----------
function renderColor() {
  const hex = G.color, n = parseInt(hex.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255;
  $('#t').textContent = 'Color under the mouse';
  $('#g').style.gridTemplateColumns = '260px';
  $('#p').style.width = '284px';
  const row = (label, v) => `<button class="cRow" data-v="${v}"><span>${label}</span><b>${v}</b></button>`;
  $('#g').innerHTML = `<div class="swatchBig" style="background:${hex}"></div>
    ${row('HEX', hex.toUpperCase())}${row('RGB', `rgb(${r}, ${g}, ${b})`)}<div class="noteFoot"><span id="colS">HEX copied - click a row to copy it</span></div>`;
  $('#g').querySelectorAll('.cRow').forEach(b2 => b2.onclick = async () => { try { await navigator.clipboard.writeText(b2.dataset.v); $('#colS').textContent = 'Copied ' + b2.dataset.v; } catch {} });
}
