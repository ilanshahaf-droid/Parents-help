document.head.insertAdjacentHTML('beforeend', '<style>' + MARK_CSS + '</style>');
const app = document.getElementById('app');
const nav = document.getElementById('nav');
let guides = [], filter = 'all', query = '', cur = null, stepIdx = 0, speaking = false;

// ---- font size (remembered on this device) ----
let fs = 21;
try { fs = +localStorage.getItem('fs') || 21; } catch (e) {}
function setFs(v) { fs = Math.max(17, Math.min(32, v)); document.documentElement.style.setProperty('--fs', fs + 'px'); try { localStorage.setItem('fs', fs); } catch (e) {} }
setFs(fs);
const sizeBtns = () => `<div class="sizes"><button data-csp-onclick="0" aria-label="כתב קטן יותר">א-</button><button data-csp-onclick="1" aria-label="כתב גדול יותר">א+</button></div>`;

// ---- routing: #g=<id>&s=<step> ----
function route() {
  stopSpeak();
  const h = new URLSearchParams(location.hash.slice(1));
  const id = h.get('g');
  if (id) openGuide(id, Math.max(0, (+h.get('s') || 1) - 1));
  else showList();
}
window.addEventListener('hashchange', route);

// ---- list ----
async function showList() {
  cur = null; nav.style.display = 'none';
  if (!guides.length) {
    try { guides = await listPublished(); } catch (e) { app.innerHTML = `<div class="empty">${esc(e.message)}<br><br>כדאי לבדוק שיש אינטרנט ולנסות שוב.</div>`; return; }
  }
  renderList();
}

function renderList() {
  const q = query.trim();
  const items = guides.filter(g => (filter === 'all' || g.device === filter) &&
    (!q || (g.title + ' ' + g.summary + ' ' + g.category).includes(q)));
  const byCat = {};
  items.forEach(g => { (byCat[g.category || ''] = byCat[g.category || ''] || []).push(g); });
  const cats = Object.keys(byCat).sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'he'));
  const card = g => `<button class="gcard" data-p0="${g.id}" data-csp-onclick="2">
      <div class="gicon">${(DEVICES[g.device] || DEVICES.other).icon}</div>
      <div><div class="gtitle">${esc(g.title)}</div>
      <div class="gsub">${esc(g.summary || (DEVICES[g.device] || DEVICES.other).full)} · ${g.step_count} צעדים</div></div></button>`;
  app.innerHTML = `
    <header><img src="icon.png" alt=""><h1>מדריכים מאילן</h1>${sizeBtns()}</header>
    <input class="search" id="q" placeholder="🔍 מה רוצים לעשות?" value="${esc(query)}">
    <div class="chips">
      ${[['all', 'הכל'], ['phone', '📱 טלפון'], ['pc', '💻 מחשב']].map(([k, n]) => `<button class="chip ${filter === k ? 'on' : ''}" data-p1="${k}" data-csp-onclick="3">${n}</button>`).join('')}
    </div>
    <div class="list">${items.length ? cats.map(c => (cats.length > 1 || c ? `<div class="cat">${esc(c || 'שונות')}</div>` : '') + byCat[c].map(card).join('')).join('')
      : `<div class="empty">${guides.length ? 'לא נמצא מדריך כזה.<br>אפשר לבקש מאילן 🙂' : 'עדיין אין מדריכים.'}</div>`}</div>`;
  const qi = document.getElementById('q');
  qi.oninput = () => { query = qi.value; const pos = qi.selectionStart; renderList(); const n = document.getElementById('q'); n.focus(); n.setSelectionRange(pos, pos); };
}

// ---- guide ----
async function openGuide(id, s) {
  if (!cur || cur.id !== id) {
    app.innerHTML = '<div class="loading">טוען את המדריך…</div>';
    try { cur = await getPublished(id); } catch (e) { cur = null; }
    if (!cur) { app.innerHTML = `<div class="empty">המדריך לא נמצא.<br><br><button class="back" data-csp-onclick="4">לכל המדריכים</button></div>`; return; }
  }
  stepIdx = Math.min(s, cur.steps.length); // == length → finish screen
  renderStep();
}

