document.head.insertAdjacentHTML('beforeend', '<style>' + MARK_CSS + '</style>');
const app = document.getElementById('app');
const ls = { get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
let KEY = ls.get('editKey');
let G = null;          // guide being edited
let dirty = false;
let tool = {};         // per step: current tool
let sel = null;        // {s, m} selected marking
const SITE = location.href.replace(/edit\.html.*$/, '');

function toast(t, ms = 2200) { const e = document.getElementById('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', ms); }
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

// ================= login =================
async function start() {
  if (KEY) { try { if (await sbRpc('help_key_ok', { p_key: KEY })) return showList(); } catch (e) {} }
  app.innerHTML = `<h1><img src="icon.png">עורך המדריכים</h1>
    <div class="card"><label class="f">קוד עריכה</label>
    <input type="password" id="k" placeholder="xxxx-xxxx-xxxx" dir="ltr">
    <div class="row" style="margin-top:12px"><button class="btn p" id="go">כניסה</button></div>
    <p class="muted">הקוד נשמר במכשיר הזה, כך שלא צריך להקליד אותו שוב.</p></div>`;
  const go = async () => {
    const k = document.getElementById('k').value.trim();
    try { if (await sbRpc('help_key_ok', { p_key: k })) { KEY = k; ls.set('editKey', k); showList(); } else toast('קוד שגוי'); }
    catch (e) { toast(e.message); }
  };
  document.getElementById('go').onclick = go;
  document.getElementById('k').onkeydown = e => e.key === 'Enter' && go();
}

// ================= list =================
async function showList() {
  G = null; dirty = false;
  app.innerHTML = '<div class="muted">טוען…</div>';
  let list = [];
  try { list = await sbRpc('help_list_all', { p_key: KEY }); } catch (e) { toast(e.message); }
  app.innerHTML = `<h1><img src="icon.png">עורך המדריכים</h1>
    <div class="row" style="margin-bottom:14px">
      <button class="btn p" data-csp-onclick="0">＋ מדריך חדש</button>
      <a class="btn" href="index.html" target="_blank">👀 האתר להורים</a>
      <button class="btn" data-csp-onclick="1">⚙️ הגדרות AI</button>
    </div>
    <div class="card">${list.length ? list.map(g => `<div class="gl">
        <div class="ic">${(DEVICES[g.device] || DEVICES.other).icon}</div>
        <div class="tt"><b>${esc(g.title || '(ללא שם)')}${g.published ? '' : '<span class="badge off">מוסתר</span>'}</b>
          <span class="muted">${esc(g.category || '')}${g.category ? ' · ' : ''}${g.step_count} צעדים</span></div>
        <button class="btn s" data-p0="${g.id}" data-csp-onclick="2">✏️ עריכה</button>
        <button class="btn s" data-gid="${g.id}" data-gtitle="${esc(g.title)}" data-csp-onclick="3">📤 שליחה</button>
      </div>`).join('') : '<div class="muted">עדיין אין מדריכים. אפשר להתחיל ב"מדריך חדש".</div>'}</div>`;
}

function share(id, title) {
  const url = SITE + 'index.html#g=' + id;
  const text = 'מדריך: ' + title + '\n' + url;
  if (navigator.share) navigator.share({ title, text: 'מדריך: ' + title, url }).catch(() => {});
  else window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
}

function showSettings() {
  app.innerHTML = `<h1><img src="icon.png">הגדרות AI</h1>
   <div class="card">
    <p class="muted">אפשר לבנות מדריכים גם בלי AI. עם מפתח Gemini (חינמי, מ-<a href="https://aistudio.google.com/apikey" target="_blank">aistudio.google.com/apikey</a>) אפשר לקבל טיוטה של מדריך שלם וניסוח אוטומטי לכל צעד לפי צילום המסך.</p>
    <label class="f">מפתח Gemini API</label><input type="password" id="gk" dir="ltr" value="${esc(ls.get('geminiKey'))}">
    <label class="f">מודל</label><input type="text" id="gm" dir="ltr" value="${esc(ls.get('geminiModel') || 'gemini-flash-latest')}">
    <div class="row" style="margin-top:12px"><button class="btn p" id="sv">שמירה</button><button class="btn" data-csp-onclick="4">חזרה</button>
    <button class="btn" data-csp-onclick="5">יציאה</button></div>
   </div>`;
  document.getElementById('sv').onclick = () => { ls.set('geminiKey', document.getElementById('gk').value.trim()); ls.set('geminiModel', document.getElementById('gm').value.trim()); toast('נשמר'); showList(); };
}

// ================= editor =================
function newGuide() {
  G = { id: '', title: '', device: 'phone', category: '', summary: '', published: true, sort: 0, steps: [] };
  dirty = false; renderEditor();
}
async function editGuide(id) {
  app.innerHTML = '<div class="muted">טוען…</div>';
  try { G = await sbRpc('help_get', { p_key: KEY, p_id: id }); G.steps = G.steps || []; dirty = false; renderEditor(); }
  catch (e) { toast(e.message); showList(); }
}

function renderEditor() {
  sel = null;
  app.innerHTML = `
  <div class="row" style="margin-bottom:10px"><button class="btn" data-csp-onclick="6">→ לרשימה</button><div style="flex:1"></div>
    ${G.id ? `<button class="btn s" data-p2="${G.id}" data-csp-onclick="7">📤 שליחה</button><button class="btn s" data-csp-onclick="8">🗑 מחיקה</button>` : ''}</div>
  <div class="card">
    <label class="f">כותרת המדריך (מה רוצים לעשות?)</label>
    <input type="text" id="g_title" value="${esc(G.title)}" placeholder="למשל: איך שולחים תמונה בוואטסאפ">
    <div class="cols">
      <div><label class="f">מכשיר</label><select id="g_device">${Object.entries(DEVICES).map(([k, d]) => `<option value="${k}" ${G.device === k ? 'selected' : ''}>${d.icon} ${d.full}</option>`).join('')}</select></div>
      <div><label class="f">נושא (לקיבוץ ברשימה)</label><input type="text" id="g_category" value="${esc(G.category)}" placeholder="וואטסאפ / תמונות / הגדרות…" list="cats"></div>
    </div>
    <label class="f">תיאור קצר (לא חובה)</label><input type="text" id="g_summary" value="${esc(G.summary)}">
    <div class="row" style="margin-top:10px"><label><input type="checkbox" id="g_published" ${G.published ? 'checked' : ''}> מוצג להורים</label>
      <span class="muted">· מיקום ברשימה:</span><input type="text" id="g_sort" value="${G.sort || 0}" style="width:70px" dir="ltr"></div>
  </div>
  <div class="card ai">
    <b>✨ טיוטה עם AI</b> <span class="muted">— כותבים במילים פשוטות מה צריך ללמד, ומקבלים מדריך שלם (בלי צילומים). אחר כך מוסיפים צילומי מסך לכל צעד.</span>
    <textarea id="ai_q" rows="2" style="margin-top:8px" placeholder="למשל: אמא לא מצליחה להגדיל את הכתב בטלפון"></textarea>
    <div class="row" style="margin-top:8px"><button class="btn b" id="ai_go">✨ צור טיוטה</button><span class="muted" id="ai_st"></span></div>
  </div>
  <div id="steps"></div>
  <div class="row"><button class="btn p" data-csp-onclick="9">＋ צעד חדש</button>
    <button class="btn" data-csp-onclick="10">🖼️ כמה צילומים בבת אחת (צעד לכל צילום)</button></div>
  <div class="bottom"><div class="in">
    <button class="btn g" id="save">💾 שמירה</button>
    <button class="btn" id="preview">👀 תצוגה כמו אצל ההורים</button>
    <span class="muted" id="savest"></span></div></div>`;
  ['title', 'device', 'category', 'summary', 'sort'].forEach(f => {
    const e = document.getElementById('g_' + f);
    e.oninput = e.onchange = () => { G[f] = f === 'sort' ? (parseInt(e.value) || 0) : e.value; dirty = true; };
  });
  document.getElementById('g_published').onchange = e => { G.published = e.target.checked; dirty = true; };
  document.getElementById('ai_go').onclick = aiDraft;
  document.getElementById('save').onclick = save;
  document.getElementById('preview').onclick = async () => { if (await save()) window.open('index.html#g=' + G.id, '_blank'); };
  renderSteps();
}

function leave() { if (!dirty || confirm('יש שינויים שלא נשמרו. לצאת בלי לשמור?')) showList(); }

async function save() {
  if (!G.title.trim()) { toast('צריך כותרת למדריך'); return false; }
  const st = document.getElementById('savest'); st.innerHTML = '<span class="spin"></span> שומר…';
  try {
    G.id = await sbRpc('help_save', { p_key: KEY, p_guide: G });
    dirty = false; st.textContent = '✓ נשמר ' + new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    return true;
  } catch (e) { st.textContent = '✗ ' + e.message; return false; }
}

async function delGuide() {
  if (!confirm('למחוק את המדריך "' + G.title + '"? אי אפשר לשחזר.')) return;
  try { await sbRpc('help_delete', { p_key: KEY, p_id: G.id }); dirty = false; toast('נמחק'); showList(); } catch (e) { toast(e.message); }
}

// ---------- steps ----------
function addStep(st) { G.steps.push(st || { img: '', text: '', tip: '', marks: [] }); dirty = true; renderSteps(); }

function moveStep(i, d) { const j = i + d; if (j < 0 || j >= G.steps.length) return; [G.steps[i], G.steps[j]] = [G.steps[j], G.steps[i]]; dirty = true; renderSteps(); }
function dupStep(i) { G.steps.splice(i + 1, 0, JSON.parse(JSON.stringify(G.steps[i]))); dirty = true; renderSteps(); }
function delStep(i) { if (confirm('למחוק את צעד ' + (i + 1) + '?')) { G.steps.splice(i, 1); dirty = true; renderSteps(); } }

const TOOLS = [['move', '✋ הזזה'], ['tap', '👆 לחיצה'], ['circle', '⭕ עיגול'], ['rect', '▭ מסגרת'], ['arrow', '➜ חץ'], ['label', '🏷️ תווית']];

function renderSteps() {
  sel = null;
  const box = document.getElementById('steps');
  box.innerHTML = G.steps.map((st, i) => `
   <div class="step" id="st${i}">
    <div class="shead"><span class="num">${i + 1}</span><b class="sp">צעד ${i + 1}</b>
      <button class="btn s" data-p3="${i}" data-csp-onclick="11" title="למעלה">▲</button><button class="btn s" data-p4="${i}" data-csp-onclick="12" title="למטה">▼</button>
      <button class="btn s" data-p5="${i}" data-csp-onclick="13" title="שכפול">⧉</button><button class="btn s" data-p6="${i}" data-csp-onclick="14" title="מחיקה">🗑</button></div>
    <div class="cols">
     <div>
      ${st.img ? `
        <div class="tools">${TOOLS.map(([k, n]) => `<button class="tool ${(tool[i] || 'tap') === k ? 'on' : ''}" data-p7="${i}" data-p8="${k}" data-csp-onclick="15">${n}</button>`).join('')}</div>
        <div class="stage" id="stage${i}"><img id="img${i}" src="${st.img}"><svg id="svg${i}"></svg></div>
        <div class="row" style="margin-top:6px" id="mctl${i}"></div>
        <div class="row" style="margin-top:6px"><button class="btn s" data-p9="${i}" data-csp-onclick="16">🔄 החלפת צילום</button>
          <button class="btn s" data-p10="${i}" data-p11="${i}" data-csp-onclick="17">ניקוי סימונים</button>
          <button class="btn s" data-p12="${i}" data-p13="${i}" data-csp-onclick="18">הסרת צילום</button></div>`
      : `<div class="drop" id="drop${i}" tabindex="0">🖼️ <b>צילום מסך</b><br>לגרור לכאן, להדביק (Ctrl+V)<br><button class="btn s" style="margin-top:8px" data-p14="${i}" data-csp-onclick="19">בחירת קובץ</button></div>`}
     </div>
     <div>
      <label class="f">מה עושים? (משפט פשוט, פעולה אחת)</label>
      <textarea rows="4" style="font-size:1.1em" data-p15="${i}" data-csp-oninput="20" placeholder="למשל: לוחצים על גלגל השיניים האפור – ״הגדרות״.">${esc(st.text)}</textarea>
      <label class="f">טיפ / הרגעה (לא חובה)</label>
      <textarea rows="2" data-p16="${i}" data-csp-oninput="21" placeholder="למשל: אם לא רואים אותו, גוללים קצת למטה.">${esc(st.tip)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn b s" data-p17="${i}" data-csp-onclick="22">✨ ניסוח עם AI</button></div>
     </div>
    </div>
   </div>`).join('') || '<div class="card muted">אין עדיין צעדים. מוסיפים צעד או יוצרים טיוטה עם AI.</div>';
  G.steps.forEach((st, i) => st.img ? setupStage(i) : setupDrop(i));
}

// ---------- images ----------
function pickImg(i) {
  const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*';
  f.onchange = async () => { if (f.files[0]) { G.steps[i].img = await shrink(f.files[0]); dirty = true; renderSteps(); } };
  f.click();
}
document.getElementById('multi').onchange = async e => {
  for (const file of e.target.files) addStepSilent({ img: await shrink(file), text: '', tip: '', marks: [] });
  e.target.value = ''; dirty = true; renderSteps();
};
function addStepSilent(st) { G.steps.push(st); }

function setupDrop(i) {
  const d = document.getElementById('drop' + i);
  d.ondragover = e => { e.preventDefault(); d.classList.add('over'); };
  d.ondragleave = () => d.classList.remove('over');
  d.ondrop = async e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) { G.steps[i].img = await shrink(f); dirty = true; renderSteps(); } };
  d.onpaste = async e => { const it = [...e.clipboardData.items].find(x => x.type.startsWith('image/')); if (it) { G.steps[i].img = await shrink(it.getAsFile()); dirty = true; renderSteps(); } };
}
// paste anywhere → into the first step without an image (or a new step)
document.addEventListener('paste', async e => {
  if (!G || e.target.closest('.drop') || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
  const it = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/'));
  if (!it) return;
  const img = await shrink(it.getAsFile());
  const s = G.steps.find(s => !s.img);
  if (s) s.img = img; else G.steps.push({ img, text: '', tip: '', marks: [] });
  dirty = true; renderSteps(); toast('הצילום נוסף');
});

function shrink(file) { // resize + compress so guides load fast on the parents' phone
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const sc = Math.min(1, 1000 / im.width, 1600 / im.height);
      const c = document.createElement('canvas'); c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(im.src);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = rej;
    im.src = URL.createObjectURL(file);
  });
}

