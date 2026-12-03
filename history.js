/* Happy Baby — หน้าประวัติการลงเวลาย้อนหลัง (เฉพาะผู้จัดการ เปิดได้ทั้งใน LINE และบนคอมพิวเตอร์) */
(function () {
  'use strict';

  const CFG = window.APP_CONFIG || {};
  const DEMO = !CFG.LIFF_ID || !CFG.GAS_URL || /[?&]demo=1(&|$)/.test(location.search);
  const TZ = 'Asia/Bangkok';
  const FLAG_TEXT = { CLOCK_DIFF: 'นาฬิกาไม่ตรง', PHOTO_FILE: 'ภาพไม่ได้ถ่ายสด', OUT_OF_AREA: 'นอกพื้นที่' };
  const STATUS_FILTERS = [['all', 'ทุกสถานะ'], ['present', 'มาทำงาน'], ['late', 'มาสาย'], ['absent', 'ขาด'], ['leave', 'ลา'],
    ['issue', 'มีความผิดปกติ']];

  const $ = (s, el) => (el || document).querySelector(s);
  const page = $('#page');
  const modalRoot = $('#modal-root');
  const esc = (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^(https:\/\/|data:image\/)/.test(String(u || '')) ? String(u) : '');

  const S = { idToken: '', me: null, data: null, from: '', to: '', userId: '', status: 'all', loading: false, seq: 0 };

  /* ---------- วันที่ ---------- */
  const ds = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
  const todayStr = () => ds(new Date());
  const noon = (s) => new Date(s + 'T12:00:00+07:00');
  const addDays = (s, n) => ds(new Date(noon(s).getTime() + n * 864e5));
  const thDay = (s) => noon(s).toLocaleDateString('th-TH', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ });
  const thShort = (s) => noon(s).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit', timeZone: TZ });
  const hm = (t) => String(t || '').slice(0, 5);
  const fmtShift = (s) => (!s ? '' : s === 'วันหยุด' ? 'วันหยุด' : 'กะ ' + s.replace('-', '–'));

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
  }
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') modalRoot.innerHTML = ''; });
  function fullScreen(icon, title, text) {
    page.innerHTML = '<div class="splash"><div class="logo">' + icon + '</div><div class="splash-title">' + esc(title) + '</div><p>' + esc(text) +
      '</p><a class="btn primary" href="./' + (DEMO && /demo=1/.test(location.search) ? '?demo=1' : '') + '">กลับหน้าหลัก</a></div>';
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
      if (!e || e.status !== 'active' || e.role !== 'manager') return fullScreen('🔒', 'เฉพาะผู้จัดการ', 'หน้านี้ใช้ดูประวัติของพนักงานทุกคน จึงเปิดได้เฉพาะผู้จัดการร้าน');
      S.to = todayStr();
      S.from = addDays(S.to, -6);
      renderFrame();
      await load();
    } catch (e) {
      fullScreen('😢', 'เปิดหน้าไม่สำเร็จ', e.message || String(e));
    }
  }

  function renderFrame() {
    const back = './' + (/[?&]demo=1(&|$)/.test(location.search) ? '?demo=1' : '');
    page.innerHTML =
      '<header class="h-top"><h1>ประวัติการลงเวลา<small>' + esc(S.me.shop.name) + (DEMO ? ' • โหมดตัวอย่าง' : '') + '</small></h1>' +
      '<a class="h-back" href="' + back + '">← กลับหน้าหลัก</a></header>' +
      '<section class="card"><form id="ff" class="filters">' +
      '<label class="f">ตั้งแต่วันที่<input type="date" name="from" required></label>' +
      '<label class="f">ถึงวันที่<input type="date" name="to" required></label>' +
      '<label class="f">พนักงาน<select name="userId"><option value="">ทุกคน</option></select></label>' +
      '<label class="f">สถานะ<select name="status">' + STATUS_FILTERS.map((o) => '<option value="' + o[0] + '">' + o[1] + '</option>').join('') +
      '</select></label></form>' +
      '<div class="quick"><button class="chip" data-q="today">วันนี้</button><button class="chip" data-q="7">7 วันล่าสุด</button>' +
      '<button class="chip" data-q="month">เดือนนี้</button><button class="chip" data-q="last">เดือนที่แล้ว</button>' +
      '<div class="actions"><button class="btn sm" id="addrec" type="button">＋ เพิ่มรายการ</button><button class="btn sm" id="csv" type="button">⬇ ดาวน์โหลด CSV</button></div></div></section>' +
      '<div class="h-stats" id="stats"></div><div id="list"></div>';
    const f = $('#ff');
    f.from.value = S.from;
    f.to.value = S.to;
    f.from.max = f.to.max = todayStr();
    f.addEventListener('change', (ev) => {
      if (ev.target.name === 'status') { S.status = f.status.value; return renderList(); }
      if (!f.from.value || !f.to.value) return;
      if (ev.target.name === 'from' && f.to.value < f.from.value) f.to.value = f.from.value;
      if (ev.target.name === 'to' && f.from.value > f.to.value) f.from.value = f.to.value;
      S.from = f.from.value; S.to = f.to.value; S.userId = f.userId.value;
      load();
    });
    f.addEventListener('submit', (ev) => ev.preventDefault());
    $('.quick').addEventListener('click', (ev) => {
      const q = ev.target.dataset.q;
      if (!q) return;
      const t = todayStr();
      if (q === 'today') { S.from = S.to = t; }
      if (q === '7') { S.to = t; S.from = addDays(t, -6); }
      if (q === 'month') { S.to = t; S.from = t.slice(0, 8) + '01'; }
      if (q === 'last') { S.to = addDays(t.slice(0, 8) + '01', -1); S.from = S.to.slice(0, 8) + '01'; }
      f.from.value = S.from; f.to.value = S.to;
      load();
    });
    $('#csv').addEventListener('click', downloadCsv);
    $('#addrec').addEventListener('click', () => { if (S.data) editTime(null); });
    $('#list').addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-photo]');
      if (b) return showDetail(b.dataset.photo);
      const ed = ev.target.closest('[data-edit]');
      if (ed) editTime(S.data.rows[Number(ed.dataset.edit)]);
    });
  }

  async function load() {
    const my = ++S.seq;
    $('#list').innerHTML = '<div class="splash" style="min-height:30vh"><div class="spinner"></div></div>';
    $('#stats').innerHTML = '';
    try {
      const d = await api('adminHistory', { from: S.from, to: S.to, userId: S.userId });
      if (my !== S.seq) return; // มีการค้นหาใหม่ระหว่างรอ
      S.data = d;
      const sel = $('#ff').userId;
      if (sel.options.length === 1) {
        d.employees.forEach((e) => sel.add(new Option(e.name, e.userId)));
        sel.value = S.userId;
      }
      renderList();
    } catch (e) {
      if (my !== S.seq) return;
      $('#list').innerHTML = '<div class="empty-big">' + esc(e.message) + '</div>';
    }
  }

  /* ---------- สถานะของแต่ละแถว ---------- */
  function issuesOf(r) {
    const out = [];
    [r.in, r.out].forEach((p) => {
      if (!p) return;
      String(p.flags || '').split(',').forEach((f) => { if (FLAG_TEXT[f] && out.indexOf(FLAG_TEXT[f]) < 0) out.push(FLAG_TEXT[f]); });
      if (p.inArea === 'N' && out.indexOf('นอกพื้นที่') < 0) out.push('นอกพื้นที่');
    });
    if (r.out && r.out.earlyMin > 0) out.push('ออกก่อน ' + r.out.earlyMin + ' นาที');
    if (r.in && !r.out && r.date < todayStr()) out.push('ลืมเช็คเอาท์');
    return out;
  }
  function matches(r) {
    switch (S.status) {
      case 'present': return r.status === 'present';
      case 'late': return !!(r.in && r.in.lateMin > 0);
      case 'absent': return r.status === 'absent';
      case 'leave': return r.status === 'leave';
      case 'issue': return issuesOf(r).length > 0;
      default: return true;
    }
  }
  function statusBadge(r) {
    if (r.status === 'present') {
      return r.in.lateMin > 0 ? '<span class="badge warn">สาย ' + r.in.lateMin + ' นาที</span>' : '<span class="badge">ตรงเวลา</span>';
    }
    if (r.status === 'leave') return '<span class="badge warn">' + esc(r.leave || 'ลา') + '</span>';
    if (r.status === 'absent') return '<span class="badge bad">ขาด</span>';
    return '<span class="badge mute">ยังไม่เช็คอิน</span>';
  }

  function punch(p, label) {
    if (!p) return '<div class="punch"><div><span class="lbl">' + label + '</span><div class="tm none">--:--</div></div></div>';
    const photo = safeUrl(p.photoUrl);
    const badges = [];
    if (p.otMin >= 30) badges.push('<span class="badge">OT ' + p.otMin + ' นาที</span>');
    const fl = String(p.flags || '');
    if (fl.indexOf('MANUAL') >= 0) badges.push('<span class="badge mute">เพิ่มเอง</span>');
    else if (fl.indexOf('EDITED') >= 0) badges.push('<span class="badge mute">แก้จาก ' + esc(hm(p.origTime)) + '</span>');
    if (p.inArea === 'N') badges.push('<span class="badge bad">ห่าง ' + p.distanceM + ' ม.</span>');
    return '<div class="punch">' + (photo ? '<button class="ph" type="button" data-photo="' + esc(p.id) + '" aria-label="ดูรายละเอียด' + label +
      '"><img src="' + esc(photo) + '" alt="" loading="lazy" referrerpolicy="no-referrer"></button>' : '') +
      '<div><span class="lbl">' + label + '</span><div class="tm">' + esc(hm(p.time)) + '</div><div class="badges">' + badges.join('') + '</div></div></div>';
  }

  function renderList() {
    const rows = (S.data ? S.data.rows : []).filter(matches);
    const all = S.data ? S.data.rows : [];
    const count = (fn) => all.filter(fn).length;
    const hours = all.reduce((a, r) => a + (r.hours || 0), 0);
    $('#stats').innerHTML = [
      [count((r) => r.status === 'present'), 'มาทำงาน'], [count((r) => r.in && r.in.lateMin > 0), 'มาสาย'],
      [count((r) => r.status === 'absent'), 'ขาด'], [count((r) => r.status === 'leave'), 'ลา'],
      [count((r) => issuesOf(r).length > 0), 'ผิดปกติ'], [Math.round(hours * 10) / 10, 'ชั่วโมงรวม'],
    ].map((s) => '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>').join('');

    if (!rows.length) {
      $('#list').innerHTML = '<div class="card empty-big">ไม่พบข้อมูลในช่วงที่เลือก</div>';
      return;
    }
    const byDate = [];
    rows.forEach((r) => {
      let g = byDate[byDate.length - 1];
      if (!g || g.date !== r.date) byDate.push(g = { date: r.date, rows: [] });
      g.rows.push(r);
    });
    $('#list').innerHTML = byDate.map((g) =>
      '<section class="day"><h2>' + esc(thDay(g.date)) + '<small>' + g.rows.length + ' รายการ</small></h2><div class="card" style="padding:4px 0">' +
      '<div class="hrow head"><div>พนักงาน</div><div>เข้างาน</div><div>ออกงาน</div><div class="res">ผล</div></div>' +
      g.rows.map((r) => {
        const iss = issuesOf(r);
        const notes = [r.in && r.in.note, r.out && r.out.note].filter(Boolean).map((x) => 'หมายเหตุ: ' + x);
        const edits = [];
        [r.in, r.out].forEach((p) => {
          if (!p || !p.editedBy) return;
          const t = '✏️ ' + p.editedBy + ' แก้เวลา: ' + p.editReason;
          if (edits.indexOf(t) < 0) edits.push(t);
        });
        return '<div class="hrow"><div class="who"><b>' + esc(r.name) + '</b><small>' + esc(fmtShift(r.shift)) + '</small></div>' +
          punch(r.in, 'เข้างาน') + punch(r.out, 'ออกงาน') +
          '<div class="res"><div class="badges" style="justify-content:flex-end">' + statusBadge(r) +
          iss.map((x) => '<span class="badge bad">' + esc(x) + '</span>').join('') + '</div>' +
          (r.hours ? '<div class="hrs">' + r.hours + ' ชม.</div>' : '') +
          '<button class="edit-link" type="button" data-edit="' + S.data.rows.indexOf(r) + '">✏️ แก้เวลา</button></div>' +
          (notes.length || edits.length ? '<div class="note">' + notes.concat(edits).map(esc).join(' • ') + '</div>' : '') + '</div>';
      }).join('') + '</div></section>').join('');
  }

  /* ---------- รายละเอียดการลงเวลา ---------- */
  function showDetail(id) {
    let rec = null, row = null;
    S.data.rows.some((r) => [r.in, r.out].some((p) => { if (p && p.id === id) { rec = p; row = r; } return !!rec; }));
    if (!rec) return;
    const photo = safeUrl(rec.photoUrl);
    const flags = String(rec.flags || '').split(',').filter((f) => FLAG_TEXT[f]).map((f) => FLAG_TEXT[f]);
    const item = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
    openModal('<h3>' + esc(row.name) + ' • ' + (rec.type === 'in' ? 'เข้างาน' : 'ออกงาน') + '</h3>' +
      (photo ? '<a href="' + esc(photo) + '" target="_blank" rel="noopener"><img class="shot" src="' + esc(photo) + '" alt="ภาพลงเวลา" referrerpolicy="no-referrer"></a>' : '') +
      '<dl>' +
      item('วันที่', esc(thShort(rec.date))) +
      item('เวลา (ระบบ)', esc(rec.time) + ' น.') +
      (rec.editedBy ? item('แก้ไข', 'เวลาเดิม ' + esc(rec.origTime || '-') + ' • โดย ' + esc(rec.editedBy) + ' • ' + esc(rec.editReason)) : '') +
      (rec.deviceTime ? item('เวลาในเครื่อง', esc(String(rec.deviceTime).slice(11, 19)) + ' (ต่าง ' + esc(rec.clockDiffSec) + ' วินาที)') : '') +
      item('กะ', esc(fmtShift(row.shift) || '-')) +
      (rec.type === 'in' ? item('สาย', rec.lateMin > 0 ? rec.lateMin + ' นาที' : 'ไม่สาย') :
        item('ออกก่อน / OT', (rec.earlyMin > 0 ? 'ออกก่อน ' + rec.earlyMin + ' นาที' : '-') + (rec.otMin > 0 ? ' • OT ' + rec.otMin + ' นาที' : ''))) +
      item('ตำแหน่ง', (rec.inArea === 'Y' ? 'ในพื้นที่ร้าน' : 'นอกพื้นที่ร้าน') + ' • ห่าง ' + esc(rec.distanceM) + ' ม. (±' + esc(rec.accuracyM) + ' ม.)') +
      (flags.length ? item('ข้อสังเกต', esc(flags.join(', '))) : '') +
      (rec.note ? item('หมายเหตุ', esc(rec.note)) : '') +
      '</dl><div class="row"><a class="btn" href="https://www.google.com/maps?q=' + encodeURIComponent(rec.lat + ',' + rec.lng) +
      '" target="_blank" rel="noopener" style="text-align:center;text-decoration:none">📍 เปิดแผนที่</a>' +
      '<button class="btn primary" type="button" data-close>ปิด</button></div>');
  }

  /* ---------- แก้เวลาย้อนหลัง ---------- */
  /** row = แถวที่จะแก้ หรือ null เพื่อเพิ่มรายการของวันที่ไม่มีในตาราง (เช่น มาทำงานวันหยุด) */
  function editTime(row) {
    openModal('<h3>' + (row ? 'แก้เวลา • ' + esc(row.name) : 'เพิ่มรายการลงเวลา') + '</h3><form id="et">' +
      (row ? '<p class="et-sub">' + esc(thDay(row.date)) + (row.shift ? ' • ' + esc(fmtShift(row.shift)) : '') + '</p>' :
        '<div class="grid2"><label class="f">พนักงาน<select name="userId" required><option value="">เลือก…</option>' + S.data.employees.map((e) =>
          '<option value="' + esc(e.userId) + '">' + esc(e.name) + '</option>').join('') + '</select></label>' +
        '<label class="f">วันที่<input type="date" name="date" max="' + todayStr() + '" value="' + S.to + '" required></label></div>') +
      '<div class="grid2"><label class="f">เวลาเข้างาน<input type="time" name="tin" value="' + (row && row.in ? hm(row.in.time) : '') + '" required></label>' +
      '<label class="f">เวลาออกงาน<input type="time" name="tout" value="' + (row && row.out ? hm(row.out.time) : '') + '"' + (row && row.out ? ' required' : '') + '></label></div>' +
      '<label class="f">เหตุผล<textarea name="reason" maxlength="200" required placeholder="เช่น ลืมเช็คเอาท์"></textarea></label>' +
      '<p class="et-sub">ระบบจะเก็บเวลาเดิม ชื่อผู้แก้ และเหตุผลไว้ และแจ้งเข้ากลุ่ม LINE (หากเปิดแจ้งเตือน)</p>' +
      '<div class="row"><button class="btn" type="button" data-close>ยกเลิก</button><button class="btn primary" type="submit">บันทึก</button></div></form>');
    const f = $('#et');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (f.tout.value && f.tout.value <= f.tin.value) return toast('เวลาออกงานต้องหลังเวลาเข้างาน', true);
      const btn = $('button[type=submit]', f);
      if (btn.disabled) return;
      btn.disabled = true;
      btn.textContent = 'กำลังบันทึก…';
      try {
        await api('adminEditTime', { userId: row ? row.userId : f.userId.value, date: row ? row.date : f.date.value,
          add: !row, in: f.tin.value, out: f.tout.value, reason: f.reason.value });
        modalRoot.innerHTML = '';
        toast('บันทึกเวลาแล้ว');
        load();
      } catch (e) {
        toast(e.message, true);
        btn.disabled = false;
        btn.textContent = 'บันทึก';
      }
    });
  }

  /* ---------- ส่งออก CSV (เปิดใน Excel ได้) ---------- */
  function downloadCsv() {
    const rows = (S.data ? S.data.rows : []).filter(matches);
    if (!rows.length) return toast('ไม่มีข้อมูลให้ดาวน์โหลด', true);
    const statusText = (r) => (r.status === 'present' ? (r.in.lateMin > 0 ? 'มาสาย' : 'มาทำงาน') : r.status === 'leave' ? (r.leave || 'ลา')
      : r.status === 'absent' ? 'ขาด' : 'ยังไม่เช็คอิน');
    const head = ['วันที่', 'ชื่อ', 'กะ', 'สถานะ', 'เวลาเข้า', 'เวลาออก', 'สาย (นาที)', 'ออกก่อน (นาที)', 'OT (นาที)', 'ชั่วโมงทำงาน',
      'ระยะตอนเข้า (ม.)', 'ระยะตอนออก (ม.)', 'ข้อสังเกต', 'หมายเหตุ', 'รูปตอนเข้า', 'รูปตอนออก', 'แก้เวลาโดย', 'เหตุผลที่แก้', 'เวลาเข้าเดิม', 'เวลาออกเดิม'];
    const uniq = (r, k) => [r.in && r.in[k], r.out && r.out[k]].filter((v, i, all) => v && all.indexOf(v) === i).join(' / ');
    const data = rows.map((r) => [r.date, r.name, r.shift, statusText(r), r.in ? r.in.time : '', r.out ? r.out.time : '',
      r.in ? r.in.lateMin : '', r.out ? r.out.earlyMin : '', r.out ? r.out.otMin : '', r.hours || '',
      r.in && r.in.inArea !== '-' ? r.in.distanceM : '', r.out && r.out.inArea !== '-' ? r.out.distanceM : '', issuesOf(r).join(', '),
      [r.in && r.in.note, r.out && r.out.note].filter(Boolean).join(' / '),
      r.in && /^https:/.test(r.in.photoUrl) ? r.in.photoUrl : '', r.out && /^https:/.test(r.out.photoUrl) ? r.out.photoUrl : '',
      uniq(r, 'editedBy'), uniq(r, 'editReason'), (r.in && r.in.origTime) || '', (r.out && r.out.origTime) || '']);
    const cell = (v) => {
      let t = String(v === null || v === undefined ? '' : v);
      if (/^[=+\-@]/.test(t)) t = "'" + t; // กันสูตรใน Excel
      return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    };
    const csv = '﻿' + [head].concat(data).map((r) => r.map(cell).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'ลงเวลา_' + S.from + '_ถึง_' + S.to + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  boot();
})();