function renderStep() {
  const steps = cur.steps, n = steps.length;
  const pct = n ? Math.round(Math.min(stepIdx + 1, n) / n * 100) : 100;
  let body;
  if (stepIdx >= n) {
    body = `<div class="step done"><div class="big">🎉</div><h2>כל הכבוד, סיימת!</h2>
      <p>אם משהו עדיין לא עובד, אפשר ללחוץ על 🆘 באפליקציה "עזרה מאילן".</p>
      <button class="back" data-csp-onclick="5">↺ לעבור שוב מההתחלה</button></div>`;
  } else {
    const st = steps[stepIdx];
    body = `<div class="step">
      <div class="stext"><span class="num">${stepIdx + 1}</span><div class="t">${esc(st.text)}</div></div>
      ${st.img ? `<div class="shot" data-csp-onclick="6"><img id="simg" src="${st.img}" alt="צילום מסך לצעד ${stepIdx + 1}"><svg id="ssvg"></svg><span class="zoomhint">🔍 להגדלה</span></div>` : ''}
      ${st.tip ? `<div class="tip"><b>💡 טיפ:</b> ${esc(st.tip)}</div>` : ''}
      <button class="speak ${speaking ? 'on' : ''}" id="spk" data-csp-onclick="7">🔊 ${speaking ? 'עצירת הקראה' : 'להקריא לי'}</button>
    </div>`;
  }
  app.innerHTML = `
    <div class="top"><button class="back" data-csp-onclick="4">→ כל המדריכים</button><div style="flex:1"></div>${sizeBtns()}</div>
    <div class="gt">${(DEVICES[cur.device] || DEVICES.other).icon} ${esc(cur.title)}</div>
    <div class="progress"><span>${stepIdx < n ? `צעד ${stepIdx + 1} מתוך ${n}` : 'סיום'}</span><div class="bar"><i style="width:${pct}%"></i></div></div>
    ${body}`;
  const img = document.getElementById('simg');
  if (img) {
    const draw = () => { drawMarks(document.getElementById('ssvg'), steps[stepIdx].marks, img.naturalWidth, img.naturalHeight, { uid: 's' }); if (img.naturalHeight < img.naturalWidth * 0.45) { const h = document.querySelector('.zoomhint'); if (h) h.style.display = 'none'; } };
    img.complete ? draw() : img.addEventListener('load', draw);
  }
  nav.style.display = '';
  const prev = document.getElementById('prev'), next = document.getElementById('next');
  prev.disabled = stepIdx === 0;
  next.textContent = stepIdx >= n ? 'סיום ✓' : (stepIdx === n - 1 ? 'סיימתי ✓' : 'הבא ←');
  next.onclick = () => stepIdx >= n ? (location.hash = '') : go(stepIdx + 1);
  prev.onclick = () => go(stepIdx - 1);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (speaking && stepIdx < n) speak(steps[stepIdx]);
}

function go(i) {
  stopSpeak(true);
  history.replaceState(null, '', '#g=' + cur.id + '&s=' + (i + 1));
  stepIdx = Math.max(0, Math.min(i, cur.steps.length));
  renderStep();
}

// swipe between steps
let sx = null;
document.addEventListener('touchstart', e => { sx = cur ? e.touches[0].clientX : null; }, { passive: true });
document.addEventListener('touchend', e => {
  if (sx === null || document.getElementById('zoom').classList.contains('on')) return;
  const dx = e.changedTouches[0].clientX - sx; sx = null;
  if (Math.abs(dx) > 80) dx > 0 ? (stepIdx < cur.steps.length && go(stepIdx + 1)) : (stepIdx > 0 && go(stepIdx - 1));
});

// ---- zoom ----
function zoom() {
  const st = cur.steps[stepIdx], z = document.getElementById('zoom'), zi = document.getElementById('zimg');
  zi.src = st.img; z.classList.add('on');
  const draw = () => drawMarks(document.getElementById('zsvg'), st.marks, zi.naturalWidth, zi.naturalHeight, { uid: 'z' });
  zi.complete ? draw() : (zi.onload = draw);
}
document.getElementById('zx').onclick = document.getElementById('zoom').onclick = () => document.getElementById('zoom').classList.remove('on');

// ---- read aloud ----
function speak(st) {
  if (!('speechSynthesis' in window)) { alert('ההקראה לא נתמכת בדפדפן הזה'); speaking = false; return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance((st.text || '') + (st.tip ? '. טיפ: ' + st.tip : ''));
  u.lang = 'he-IL'; u.rate = 0.85;
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.startsWith('he'));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
function toggleSpeak() { speaking = !speaking; if (speaking) speak(cur.steps[stepIdx]); else stopSpeak(); const b = document.getElementById('spk'); if (b) { b.classList.toggle('on', speaking); b.textContent = '🔊 ' + (speaking ? 'עצירת הקראה' : 'להקריא לי'); } }
function stopSpeak(keepMode) { if ('speechSynthesis' in window) speechSynthesis.cancel(); if (!keepMode) speaking = false; }

route();