// ---------- markings editor ----------
function setTool(i, t) { tool[i] = t; document.querySelectorAll(`#st${i} .tool`).forEach((b, k) => b.classList.toggle('on', TOOLS[k][0] === t)); }

function redraw(i) {
  const img = document.getElementById('img' + i);
  if (!img || !img.naturalWidth) return;
  drawMarks(document.getElementById('svg' + i), G.steps[i].marks, img.naturalWidth, img.naturalHeight,
    { uid: 'e' + i, still: true, selected: sel && sel.s === i ? sel.m : -1 });
  const ctl = document.getElementById('mctl' + i);
  const m = sel && sel.s === i ? G.steps[i].marks[sel.m] : null;
  ctl.innerHTML = m ? `<span class="muted">סימון נבחר:</span>
    ${m.t === 'circle' ? `<span class="rng">גודל <input type="range" min="2" max="30" value="${Math.round((m.r || .08) * 100)}" data-p18="${i}" data-p19="${sel.m}" data-p20="${i}" data-csp-oninput="23"></span>` : ''}
    ${m.t === 'label' ? `<button class="btn s" data-p21="${i}" data-csp-onclick="24">✏️ טקסט</button>` : ''}
    <button class="btn s" data-p22="${i}" data-p23="${sel.m}" data-p24="${i}" data-csp-onclick="25">🗑 מחיקת הסימון</button>`
    : `<span class="muted">${G.steps[i].marks.length ? 'לחיצה על סימון בוחרת אותו · ' : ''}בוחרים כלי ולוחצים על הצילום</span>`;
}
function editLabel(i) { const m = G.steps[i].marks[sel.m]; const t = prompt('טקסט התווית', m.text || ''); if (t !== null) { m.text = t; dirty = true; redraw(i); } }

