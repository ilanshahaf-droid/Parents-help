// Shared code for the guides site: data access + drawing the markings on screenshots.
const SB_URL = 'https://btbqngxgxsvbcocxxdhk.supabase.co';
const SB_KEY = 'sb_publishable_Of5qMA4Ah3-RIlVs0O9waQ_jzs9fY_z';

const DEVICES = {
  phone: { icon: '📱', name: 'טלפון', full: 'טלפון סמסונג (Galaxy A37)' },
  pc: { icon: '💻', name: 'מחשב', full: 'מחשב (Windows 11)' },
  other: { icon: '💡', name: 'כללי', full: 'כללי' },
};

async function sbGet(path) {
  const r = await fetch(SB_URL + '/rest/v1/' + path, { headers: { apikey: SB_KEY } });
  if (!r.ok) throw new Error('שגיאה בטעינה (' + r.status + ')');
  return r.json();
}

async function sbRpc(fn, body) {
  const r = await fetch(SB_URL + '/rest/v1/rpc/' + fn, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) {
    if (t.includes('bad key')) throw new Error('קוד העריכה שגוי');
    throw new Error('שגיאה (' + r.status + ')');
  }
  return t ? JSON.parse(t) : null;
}

const listPublished = () =>
  sbGet('help_guides?select=id,title,device,category,summary,step_count,sort,updated_at&published=eq.true&order=sort.asc,updated_at.desc');
const getPublished = async (id) => (await sbGet('help_guides?select=*&id=eq.' + encodeURIComponent(id)))[0];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------------- markings ----------------
   Each marking: {t, x, y, x2, y2, r, text} — positions are fractions (0..1) of the image size.
   t: 'circle' | 'rect' | 'arrow' | 'tap' | 'label'                                        */
const MARK_COLOR = '#E53935';
const SVGNS = 'http://www.w3.org/2000/svg';

function drawMarks(svg, marks, W, H, opts = {}) {
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = '';
  const sw = Math.max(3, W * 0.009); // stroke width
  const defs = el('defs', {});
  const mk = el('marker', { id: 'ah' + (opts.uid || ''), viewBox: '0 0 10 10', refX: 6, refY: 5, markerWidth: 4, markerHeight: 4, orient: 'auto-start-reverse' });
  mk.appendChild(el('path', { d: 'M0,0 L10,5 L0,10 z', fill: MARK_COLOR }));
  defs.appendChild(mk);
  svg.appendChild(defs);

  (marks || []).forEach((m, i) => {
    const g = el('g', { 'data-i': i, class: 'mark' + (opts.selected === i ? ' sel' : '') });
    const X = m.x * W, Y = m.y * H;
    const halo = (node) => { // white outline under red, so it shows on any background
      const h = node.cloneNode(); h.setAttribute('stroke', '#fff'); h.setAttribute('stroke-width', sw * 2.2);
      h.removeAttribute('marker-end'); h.setAttribute('class', 'halo'); g.appendChild(h); g.appendChild(node);
    };
    if (m.t === 'circle') {
      const r = (m.r || 0.08) * W;
      halo(el('circle', { cx: X, cy: Y, r, fill: 'none', stroke: MARK_COLOR, 'stroke-width': sw }));
      if (!opts.still) g.appendChild(el('circle', { cx: X, cy: Y, r, fill: 'none', stroke: MARK_COLOR, 'stroke-width': sw / 2, class: 'pulse' }));
    } else if (m.t === 'rect') {
      const x1 = Math.min(m.x, m.x2) * W, y1 = Math.min(m.y, m.y2) * H;
      const w = Math.abs(m.x2 - m.x) * W, h = Math.abs(m.y2 - m.y) * H;
      halo(el('rect', { x: x1, y: y1, width: w, height: h, rx: sw * 2, fill: 'rgba(229,57,53,0.08)', stroke: MARK_COLOR, 'stroke-width': sw }));
    } else if (m.t === 'arrow') {
      halo(el('line', { x1: X, y1: Y, x2: m.x2 * W, y2: m.y2 * H, stroke: MARK_COLOR, 'stroke-width': sw * 1.3, 'stroke-linecap': 'round', 'marker-end': `url(#ah${opts.uid || ''})` }));
    } else if (m.t === 'tap') {
      const r = W * 0.05;
      g.appendChild(el('circle', { cx: X, cy: Y, r, fill: 'rgba(229,57,53,0.35)', stroke: '#fff', 'stroke-width': sw * 0.8 }));
      if (!opts.still) g.appendChild(el('circle', { cx: X, cy: Y, r, fill: 'none', stroke: MARK_COLOR, 'stroke-width': sw, class: 'pulse' }));
      const f = el('text', { x: X + r * 0.25, y: Y + r * 2.1, 'font-size': r * 1.9, 'text-anchor': 'middle' });
      f.textContent = '👆';
      g.appendChild(f);
    } else if (m.t === 'label') {
      const fs = W * 0.042, txt = m.text || 'כאן';
      const t = el('text', { x: X, y: Y, 'font-size': fs, 'font-weight': 700, fill: '#fff', 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-family': 'Rubik, Arial, sans-serif', direction: 'rtl' });
      t.textContent = txt;
      const approx = Math.max(fs * 2, txt.length * fs * 0.58) + fs;
      g.appendChild(el('rect', { x: X - approx / 2, y: Y - fs * 0.85, width: approx, height: fs * 1.7, rx: fs * 0.4, fill: MARK_COLOR, stroke: '#fff', 'stroke-width': sw * 0.6 }));
      g.appendChild(t);
    }
    svg.appendChild(g);
  });
}

function el(tag, attrs) {
  const n = document.createElementNS(SVGNS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  return n;
}

const MARK_CSS = `
.mark .pulse{transform-box:fill-box;transform-origin:center;animation:pulse 1.6s ease-out infinite}
@keyframes pulse{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(1.8)}}
`;
