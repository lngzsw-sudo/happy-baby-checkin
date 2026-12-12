/* Happy Baby — ตารางกะรายเดือน: ผู้จัดการจัดกะรายวันล่วงหน้า (ทับกะประจำสัปดาห์) พนักงานเปิดดูได้ */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const DEMO = !CFG.LIFF_ID || !CFG.GAS_URL || /[?&]demo=1(&|$)/.test(location.search);
  const TZ = 'Asia/Bangkok';
  const DOW = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  const DOW_LONG = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

  const $ = (s, el) => (el || document).querySelector(s);
  const page = $('#page');
  const modalRoot = $('#modal-root');
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const S = { idToken: '', me: null, data: null, month: '', brush: null, custom: null, pending: {}, notify: true, busy: false };

  /* ---------- วันที่ ---------- */
  const ds = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
  const noon = (s) => new Date(s + 'T12:00:00+07:00');
  const dowOf = (s) => noon(s).getUTCDay(); // 0=อาทิตย์
  const monthName = (m) => noon(m + '-01').toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: TZ });
  const shiftMonth = (m, n) => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5)) - 1 + n; return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7); };
  const thDay = (s) => noon(s).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

  /* ---------- API / ยืนยันตัวตน ---------- */
  function relogin() {
    if (DEMO || !window.liff) return false;
    let last = 0;
    try { last = Number(sessionStorage.getItem('relogin')) || 0; } catch (e) { /* ignore */ }
    if (Date.now() - last < 60000) return false;
    try { sessionStorage.setItem('relogin', String(Date.now())); } catch (e) { /* ignore */ }
    try { window.liff.logout(); } catch (e) { /* ignore */ }
    location.reload();
    return true;
  }
  async function api(action, data) {
    if (DEMO) return window.mockApi(action, data || {});
    let j;
    try {
      const res = await fetch(CFG.GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action: action, idToken: S.idToken }, data || {})),
      });
      j = await res.json();
    } catch (e) {
      throw new Error('เชื่อมต่อระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่');
    }
    if (!j.ok) {
      if (j.code === 'TOKEN_INVALID' && relogin()) return new Promise(() => {});
      if (j.code === 'BAD_ACTION') throw new Error('ระบบหลังบ้านยังเป็นรุ่นเก่า กรุณา deploy Apps Script เวอร์ชันใหม่');
      throw new Error(j.error || 'เกิดข้อผิดพลาด');
    }
    return j.data;
  }
  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('โหลด LINE SDK ไม่สำเร็จ'));
      document.head.appendChild(s);
    });
  }

  /* ---------- UI พื้นฐาน ---------- */
  let toastTimer;
  function toast(msg, isErr) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (isErr ? ' err' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, isErr ? 5000 : 2600);
  }
  function openModal(html) {
    modalRoot.innerHTML = '<div class="modal"><div class="sheet detail">' + html + '</div></div>';
    const m = $('.modal', modalRoot);
    m.addEventListener('click', (ev) => { if (ev.target === m || ev.target.closest('[data-close]')) modalRoot.innerHTML = ''; });
    return m;
  }
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') modalRoot.innerHTML = ''; });
  const backUrl = () => './' + (/[?&]demo=1(&|$)/.test(location.search) ? '?demo=1' : '');
  function fullScreen(icon, title, text) {
    page.innerHTML = '<div class="splash"><div class="logo">' + icon + '</div><div class="splash-title">' + esc(title) + '</div><p>' + esc(text) +
      '</p><a class="btn primary" href="' + backUrl() + '">กลับหน้าหลัก</a></div>';
  }
  const dirtyCount = () => Object.keys(S.pending).length;
  window.addEventListener('beforeunload', (ev) => { if (dirtyCount()) { ev.preventDefault(); ev.returnValue = ''; } });

  /* ---------- กะ ---------- */
  const presetIdx = (sh) => (!sh ? -1 : S.data.presets.findIndex((p) => p.start === sh.start && p.end === sh.end));
  const colorOf = (sh) => { if (!sh) return 'coff'; const i = presetIdx(sh); return i >= 0 ? 'c' + (i % 8) : 'cx'; };
  function cellLabel(sh) {
    if (!sh) return 'หยุด';
    const i = presetIdx(sh);
    return i >= 0 ? esc(S.data.presets[i].name) + '<small>' + sh.start + '</small>' : sh.start + '<small>–' + sh.end + '</small>';
  }
  const weeklyOf = (emp, date) => { const d = dowOf(date); return emp.schedule[String(d === 0 ? 7 : d)] || null; };
  /** สถานะช่อง ณ ตอนนี้ (รวมที่ยังไม่บันทึก) */
  function cellNow(emp, date) {
    const c = emp.cells[date];
    const p = S.pending[emp.userId + '|' + date];
    if (!p) return { shift: c.shift, set: c.set, leave: c.leave, dirty: false };
    if (p.reset) return { shift: weeklyOf(emp, date), set: false, leave: c.leave, dirty: true };
    return { shift: p.off ? null : { start: p.start, end: p.end }, set: true, leave: c.leave, dirty: true };
  }
  function brushChange() {
    const b = S.brush;
    if (b === null) return null;
    if (b === 'off') return { off: true };
    if (b === 'reset') return { reset: true };
    if (b === 'custom') return S.custom ? { start: S.custom.start, end: S.custom.end } : null;
    const p = S.data.presets[b];
    return p ? { start: p.start, end: p.end } : null;
  }
  function paint(userId, date) {
    const emp = S.data.employees.find((e) => e.userId === userId);
    const ch = brushChange();
    if (!emp || !ch) { toast('เลือกกะที่จะใส่ก่อน แล้วค่อยแตะช่องวันที่'); return; }
    const key = userId + '|' + date;
    const orig = emp.cells[date];
    // ถ้าผลลัพธ์เหมือนของเดิมที่บันทึกไว้ ไม่ต้องนับเป็นการเปลี่ยน
    const same = ch.reset ? !orig.set
      : orig.set && (ch.off ? !orig.shift : !!orig.shift && orig.shift.start === ch.start && orig.shift.end === ch.end);
    if (same) delete S.pending[key];
    else S.pending[key] = Object.assign({ userId: userId, date: date }, ch);
    renderGrid();
  }

  /* ---------- เริ่มระบบ ---------- */
  async function boot() {
    try {
      if (!DEMO) {
        await loadScript('https://static.line-scdn.net/liff/edge/2/sdk.js');
        await window.liff.init({ liffId: CFG.LIFF_ID });
        if (!window.liff.isLoggedIn()) { window.liff.login({ redirectUri: location.href }); return; }
        S.idToken = window.liff.getIDToken();
        if (!S.idToken) throw new Error('ไม่ได้รับข้อมูลยืนยันตัวตนจาก LINE');
      }
      S.me = await api('me');
      const e = S.me.employee;
      if (!e || e.status !== 'active') return fullScreen('🔒', 'ยังเปิดไม่ได้', 'บัญชีของคุณยังไม่ได้รับอนุมัติ กรุณาติดต่อผู้จัดการร้าน');
      const qm = (location.search.match(/[?&]m=(\d{4}-\d{2})/) || [])[1];
      S.month = qm || ds(new Date()).slice(0, 7);
      await load();
    } catch (err) {
      fullScreen('😢', 'เปิดหน้าไม่สำเร็จ', err.message || String(err));
    }
  }

  async function load() {
    S.busy = true;
    if (S.data) renderFrame();
    try {
      S.data = await api('roster', { month: S.month });
      S.pending = {};
      if (S.brush !== null && typeof S.brush === 'number' && !S.data.presets[S.brush]) S.brush = null;
      renderFrame();
    } catch (err) {
      if (!S.data) throw err;
      toast(err.message, true);
    } finally {
      S.busy = false;
    }
  }

  /* ---------- วาดหน้า ---------- */
  function renderFrame() {
    const d = S.data;
    const edit = d.canEdit;
    page.innerHTML =
      '<header class="h-top"><h1>ตารางกะรายเดือน<small>' + esc(S.me.shop.name) + (DEMO ? ' • โหมดตัวอย่าง' : '') + '</small></h1>' +
      '<a class="h-back" href="' + backUrl() + '">← กลับหน้าหลัก</a></header>' +
      '<section class="card">' +
      '<div class="r-month"><button class="btn sm" data-m="-1" aria-label="เดือนก่อน">‹</button><b>' + esc(monthName(S.month)) + '</b>' +
      '<button class="btn sm" data-m="1" aria-label="เดือนถัดไป">›</button>' +
      (S.month !== ds(new Date()).slice(0, 7) ? '<button class="btn sm" data-m="0">เดือนนี้</button>' : '') + '</div>' +
      (edit ? renderBrushes() : '<p class="hint">ตารางกะของทุกคนในเดือนนี้ (แก้ไขได้เฉพาะผู้จัดการ)</p>') +
      '</section>' +
      '<div class="grid-wrap" id="gw"></div>' +
      '<div class="legend" id="lg"></div>' +
      (edit ? '<div class="savebar" id="sb" hidden></div>' : '<section class="card mylist" id="ml"></section>');

    page.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
      if (S.busy) return;
      if (dirtyCount() && !confirm('ยังไม่ได้บันทึกการเปลี่ยนแปลง ' + dirtyCount() + ' ช่อง ต้องการทิ้งการเปลี่ยนแปลงหรือไม่?')) return;
      const n = Number(b.dataset.m);
      S.month = n === 0 ? ds(new Date()).slice(0, 7) : shiftMonth(S.month, n);
      S.pending = {};
      load();
    }));
    if (edit) bindBrushes();
    renderGrid();
  }

  function renderBrushes() {
    const p = S.data.presets;
    const on = (b) => (S.brush === b ? ' on' : '');
    return '<div class="brushes">' +
      p.map((x, i) => '<button class="brush c' + (i % 8) + on(i) + '" data-b="' + i + '">' + esc(x.name) + '<small>' + x.start + '–' + x.end + '</small></button>').join('') +
      '<button class="brush cx' + on('custom') + '" data-b="custom">กำหนดเอง<small>' + (S.custom ? S.custom.start + '–' + S.custom.end : 'ใส่เวลาเอง') + '</small></button>' +
      '<button class="brush coff' + on('off') + '" data-b="off">หยุด<small>วันหยุด</small></button>' +
      '<button class="brush creset' + on('reset') + '" data-b="reset">ตามกะประจำ<small>ล้างที่ตั้งไว้</small></button>' +
      '<button class="btn sm" id="ep" style="align-self:center">⚙️ แก้กะสำเร็จรูป</button>' +
      '</div><p class="hint">1) เลือกกะด้านบน 2) แตะช่องวันที่ของพนักงานเพื่อใส่กะ (แตะได้หลายช่อง) 3) กด บันทึก ด้านล่าง • ช่องจาง = ยังใช้กะประจำสัปดาห์</p>';
  }
  function bindBrushes() {
    page.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.b;
      if (v === 'custom') return askCustom();
      S.brush = /^\d+$/.test(v) ? Number(v) : v;
      refreshBrushes();
    }));
    $('#ep').addEventListener('click', editPresets);
  }
  function refreshBrushes() {
    const card = page.querySelector('.brushes').parentNode;
    page.querySelector('.brushes').nextElementSibling.remove();
    page.querySelector('.brushes').remove();
    card.insertAdjacentHTML('beforeend', renderBrushes());
    bindBrushes();
  }

  function renderGrid() {
    const d = S.data;
    const meId = S.me.employee.userId;
    const emps = d.employees.slice().sort((a, b) => (a.userId === meId ? -1 : b.userId === meId ? 1 : 0));
    const head = '<tr><th class="name">พนักงาน</th>' + d.days.map((day) => {
      const w = dowOf(day);
      return '<th class="' + (w === 0 || w === 6 ? 'we ' : '') + (day === d.today ? 'today' : '') + '">' + Number(day.slice(8)) + '<small>' + DOW[w] + '</small></th>';
    }).join('') + '</tr>';
    const body = emps.map((e) => {
      let work = 0;
      const tds = d.days.map((day) => {
        const c = cellNow(e, day);
        if (c.shift) work++;
        const past = day < d.today;
        const cls = 'cell ' + colorOf(c.shift) + (c.set ? '' : ' base') + (past ? ' past' : '') + (c.dirty ? ' dirty' : '');
        const title = thDay(day) + ' • ' + (c.shift ? c.shift.start + '–' + c.shift.end : 'วันหยุด') + (c.set ? '' : ' (กะประจำสัปดาห์)') + (c.leave ? ' • ' + c.leave : '');
        return '<td class="' + (day === d.today ? 'today-col' : '') + '"><button class="' + cls + '" data-u="' + esc(e.userId) + '" data-d="' + day + '"' +
          (!d.canEdit || past ? ' disabled' : '') + ' title="' + esc(title) + '">' + cellLabel(c.shift) +
          (c.leave ? '<span class="lv">ลา</span>' : '') + '</button></td>';
      }).join('');
      return '<tr class="' + (e.userId === meId ? 'mine' : '') + '"><th class="name" title="' + esc(e.name) + '">' + esc(e.name) + '<small>ทำงาน ' + work + ' วัน</small></th>' + tds + '</tr>';
    }).join('');
    const gw = $('#gw');
    const sl = gw.scrollLeft;
    gw.innerHTML = d.employees.length ? '<table class="roster"><thead>' + head + '</thead><tbody>' + body + '</tbody></table>'
      : '<div class="empty-big">ยังไม่มีพนักงานที่ใช้งานอยู่</div>';
    gw.scrollLeft = sl;
    if (d.canEdit) gw.querySelectorAll('button.cell:not([disabled])').forEach((b) => b.addEventListener('click', () => paint(b.dataset.u, b.dataset.d)));
    // เลื่อนให้เห็นวันนี้ตอนเปิดครั้งแรก
    if (!gw.dataset.init) {
      gw.dataset.init = '1';
      const th = gw.querySelector('thead th.today');
      if (th) gw.scrollLeft = Math.max(0, th.offsetLeft - 140);
    }

    $('#lg').innerHTML = d.presets.map((p, i) => '<span><i class="c' + (i % 8) + '"></i>' + esc(p.name) + ' ' + p.start + '–' + p.end + '</span>').join('') +
      '<span><i class="cx"></i>เวลาอื่น</span><span><i class="coff"></i>หยุด</span><span><i class="c0" style="opacity:.55"></i>ช่องจาง = กะประจำสัปดาห์</span>' +
      '<span><i style="background:var(--amber)"></i>ลา (อนุมัติแล้ว)</span>';

    if (d.canEdit) renderSaveBar(); else renderMine();
  }

  function renderSaveBar() {
    const sb = $('#sb');
    const n = dirtyCount();
    sb.hidden = !n;
    if (!n) return;
    sb.innerHTML = '<div class="msg">เปลี่ยนแล้ว ' + n + ' ช่อง ยังไม่ได้บันทึก</div>' +
      '<label><input type="checkbox" id="nt"' + (S.notify ? ' checked' : '') + '> แจ้งกลุ่ม LINE</label>' +
      '<button class="btn sm ghost" id="cc">ยกเลิก</button><button class="btn sm primary" id="sv">บันทึก</button>';
    $('#nt').addEventListener('change', (ev) => { S.notify = ev.target.checked; });
    $('#cc').addEventListener('click', () => { S.pending = {}; renderGrid(); });
    $('#sv').addEventListener('click', save);
  }

  async function save() {
    const btn = $('#sv');
    const changes = Object.keys(S.pending).map((k) => S.pending[k]);
    btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
    try {
      const r = await api('adminSaveRoster', { changes: changes, notify: S.notify });
      S.pending = {};
      toast('บันทึกตารางกะแล้ว ' + r.saved + ' ช่อง');
      await load();
    } catch (err) {
      toast(err.message, true);
      btn.disabled = false; btn.textContent = 'บันทึก';
    }
  }

  function renderMine() {
    const d = S.data;
    const me = d.employees.find((e) => e.userId === S.me.employee.userId);
    const ml = $('#ml');
    if (!me) { ml.hidden = true; return; }
    ml.innerHTML = '<h3>กะของฉันเดือนนี้</h3>' + d.days.map((day) => {
      const c = me.cells[day];
      return '<div class="it' + (day < d.today ? ' past' : '') + '"><span class="d">' + esc(thDay(day)) + (day === d.today ? ' <span class="badge">วันนี้</span>' : '') + '</span>' +
        (c.leave ? '<span class="badge warn">' + esc(c.leave) + '</span>' : '') +
        '<span class="badge ' + (c.shift ? '' : 'mute') + '">' + (c.shift ? c.shift.start + '–' + c.shift.end : 'วันหยุด') + '</span></div>';
    }).join('');
  }

  /* ---------- กะกำหนดเอง ---------- */
  function askCustom() {
    const c = S.custom || { start: '10:00', end: '19:00' };
    const m = openModal('<h3>กะกำหนดเอง</h3><p class="et-sub">ใส่เวลาเข้า-เลิกงาน แล้วแตะช่องวันที่ที่ต้องการ</p>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' +
      '<label class="f">เข้างาน<input type="time" id="cs" value="' + c.start + '"></label>' +
      '<label class="f">เลิกงาน<input type="time" id="ce" value="' + c.end + '"></label></div>' +
      '<div style="display:flex;gap:8px"><button class="btn block" data-close>ยกเลิก</button><button class="btn primary block" id="ok">ใช้เวลานี้</button></div>');
    $('#ok', m).addEventListener('click', () => {
      const st = $('#cs', m).value, en = $('#ce', m).value;
      if (!/^\d{2}:\d{2}$/.test(st) || !/^\d{2}:\d{2}$/.test(en)) return toast('กรุณาใส่เวลาให้ครบ', true);
      if (toMin(en) <= toMin(st)) return toast('เวลาเลิกงานต้องหลังเวลาเข้างาน', true);
      S.custom = { start: st, end: en };
      S.brush = 'custom';
      modalRoot.innerHTML = '';
      refreshBrushes();
    });
  }

  /* ---------- แก้กะสำเร็จรูป ---------- */
  function editPresets() {
    const rows = S.data.presets.length ? S.data.presets.slice() : [{ name: '', start: '08:00', end: '17:00' }];
    const rowHtml = (p) => '<div class="row"><input class="pn" maxlength="12" placeholder="ชื่อกะ เช่น เช้า" value="' + esc(p.name) + '">' +
      '<input type="time" class="ps" value="' + esc(p.start) + '"><input type="time" class="pe" value="' + esc(p.end) + '">' +
      '<button class="x" type="button" aria-label="ลบ">✕</button></div>';
    const m = openModal('<h3>กะสำเร็จรูป</h3><p class="et-sub">ปุ่มลัดสำหรับใส่กะในตาราง (สูงสุด 8 กะ) • ชื่อ / เข้างาน / เลิกงาน</p>' +
      '<div class="presets-edit" id="pl">' + rows.map(rowHtml).join('') + '</div>' +
      '<button class="btn sm" id="pa" style="margin-bottom:14px">＋ เพิ่มกะ</button>' +
      '<div style="display:flex;gap:8px"><button class="btn block" data-close>ยกเลิก</button><button class="btn primary block" id="ps">บันทึก</button></div>');
    const pl = $('#pl', m);
    pl.addEventListener('click', (ev) => { if (ev.target.closest('.x')) ev.target.closest('.row').remove(); });
    $('#pa', m).addEventListener('click', () => {
      if (pl.children.length >= 8) return toast('ได้สูงสุด 8 กะ', true);
      pl.insertAdjacentHTML('beforeend', rowHtml({ name: '', start: '09:00', end: '18:00' }));
    });
    $('#ps', m).addEventListener('click', async (ev) => {
      const list = [];
      for (const r of pl.querySelectorAll('.row')) {
        const name = $('.pn', r).value.replace(/[=;]/g, '').trim(), st = $('.ps', r).value, en = $('.pe', r).value;
        if (!name && !st && !en) continue;
        if (!name) return toast('กรุณาตั้งชื่อกะให้ครบ', true);
        if (!st || !en || toMin(en) <= toMin(st)) return toast('กะ "' + name + '": เวลาเลิกงานต้องหลังเวลาเข้างาน', true);
        list.push(name + '=' + st + '-' + en);
      }
      ev.target.disabled = true;
      try {
        await api('adminSaveSettings', { settings: { shift_presets: list.join(';') } });
        modalRoot.innerHTML = '';
        toast('บันทึกกะสำเร็จรูปแล้ว');
        const keep = S.pending;
        await load();
        S.pending = keep; // การเปลี่ยนแปลงที่ยังไม่บันทึกยังอยู่
        renderFrame();
      } catch (err) {
        toast(err.message, true);
        ev.target.disabled = false;
      }
    });
  }

  boot();
})();