function setupStage(i) {
  const img = document.getElementById('img' + i), svg = document.getElementById('svg' + i);
  img.complete ? redraw(i) : img.addEventListener('load', () => redraw(i));
  const pt = e => { const r = svg.getBoundingClientRect(); return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }; };
  let drag = null;
  svg.addEventListener('pointerdown', e => {
    e.preventDefault(); svg.setPointerCapture(e.pointerId);
    const p = pt(e), marks = G.steps[i].marks, t = tool[i] || 'tap';
    const hit = e.target.closest('.mark');
    if (hit && (t === 'move' || t === 'tap')) {        // select / move existing
      sel = { s: i, m: +hit.dataset.i }; const m = marks[sel.m];
      drag = { mode: 'move', p0: p, o: { ...m } }; redraw(i); return;
    }
    if (t === 'move') { sel = null; redraw(i); return; }
    let m;
    if (t === 'tap') m = { t, x: p.x, y: p.y };
    else if (t === 'circle') m = { t, x: p.x, y: p.y, r: 0.08 };
    else if (t === 'label') { const tx = prompt('מה לכתוב בתווית?', 'כאן'); if (!tx) return; m = { t, x: p.x, y: p.y, text: tx }; }
    else m = { t, x: p.x, y: p.y, x2: p.x, y2: p.y };
    marks.push(m); sel = { s: i, m: marks.length - 1 }; dirty = true;
    drag = (t === 'rect' || t === 'arrow') ? { mode: 'size' } : null;
    redraw(i);
  });
  svg.addEventListener('pointermove', e => {
    if (!drag || !sel) return;
    const p = pt(e), m = G.steps[i].marks[sel.m];
    if (drag.mode === 'size') { m.x2 = p.x; m.y2 = p.y; }
    else {
      const dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
      m.x = drag.o.x + dx; m.y = drag.o.y + dy;
      if (drag.o.x2 !== undefined) { m.x2 = drag.o.x2 + dx; m.y2 = drag.o.y2 + dy; }
    }
    dirty = true; redraw(i);
  });
  svg.addEventListener('pointerup', () => {
    if (drag && drag.mode === 'size') { // a click without dragging → give it a sensible size
      const m = G.steps[i].marks[sel.m];
      if (Math.abs(m.x2 - m.x) < 0.02 && Math.abs(m.y2 - m.y) < 0.02) {
        if (m.t === 'rect') { m.x -= 0.15; m.x2 += 0.15; m.y -= 0.03; m.y2 += 0.03; }
        else { m.x2 = m.x; m.y2 = m.y; m.x += 0.18; m.y -= 0.1; }
        redraw(i);
      }
    }
    drag = null;
  });
}

