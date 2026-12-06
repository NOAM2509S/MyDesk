// Draws a group's taskbar icon on a canvas. MyDesk by NOAM2509_S
const COLORS = [
  ['#6f8cff', '#45b4f7'], ['#8b5cf6', '#ec4899'], ['#f97316', '#facc15'], ['#10b981', '#06b6d4'],
  ['#ef4444', '#f97316'], ['#0ea5e9', '#6366f1'], ['#22c55e', '#84cc16'], ['#e11d48', '#9333ea'],
  ['#334155', '#64748b'], ['#111827', '#374151'], ['#f472b6', '#fb7185'], ['#14b8a6', '#3b82f6'],
  ['#ffffff00', '#ffffff00']
];
const imgCache = new Map();
function loadImg(src) {
  if (!src) return Promise.resolve(null);
  if (imgCache.has(src)) return imgCache.get(src);
  const p = new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  imgCache.set(src, p);
  return p;
}
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function drawEmoji(c, e, cx, cy, size) {
  c.save(); c.font = `${size}px "Segoe UI Emoji","Segoe UI Symbol",sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(e, cx, cy + size * 0.06); c.restore();
}
// item icon (image or emoji) drawn into box
async function drawItem(c, it, x, y, s) {
  if (it.emoji) return drawEmoji(c, it.emoji, x + s / 2, y + s / 2, s * 0.86);
  const im = await loadImg(it.icon);
  if (im) { c.drawImage(im, x, y, s, s); return; }
  drawEmoji(c, defaultEmoji(it), x + s / 2, y + s / 2, s * 0.86);
}
function defaultEmoji(it) {
  const t = (it.target || '').toLowerCase();
  if (t.startsWith('http')) return '🌐';
  if (it.kind === 'folder') return '📁';
  return '📄';
}
async function renderGroupIcon(g, size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
  const mode = g.iconMode || 'auto';
  const pad = size * 0.04;
  if (mode === 'image' && g.image) {
    const im = await loadImg(g.image);
    if (im) {
      c.save(); rr(c, pad, pad, size - pad * 2, size - pad * 2, size * 0.2); c.clip();
      const sc = Math.max((size - pad * 2) / im.width, (size - pad * 2) / im.height);
      const w = im.width * sc, h = im.height * sc;
      c.drawImage(im, (size - w) / 2, (size - h) / 2, w, h); c.restore();
      return cv;
    }
  }
  const col = COLORS[g.color ?? 0] || COLORS[0];
  const clear = col[0] === '#ffffff00';
  if (!clear) {
    const gr = c.createLinearGradient(0, 0, size, size); gr.addColorStop(0, col[0]); gr.addColorStop(1, col[1]);
    c.fillStyle = gr; rr(c, pad, pad, size - pad * 2, size - pad * 2, size * 0.22); c.fill();
    // glass highlight
    c.save(); rr(c, pad, pad, size - pad * 2, size - pad * 2, size * 0.22); c.clip();
    const hl = c.createLinearGradient(0, 0, 0, size); hl.addColorStop(0, 'rgba(255,255,255,.22)'); hl.addColorStop(.5, 'rgba(255,255,255,0)');
    c.fillStyle = hl; c.fillRect(0, 0, size, size); c.restore();
  }
  if (mode === 'emoji') {
    drawEmoji(c, g.emoji || '📁', size / 2, size / 2, size * (clear ? 0.86 : 0.6));
    return cv;
  }
  const items = (g.items || []).filter(it => it.kind !== 'sep').slice(0, 4);
  if (!items.length) { drawEmoji(c, g.emoji || '📁', size / 2, size / 2, size * 0.55); return cv; }
  if (items.length === 1) { const s = size * 0.62; await drawItem(c, items[0], (size - s) / 2, (size - s) / 2, s); return cv; }
  // 2x2 grid (2 or 3 items still use the grid so the look stays consistent)
  const inner = size * (clear ? 0.92 : 0.72), gap = size * (size <= 32 ? 0.04 : 0.06);
  const s = (inner - gap) / 2, ox = (size - inner) / 2, oy = (size - inner) / 2;
  const pos = [[0, 0], [1, 0], [0, 1], [1, 1]];
  if (items.length === 2) { pos[0] = [0, 0.5]; pos[1] = [1, 0.5]; }
  if (items.length === 3) { pos[2] = [0.5, 1]; }
  for (let i = 0; i < items.length; i++) {
    const [cx, cy] = pos[i];
    await drawItem(c, items[i], ox + cx * (s + gap), oy + cy * (s + gap), s);
  }
  return cv;
}
async function groupIconURL(g, size = 64) { return (await renderGroupIcon(g, size)).toDataURL('image/png'); }
