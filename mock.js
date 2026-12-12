/* โหมดตัวอย่าง: จำลอง backend ในเบราว์เซอร์ (เปิดด้วย ?demo=1 หรือเมื่อ config.js ยังไม่ได้ใส่ LIFF_ID / GAS_URL)
   ข้อมูลอยู่ในหน่วยความจำเท่านั้น รีเฟรชแล้วหาย */
(function () {
  'use strict';
  const TZ = 'Asia/Bangkok';
  const ds = (d) => d.toLocaleDateString('en-CA', { timeZone: TZ });
  const ts = (d) => d.toLocaleTimeString('en-GB', { timeZone: TZ });
  const today = () => ds(new Date());
  const addDays = (s, n) => ds(new Date(new Date(s + 'T12:00:00+07:00').getTime() + n * 864e5));
  const dow = (s) => { const n = new Date(s + 'T12:00:00+07:00').getUTCDay(); return n === 0 ? 7 : n; };
  const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const id = () => Math.random().toString(36).slice(2, 10);
  const err = (code, msg) => { const e = new Error(msg); e.code = code; return e; };
  const LT = { sick: 'ลาป่วย', personal: 'ลากิจ', vacation: 'ลาพักร้อน', other: 'อื่นๆ' };
  const uniform = (days, st, en) => { const o = {}; days.split('').forEach((d) => { o[d] = { start: st, end: en }; }); return o; };
  const DEMO_PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#ffd6e2"/>' +
    '<circle cx="200" cy="125" r="55" fill="#f4a3b9"/><rect x="110" y="195" width="180" height="105" rx="60" fill="#f4a3b9"/></svg>');

  const ME = 'U-demo-me';
  const db = {
    settings: {
      shop_name: 'Happy Baby', shop_lat: '14.4745', shop_lng: '100.1177', radius_m: '150', allow_outside: 'N', max_accuracy_m: '150',
      late_grace_min: '5', default_shift_start: '09:00', default_shift_end: '18:00', default_work_days: '123456', notify_mode: 'all',
      notify_group_id: '', daily_summary_hour: '20', alert_no_checkin_min: '30', max_clock_diff_sec: '180', photo_public_link: 'Y', liff_url: '',
      shift_presets: 'เช้า=08:00-17:00;บ่าย=09:30-18:30',
    },
    employees: [
      ['U-demo-me', 'สมหญิง ใจดี', 'manager', 'active', uniform('123456', '09:00', '18:00')],
      // ตัวอย่างพนักงานสลับกะ: ต้นสัปดาห์กะเช้า ปลายสัปดาห์กะสาย หยุดวันพุธ
      ['U-demo-2', 'มานี รักเด็ก', 'staff', 'active', Object.assign(uniform('712', '08:00', '17:00'), uniform('456', '09:30', '18:30'))],
      ['U-demo-3', 'ปิติ ขยันงาน', 'staff', 'active', uniform('123456', '09:00', '18:00')],
      ['U-demo-4', 'ชูใจ ยิ้มแย้ม', 'staff', 'active', uniform('234567', '09:30', '18:30')],
      ['U-demo-5', 'วีระ มาใหม่', 'staff', 'pending', uniform('123456', '09:00', '18:00')],
    ].map((e) => ({ userId: e[0], name: e[1], lineName: e[1].split(' ')[0], pictureUrl: '', role: e[2], status: e[3], schedule: e[4],
      registeredAt: addDays(today(), -40) + ' 09:00:00' })),
    attendance: [],
    leaves: [],
    roster: {}, // 'userId|date' -> {start,end} | {off:true}
  };
  db.employees.forEach(syncLegacy);

  /** ค่าแบบเดิม (กะของวันแรก) ให้ตรงกับที่ backend จริงเก็บ */
  function syncLegacy(e) {
    const days = Object.keys(e.schedule).sort();
    e.workDays = days.join('');
    e.shiftStart = days.length ? e.schedule[days[0]].start : '09:00';
    e.shiftEnd = days.length ? e.schedule[days[0]].end : '18:00';
  }
  const weekly = (e, d) => e.schedule[String(dow(d))] || null;
  const shiftFor = (e, d) => {
    const r = db.roster[e.userId + '|' + d];
    if (r) return r.off ? null : { start: r.start, end: r.end };
    return weekly(e, d);
  };
  const presets = () => String(db.settings.shift_presets || '').split(';').map((x) => x.match(/^\s*([^=]+?)\s*=\s*(\d{2}:\d{2})-(\d{2}:\d{2})\s*$/))
    .filter(Boolean).map((m) => ({ name: m[1], start: m[2], end: m[3] }));
  const shiftText = (s) => (s ? s.start + '-' + s.end : '');

  function rec(userId, date, type, time) {
    const e = db.employees.find((x) => x.userId === userId);
    const sh = shiftFor(e, date);
    const m = toMin(time), s = sh ? toMin(sh.start) : m, en = sh ? toMin(sh.end) : m;
    return { id: id(), date: date, userId: userId, name: e.name, type: type, serverTime: date + ' ' + time, time: time,
      deviceTime: date + ' ' + time, clockDiffSec: 2, lat: 14.4746, lng: 100.1178, accuracyM: 12, distanceM: 16, inArea: 'Y',
      lateMin: type === 'in' && m - s > 5 ? m - s : 0, earlyMin: type === 'out' && m < en ? en - m : 0, otMin: type === 'out' && m > en ? m - en : 0,
      photoUrl: DEMO_PHOTO, note: '', flags: '', shift: sh ? shiftText(sh) : 'วันหยุด' };
  }
  const addMin = (hhmm, n) => { const t = toMin(hhmm) + n; return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0') + ':' + String((n * 7 + 13) % 60).padStart(2, '0'); };
  // ประวัติย้อนหลัง 40 วัน + สถานะวันนี้ของเพื่อนร่วมงาน
  for (let i = 40; i >= 1; i--) {
    const d = addDays(today(), -i);
    ['U-demo-me', 'U-demo-2', 'U-demo-3', 'U-demo-4'].forEach((u, k) => {
      const sh = shiftFor(db.employees.find((e) => e.userId === u), d);
      if (!sh || (k === 3 && i === 4) || (k === 2 && i === 9)) return;
      db.attendance.push(rec(u, d, 'in', addMin(sh.start, (i + k) % 5 === 0 ? 12 + k : -((i + k) % 8) - 2)));
      if (!(k === 2 && i === 2)) db.attendance.push(rec(u, d, 'out', addMin(sh.end, i % 4 === 0 ? 40 + k : (i + k) % 9)));
    });
  }
  const odd = db.attendance.find((r) => r.userId === 'U-demo-3' && r.date === addDays(today(), -5) && r.type === 'in');
  if (odd) Object.assign(odd, { inArea: 'N', distanceM: 420, flags: 'OUT_OF_AREA', note: 'ไปรับของที่ร้านส่ง' });
  const pushToday = (u, t) => { if (shiftFor(db.employees.find((e) => e.userId === u), today())) db.attendance.push(rec(u, today(), 'in', t)); };
  pushToday('U-demo-2', '08:52:41');
  pushToday('U-demo-3', '09:14:05');
  db.leaves.push({ id: id(), userId: 'U-demo-4', name: 'ชูใจ ยิ้มแย้ม', leaveType: 'personal', fromDate: addDays(today(), 2), toDate: addDays(today(), 3),
    days: 2, reason: 'พาลูกไปฉีดวัคซีน', status: 'pending', requestedAt: today() + ' 08:00:00' });
  db.leaves.push({ id: id(), userId: 'U-demo-3', name: 'ปิติ ขยันงาน', leaveType: 'sick', fromDate: addDays(today(), -9), toDate: addDays(today(), -9),
    days: 1, reason: 'ไข้หวัด', status: 'approved', requestedAt: addDays(today(), -9) + ' 07:00:00' });

  for (let i = 0; i < 45; i++) {
    const d = addDays(today(), i);
    if (dow(d) !== 3) continue;
    db.roster['U-demo-2|' + d] = Math.floor(i / 7) % 2 ? { start: '09:30', end: '18:30' } : { start: '08:00', end: '17:00' };
    db.roster['U-demo-3|' + d] = Math.floor(i / 7) % 2 ? { off: true } : { start: '09:30', end: '18:30' };
  }
  const emp = (u) => db.employees.find((e) => e.userId === u);
  const leaveOn = (u, d) => db.leaves.find((l) => l.userId === u && l.status === 'approved' && l.fromDate <= d && d <= l.toDate);
  const copy = (o) => JSON.parse(JSON.stringify(o));

  const handlers = {
    me() {
      const s = db.settings, d = today(), me = emp(ME);
      const sh = shiftFor(me, d);
      const t = { date: d, in: null, out: null, leave: null, workDay: !!sh, shift: sh };
      db.attendance.forEach((r) => { if (r.userId === ME && r.date === d) t[r.type] = r; });
      const lv = leaveOn(ME, d);
      if (lv) t.leave = LT[lv.leaveType];
      return { serverTime: Date.now(), profile: { userId: ME, name: me.lineName, picture: '' }, employee: me,
        shop: { name: s.shop_name, lat: +s.shop_lat, lng: +s.shop_lng, radius: +s.radius_m, allowOutside: s.allow_outside === 'Y', maxAccuracy: +s.max_accuracy_m },
        today: t,
        upcoming: [1, 2, 3, 4, 5, 6, 7].map((i) => { const x = addDays(d, i), l = leaveOn(ME, x); return { date: x, shift: shiftFor(me, x), leave: l ? LT[l.leaveType] : '' }; }) };
    },
    roster(b) {
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(b.month || '')) throw err('BAD_INPUT', 'เดือนไม่ถูกต้อง');
      const days = [];
      for (let d = b.month + '-01'; d.slice(0, 7) === b.month; d = addDays(d, 1)) days.push(d);
      return { month: b.month, today: today(), days: days, presets: presets(), canEdit: emp(ME).role === 'manager',
        employees: db.employees.filter((e) => e.status === 'active').map((e) => {
          const cells = {};
          days.forEach((d) => {
            const r = db.roster[e.userId + '|' + d], l = leaveOn(e.userId, d);
            cells[d] = { shift: r ? (r.off ? null : { start: r.start, end: r.end }) : weekly(e, d), set: !!r, leave: l ? LT[l.leaveType] : '' };
          });
          return { userId: e.userId, name: e.name, schedule: e.schedule, cells: cells };
        }) };
    },
    adminSaveRoster(b) {
      if (!b.changes || !b.changes.length) throw err('BAD_INPUT', 'ไม่มีรายการที่เปลี่ยน');
      b.changes.forEach((c) => {
        if (c.date < today()) throw err('BAD_INPUT', 'แก้กะของวันที่ผ่านมาแล้วไม่ได้');
        if (!c.reset && !c.off && !(c.start && c.end && c.end > c.start)) throw err('BAD_INPUT', 'เวลาเลิกงานต้องหลังเวลาเข้างาน');
      });
      b.changes.forEach((c) => {
        const k = c.userId + '|' + c.date;
        if (c.reset) delete db.roster[k]; else db.roster[k] = c.off ? { off: true } : { start: c.start, end: c.end };
      });
      return { saved: b.changes.length };
    },
    checkin(b) {
      const d = today(), mine = db.attendance.filter((r) => r.userId === ME && r.date === d);
      if (b.type === 'in' && mine.some((r) => r.type === 'in')) throw err('ALREADY', 'วันนี้คุณเช็คอินเข้างานแล้ว');
      if (b.type === 'out' && !mine.some((r) => r.type === 'in')) throw err('NO_CHECKIN', 'ยังไม่ได้เช็คอินเข้างานวันนี้');
      const r = rec(ME, d, b.type, ts(new Date()));
      Object.assign(r, { photoUrl: b.photo, note: b.note || '', flags: b.photoSource === 'camera' ? '' : 'PHOTO_FILE', lat: b.lat, lng: b.lng });
      db.attendance.push(r);
      return { record: r };
    },
    history(b) { return { month: b.month, records: db.attendance.filter((r) => r.userId === ME && r.date.slice(0, 7) === b.month) }; },
    myLeaves() { return { leaves: db.leaves.filter((l) => l.userId === ME).reverse() }; },
    leaveRequest(b) {
      if (!b.reason.trim()) throw err('BAD_INPUT', 'กรุณาระบุเหตุผล');
      if (b.fromDate > b.toDate) throw err('BAD_INPUT', 'ช่วงวันที่ลาไม่ถูกต้อง');
      let days = 0;
      for (let d = b.fromDate; d <= b.toDate; d = addDays(d, 1)) if (shiftFor(emp(ME), d)) days++;
      const l = { id: id(), userId: ME, name: emp(ME).name, leaveType: b.leaveType, fromDate: b.fromDate, toDate: b.toDate, days: days,
        reason: b.reason, status: 'pending', requestedAt: today() };
      db.leaves.push(l);
      return { leave: l };
    },
    leaveCancel(b) { db.leaves.find((l) => l.id === b.id).status = 'cancelled'; return {}; },
    adminToday() {
      const d = today();
      return { date: d, pendingEmployees: db.employees.filter((e) => e.status === 'pending').length,
        pendingLeaves: db.leaves.filter((l) => l.status === 'pending').length,
        rows: db.employees.filter((e) => e.status === 'active').map((e) => {
          const sh = shiftFor(e, d);
          const row = { employee: e, workDay: !!sh, shift: sh, in: null, out: null, leave: null };
          db.attendance.forEach((r) => { if (r.userId === e.userId && r.date === d) row[r.type] = r; });
          const lv = leaveOn(e.userId, d);
          if (lv) row.leave = LT[lv.leaveType];
          return row;
        }) };
    },
    adminLeaves() { return { leaves: db.leaves.slice().reverse() }; },
    adminDecideLeave(b) { db.leaves.find((l) => l.id === b.id).status = b.decision; return {}; },
    adminEmployees() { return { employees: db.employees }; },
    adminUpdateEmployee(b) {
      const e = emp(b.userId), p = Object.assign({}, b.patch);
      if (p.schedule) {
        const days = Object.keys(p.schedule);
        if (!days.length) throw err('BAD_INPUT', 'กรุณาเลือกวันทำงานอย่างน้อย 1 วัน');
        days.forEach((d) => { if (toMin(p.schedule[d].end) <= toMin(p.schedule[d].start)) throw err('BAD_INPUT', 'เวลาเลิกงานต้องหลังเวลาเข้างาน'); });
      }
      Object.assign(e, p);
      syncLegacy(e);
      return {};
    },
    adminSettings() { return { settings: db.settings, sheetUrl: '' }; },
    adminSaveSettings(b) { Object.assign(db.settings, b.settings); return { settings: db.settings }; },
    adminTestNotify() { return { sent: false, detail: 'โหมดตัวอย่างไม่ส่งข้อความจริง' }; },
    adminReport(b) {
      const t = today();
      return { month: b.month, sheetUrl: '', rows: db.employees.filter((e) => e.status === 'active').map((e) => {
        const row = { userId: e.userId, name: e.name, scheduled: 0, present: 0, late: 0, lateMin: 0, absent: 0, leave: 0, earlyOut: 0,
          noCheckout: 0, otMin: 0, outside: 0, hours: 0 };
        for (let d = b.month + '-01'; d.slice(0, 7) === b.month && d <= t; d = addDays(d, 1)) {
          const day = {};
          db.attendance.forEach((r) => { if (r.userId === e.userId && r.date === d) day[r.type] = r; });
          const work = !!shiftFor(e, d);
          if (work) row.scheduled++;
          if (day.in) {
            row.present++;
            if (day.in.lateMin > 0) { row.late++; row.lateMin += day.in.lateMin; }
            if (day.in.inArea === 'N') row.outside++;
            if (day.out) { if (day.out.earlyMin > 0) row.earlyOut++; row.otMin += day.out.otMin; row.hours += (toMin(day.out.time) - toMin(day.in.time)) / 60; }
            else if (d < t) row.noCheckout++;
          } else if (work) { if (leaveOn(e.userId, d)) row.leave++; else if (d < t) row.absent++; }
        }
        row.hours = Math.round(row.hours * 10) / 10;
        return row;
      }) };
    },
    adminEditTime(b) {
      if (!b.reason.trim()) throw err('BAD_INPUT', 'กรุณาระบุเหตุผลที่แก้เวลา');
      const cur = {};
      db.attendance.forEach((r) => { if (r.userId === b.userId && r.date === b.date) cur[r.type] = r; });
      if (b.add && (cur.in || cur.out)) throw err('BAD_INPUT', 'วันนั้นมีเวลาลงไว้แล้ว กรุณากด แก้เวลา ที่รายการเดิม');
      if (!b.in) throw err('BAD_INPUT', 'กรุณาใส่เวลาเข้างาน');
      if (cur.out && !b.out) throw err('BAD_INPUT', 'ลบเวลาที่ลงไว้แล้วไม่ได้ แก้เป็นเวลาที่ถูกต้องได้เท่านั้น');
      if (b.out && b.out <= b.in) throw err('BAD_INPUT', 'เวลาออกงานต้องหลังเวลาเข้างาน');
      const changes = [];
      ['in', 'out'].forEach((t) => {
        const old = cur[t];
        if (!b[t] || (old && old.time.slice(0, 5) === b[t])) return;
        const n = rec(b.userId, b.date, t, b[t] + ':00');
        const ed = { editedBy: emp(ME).name, editedAt: today() + ' ' + ts(new Date()), editReason: b.reason };
        if (old) {
          Object.assign(old, ed, { origTime: old.origTime || old.time, time: n.time, serverTime: n.serverTime, lateMin: n.lateMin, earlyMin: n.earlyMin,
            otMin: n.otMin, flags: (old.flags ? old.flags + ',' : '') + 'EDITED' });
        } else db.attendance.push(Object.assign(n, ed, { origTime: '', photoUrl: '', inArea: '-', flags: 'MANUAL', lat: 0, lng: 0, distanceM: 0, accuracyM: 0, deviceTime: '' }));
        changes.push(t);
      });
      if (!changes.length) throw err('BAD_INPUT', 'เวลาไม่ได้เปลี่ยนจากเดิม');
      return { changes: changes };
    },
    adminHistory(b) {
      const t = today();
      const to = b.to > t ? t : b.to, from = b.from;
      if (from > to) throw err('BAD_INPUT', 'ช่วงวันที่ไม่ถูกต้อง');
      if (from < addDays(to, -92)) throw err('BAD_INPUT', 'ดูได้ครั้งละไม่เกิน 93 วัน');
      const rows = [];
      for (let d = to; d >= from; d = addDays(d, -1)) {
        db.employees.forEach((e) => {
          if (e.status !== 'active' || (b.userId && e.userId !== b.userId)) return;
          const day = {};
          db.attendance.forEach((r) => { if (r.userId === e.userId && r.date === d) day[r.type] = r; });
          const planned = d >= e.registeredAt.slice(0, 10) ? shiftFor(e, d) : null;
          if (!day.in && !day.out && !planned) return;
          const lv = leaveOn(e.userId, d);
          const status = day.in ? 'present' : lv ? 'leave' : d < t ? 'absent' : 'waiting';
          const hours = day.in && day.out ? Math.round((toMin(day.out.time) - toMin(day.in.time)) / 6) / 10 : 0;
          rows.push({ date: d, userId: e.userId, name: e.name, shift: (day.in || day.out || {}).shift || shiftText(planned),
            in: day.in || null, out: day.out || null, leave: lv ? LT[lv.leaveType] : null, status: status, hours: hours });
        });
      }
      return { from: from, to: to, rows: rows,
        employees: db.employees.filter((e) => e.status !== 'pending').map((e) => ({ userId: e.userId, name: e.name })) };
    },
  };

  window.mockApi = function (action, data) {
    return new Promise((resolve, reject) => setTimeout(() => {
      try {
        if (!handlers[action]) throw err('BAD_ACTION', 'ไม่รู้จักคำสั่งนี้');
        resolve(copy(handlers[action](data)));
      } catch (e) { reject(e); }
    }, 250));
  };
})();