// ================= AI (Gemini) =================
async function gemini(parts, json) {
  const key = ls.get('geminiKey');
  if (!key) { if (confirm('צריך קודם להגדיר מפתח Gemini. לעבור להגדרות?')) { if (!dirty || confirm('שינויים שלא נשמרו יאבדו. להמשיך?')) showSettings(); } throw new Error('אין מפתח'); }
  const model = ls.get('geminiModel') || 'gemini-flash-latest';
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: json ? { responseMimeType: 'application/json', temperature: 0.4 } : { temperature: 0.4 } }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || ('שגיאת AI ' + r.status));
  return (d.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
}

const STYLE = `כללי כתיבה: עברית פשוטה וחמה, לאנשים מבוגרים שלא מבינים בטכנולוגיה. בלי מילים טכניות ובלי אנגלית (אם חייבים שם של כפתור – לכתוב אותו בדיוק כפי שמופיע במסך, במירכאות). כל צעד = פעולה אחת בלבד, במשפט אחד או שניים קצרים. לתאר איך הדבר נראה (צבע, צורה, מיקום: למעלה/למטה/בצד ימין/שמאל). פנייה בלשון "לוחצים", "גוללים" (לא בלשון ציווי ליחיד).`;

async function aiDraft() {
  const q = document.getElementById('ai_q').value.trim(), st = document.getElementById('ai_st');
  if (!q) { toast('צריך לכתוב מה רוצים ללמד'); return; }
  if (G.steps.length && !confirm('הטיוטה תוסיף צעדים חדשים אחרי הקיימים. להמשיך?')) return;
  st.innerHTML = '<span class="spin"></span> כותב טיוטה…';
  try {
    const dev = DEVICES[G.device].full;
    const txt = await gemini([{ text: `כתוב מדריך צעד-אחר-צעד עבור: "${q}". המכשיר: ${dev}${G.device === 'phone' ? ' (ממשק One UI עדכני בעברית)' : G.device === 'pc' ? ' (בעברית)' : ''}.
${STYLE}
החזר JSON בלבד במבנה: {"title": "כותרת קצרה שמתחילה ב'איך'", "category": "נושא במילה או שתיים", "summary": "משפט קצר", "steps": [{"text": "...", "tip": "טיפ קצר או מחרוזת ריקה"}]}. בין 3 ל-10 צעדים.` }], true);
    const d = JSON.parse(txt.replace(/^```json|```$/g, ''));
    if (!G.title) G.title = d.title || ''; if (!G.category) G.category = d.category || ''; if (!G.summary) G.summary = d.summary || '';
    (d.steps || []).forEach(s => G.steps.push({ img: '', text: s.text || '', tip: s.tip || '', marks: [] }));
    dirty = true; renderEditor(); toast('הטיוטה מוכנה – עכשיו מוסיפים צילומי מסך');
  } catch (e) { st.textContent = '✗ ' + e.message; }
}

async function aiStep(i, btn) {
  const s = G.steps[i]; const old = btn.innerHTML; btn.innerHTML = '<span class="spin"></span> מנסח…'; btn.disabled = true;
  try {
    const marksTxt = (s.marks || []).map(m => {
      const pos = `${Math.round(m.x * 100)}% מהשמאל ו-${Math.round(m.y * 100)}% מלמעלה`;
      return { tap: 'סימון לחיצה ב-', circle: 'עיגול סביב אזור ב-', rect: 'מסגרת סביב אזור שמתחיל ב-', arrow: 'חץ שמצביע אל ' + Math.round(m.x2 * 100) + '% מהשמאל ו-' + Math.round(m.y2 * 100) + '% מלמעלה, מתחיל ב-', label: `תווית "${m.text}" ב-` }[m.t] + pos;
    }).join('; ');
    const parts = [{ text: `זה צעד ${i + 1} מתוך ${G.steps.length} במדריך "${G.title}" עבור ${DEVICES[G.device].full}.
${s.img ? 'מצורף צילום המסך של הצעד. ' : ''}${marksTxt ? 'הסימונים שעל הצילום: ' + marksTxt + '. ' : ''}${s.text ? 'הנוסח הנוכחי: "' + s.text + '". ' : ''}
${STYLE}
החזר JSON בלבד: {"text": "ההוראה לצעד הזה", "tip": "טיפ קצר ומרגיע אם יש צורך, אחרת מחרוזת ריקה"}` }];
    if (s.img) {
      let data = s.img;
      if (!data.startsWith('data:')) { const b = await (await fetch(data)).blob(); data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); }
      parts.push({ inline_data: { mime_type: data.slice(5, data.indexOf(';')), data: data.split(',')[1] } });
    }
    const d = JSON.parse((await gemini(parts, true)).replace(/^```json|```$/g, ''));
    s.text = d.text || s.text; if (d.tip) s.tip = d.tip;
    dirty = true; renderSteps(); document.getElementById('st' + i).scrollIntoView({ block: 'center' });
  } catch (e) { toast('✗ ' + e.message, 4000); btn.innerHTML = old; btn.disabled = false; }
}

start();
