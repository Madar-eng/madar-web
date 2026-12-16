// حسابات المجموعات (Migration 014، tasks/BILLING_DESIGN.md): تسجيل حصة، والمجموعات، وسجل الطلاب.
// جزء من قسم «الحسابات» (admin-ledger.js). من غير 014 الأجزاء دي مش بتظهر.
// الفلوس كلها من دوال الباك إند؛ الأسعار اللي بتظهر هنا هي نفسها اللي بتتبعت.

Object.assign(LEDGER_ERR, {
  before_start: 'لا يمكن التسجيل قبل تاريخ بداية الحسابات.', future_date: 'التاريخ في المستقبل.',
  period_closed: 'هذا الشهر مقفل. يُسجَّل أي تعديل كتسوية في الشهر التالي.', bad_hours: 'المدة غير صحيحة.',
  session_cancelled: 'أُلغيت هذه الحصة.', not_a_member: 'أحد الطلاب ليس عضوًا في المجموعة.',
  no_live_here: 'لا يمكن تسجيل حضور في حصة فيديو فقط.', bad_phone: 'رقم الهاتف غير صحيح.',
  students_user_id_key: 'هذا الحساب مرتبط بطالب آخر.',
});
const DAYS = [['sun', 'الأحد'], ['mon', 'الاثنين'], ['tue', 'الثلاثاء'], ['wed', 'الأربعاء'], ['thu', 'الخميس'], ['fri', 'الجمعة'], ['sat', 'السبت']];
const DAY_AR = Object.fromEntries(DAYS);
const UNIS = ['Doha University', 'Qatar University', 'Lusail University', 'LJMU', 'Northumbria University', 'University of Sheffield', 'Other'];
const B_MODES = [['live', 'حضوري'], ['video', 'فيديو'], ['absent', 'غائب']];
const B_HOURS = [1, 1.5, 2, 3];
const hoursAr = h => Number.isInteger(h) ? arCount(h, 'ساعة', 'ساعتان', 'ساعات', 'ساعة', true) : h + ' ساعة';
const studAr = n => arCount(n, 'طالب', 'طالبان', 'طلاب', 'طالبًا');
const dowOf = ymd => DAYS[new Date(ymd + 'T12:00:00Z').getUTCDay()][0];
const dayOf = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('ar-QA-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const slotsAr = g => (g.weekly_slots || []).map(s => `${DAY_AR[s.day] || ''} ${s.time || ''}`.trim()).join('، ');
const ymdQ = ts => new Intl.DateTimeFormat('en-CA', { timeZone: QTZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts));

async function loadBilling() {
  const g = await sb.rpc('billing_groups');
  S.billingOn = !g.error;
  if (!S.billingOn) return;
  const [st, ss, bs, bb] = await Promise.all([
    sb.from('students').select('*').order('full_name').limit(2000),
    sb.from('class_sessions').select('id,title,group_id,starts_at,duration_hours,recorded_only,attendance:session_attendance(mode,price_qar,discount_percent)')
      .not('group_id', 'is', null).is('cancelled_at', null).order('starts_at', { ascending: false }).limit(40),
    sb.rpc('billing_status'), sb.rpc('billing_balances')]);
  S.bGroups = g.data || []; S.bStudents = st.data || []; S.bSessions = ss.data || []; S.bStatus = bs.data || {}; S.bBal = bb.data || [];
  S.bDay = S.bStatus.today ? Math.round((Date.parse(S.bStatus.today) - Date.parse(qToday())) / 864e5) : 0;
  S.bErr = st.error || ss.error || bs.error || bb.error ? 'تعذّر تحميل جزء من الحسابات. يُرجى تحديث الصفحة.' : '';
}
// «النهارده» بتاع الباك إند (بروفة القفل على staging بتقدّمه)؛ الفرق بس اللي بيتحفظ، عشان الصفحة المفتوحة من امبارح
const bToday = () => ymdAdd(qToday(), S.bDay || 0);
async function billingRefresh() { await loadBilling(); render(); }

// ---------------------------------------------------------------- تسجيل حصة
// المبلغ = نفس معادلة billing_save_session (أقرب نصف ريال)
const bRowNet = (r, h) => {
  if (r.mode === 'absent' && !r.charge) return 0;
  return Math.round(Math.round(h * r.rate * 2) / 2 * (100 - (r.discount || 0)) / 100 * 2) / 2;
};
const bRateFor = (r, mode) => mode === 'live' ? r.live_rate : mode === 'video' ? r.video_rate : r.absent_rate;

function bSuggested() {
  const d = dowOf(bToday());
  return S.bGroups.filter(g => g.is_active).flatMap(g => (g.weekly_slots || []).filter(s => s.day === d).map(s => ({ g, time: s.time || '' })))
    .sort((a, b) => a.time.localeCompare(b.time));
}

function accLog() {
  if (S.bs) return bSessionForm();
  const act = S.bGroups.filter(g => g.is_active), sug = bSuggested(), ids = new Set(sug.map(x => x.g.id));
  const done = new Set(S.bSessions.filter(x => ymdQ(x.starts_at) === bToday()).map(x => x.group_id));
  const btn = (g, sub) => `<button class="btn ghost bgrp" data-a="bsnew" data-v="${g.id}"><b><bdi>${esc(g.title)}</bdi></b>
    <span class="mut">${sub}${done.has(g.id) ? ' · <span class="approved">سُجّلت اليوم ✓</span>' : ''}</span></button>`;
  const n = g => studAr(g.members.filter(m => !m.left_on).length);
  return `${bNotice()}<h3>تسجيل حصة</h3>
   ${!act.length ? '<div class="card mut">لا توجد مجموعات بعد. أضف مجموعة من قسم «المجموعات».</div>' : ''}
   ${sug.length ? `<div class="mut">حصص اليوم (${DAY_AR[dowOf(bToday())]})</div><div class="bgrid">${sug.map(x => btn(x.g, `<bdi>${esc(x.time)}</bdi> · ${n(x.g)}`)).join('')}</div>` : ''}
   ${act.length > ids.size ? `<div class="mut" style="margin-top:12px">${sug.length ? 'المجموعات الأخرى' : 'اختر المجموعة'}</div><div class="bgrid">${act.filter(g => !ids.has(g.id)).map(g => btn(g, n(g))).join('')}</div>` : ''}
   <h3>آخر الحصص</h3>
   ${S.bSessions.slice(0, 20).map(x => { const net = (x.attendance || []).reduce((a, r) => a + Number(r.price_qar) * (100 - r.discount_percent) / 100, 0);
    return `<div class="card row"><div><b><bdi>${esc(x.title)}</bdi></b><div class="mut">${dayOf(ymdQ(x.starts_at))} · ${hoursAr(Number(x.duration_hours))}${x.recorded_only ? ' · فيديو فقط' : ''} · ${money(net)}</div></div>
     <button class="btn ghost sm" data-a="bsedit" data-v="${x.id}">تعديل</button></div>`; }).join('') || '<div class="card mut">لا توجد حصص بعد.</div>'}`;
}

function bNotice() {
  const s = S.bStatus || {};
  const due = s.due ? `<div class="card row" style="border-color:var(--amber);align-items:center"><b>حان وقت قفل حساب الشهر.</b>${S.accTab === 'month' && S.tab === 'acc' ? '' : '<button class="btn sm" data-a="gomonth">قفل الشهر</button>'}</div>` : '';
  return due + (S.bErr ? `<div class="card err">${esc(S.bErr)}</div>` : '')
    + (s.start_on > s.today ? `<div class="card mut">تبدأ الحسابات يوم ${dayOf(s.start_on)} <bdi>${s.start_on.slice(0, 4)}</bdi>. يمكن تجهيز المجموعات والطلاب من الآن.</div>` : '');
}

function bSessionForm() {
  const b = S.bs, total = b.rows.reduce((a, r) => a + bRowNet(r, b.hours), 0);
  const cnt = m => b.rows.filter(r => r.mode === m).length, live = !b.recorded && b.delivery !== 'video_only';
  const hrs = B_HOURS.includes(b.hours) ? B_HOURS : [...B_HOURS, b.hours].sort((x, y) => x - y);
  return `<div class="row" style="align-items:center"><h3 style="margin:6px 0"><bdi>${esc(b.title)}</bdi></h3><button class="btn ghost sm" data-a="bsback">رجوع</button></div>
   <div class="card">
    <label for="bs_date">التاريخ</label><input id="bs_date" type="date" value="${b.date}" min="${esc(S.bStatus.start_on || '')}" max="${bToday()}" ${b.busy ? 'disabled' : ''}>
    <label>المدة (بالساعات)</label><div class="chips" style="margin:4px 0 8px">${hrs.map(h => `<button class="${b.hours === h ? 'on' : ''}" data-a="bshours" data-v="${h}" aria-label="${hoursAr(h)}" style="min-width:56px">${h}</button>`).join('')}
      <button data-a="bshoursx" title="مدة أخرى بنصف ساعة حتى 8 ساعات">أخرى…</button></div>
    <div class="chips" style="margin:0">${b.last && !b.edit ? '<button data-a="bslast">مثل آخر حصة</button>' : ''}
     ${b.delivery !== 'video_only' ? `<button class="${b.recorded ? 'on' : ''}" data-a="bsrec" aria-pressed="${!!b.recorded}">تسجيل فيديو فقط (بلا حضور)</button>` : ''}</div></div>
   ${b.suggested_rate != null && Number(b.suggested_rate) !== Number(b.rate) ? `<div class="card mut">سعر المجموعة ${money(b.rate)}، والسعر المقترح حسب عدد الطلاب ${money(b.suggested_rate)}. يمكن تغييره من «المجموعات».</div>` : ''}
   ${b.rows.map(r => `<div class="card brow"><div class="row" style="align-items:center"><b>${esc(r.name)}</b><b class="${bRowNet(r, b.hours) ? '' : 'mut'}">${money(bRowNet(r, b.hours))}</b></div>
     <div class="bctl"><div class="seg" role="group" aria-label="${esc(r.name)}">${B_MODES.filter(([m]) => m !== 'live' || live).map(([m, t]) =>
      `<button class="${r.mode === m ? 'on' : ''}" aria-pressed="${r.mode === m}" data-a="bsmode" data-v="${r.student_id}|${m}">${t}</button>`).join('')}</div>
      ${r.mode === 'absent' ? `<label class="bchk"><input type="checkbox" data-bcharge="${r.student_id}" ${r.charge ? 'checked' : ''}> تُحسب عليه</label>` : ''}
      ${r.mode !== 'absent' || r.charge ? `<label class="brate">السعر <input type="number" inputmode="decimal" min="0" step="0.5" data-brate="${r.student_id}" value="${esc(r.rate)}"></label>` : ''}
      ${r.mode !== 'absent' || r.charge ? `<label class="brate">الخصم % <input type="number" inputmode="numeric" min="0" max="100" step="1" data-bdisc="${r.student_id}" value="${esc(r.discount || 0)}" style="width:64px"></label>` : ''}</div></div>`).join('') || '<div class="card mut">لا يوجد طلاب في هذه المجموعة. أضفهم من «المجموعات».</div>'}
   ${b.edit ? '<div class="acts" style="margin-bottom:12px"><button class="btn bad sm" data-a="bscancel">إلغاء الحصة</button></div>' : ''}
   <div class="bsave"><div><b>${money(total)}</b><div class="mut">حضوري ${cnt('live')} · فيديو ${cnt('video')} · غائب ${cnt('absent')}</div></div>
    <button class="btn" data-a="bssave" ${b.busy || !b.rows.length ? 'disabled' : ''}>${b.busy ? 'جارٍ الحفظ…' : b.edit ? 'حفظ التعديل' : 'حفظ الحصة'}</button></div>`;
}

const bRosterRow = (r, rec) => {
  const mode = rec && r.mode === 'live' ? 'absent' : r.mode;
  return { ...r, mode, charge: false, discount: 0, rate: Number(bRateFor(r, mode)) };
};
async function bOpen(gid, date, edit) {
  const ro = await ok(sb.rpc('billing_roster', { p_group: gid, p_on: date }));
  const b = { id: edit ? edit.id : crypto.randomUUID(), edit: !!edit, gid, title: ro.title, delivery: ro.delivery, rate: ro.rate, suggested_rate: ro.suggested_rate,
    last: ro.last, date, hours: edit ? Number(edit.duration_hours) : 1, recorded: !!edit?.recorded_only };
  b.rows = ro.rows.map(r => bRosterRow(r, b.recorded));
  if (edit) {
    const at = await ok(sb.from('session_attendance').select('student_id,mode,rate_per_hour,price_qar,discount_percent').eq('session_id', edit.id));
    const g = S.bGroups.find(x => x.id === gid);
    for (const r of b.rows) if (!at.some(a => a.student_id === r.student_id)) { r.mode = 'absent'; r.rate = Number(r.absent_rate); }
    for (const a of at) {
      let r = b.rows.find(x => x.student_id === a.student_id);
      if (!r) {                                     // خرج من المجموعة بعد الحصة: يفضل في تعديلها
        const rt = Number(a.rate_per_hour);
        r = { student_id: a.student_id, name: S.bStudents.find(s => s.id === a.student_id)?.full_name || g?.members.find(m => m.student_id === a.student_id)?.name || '—', live_rate: rt, video_rate: rt, absent_rate: rt };
        b.rows.push(r);
      }
      Object.assign(r, { mode: a.mode, rate: Number(a.rate_per_hour), discount: a.discount_percent, charge: a.mode === 'absent' && Number(a.price_qar) > 0 });
    }
  }
  return b;
}
const bRow = id => S.bs?.rows.find(r => r.student_id === id);

// ---------------------------------------------------------------- المجموعات
function accGroups() {
  return `${bNotice()}<div class="row"><h3 style="margin:0 0 10px">المجموعات (${S.bGroups.filter(g => g.is_active).length})</h3><button class="btn sm" data-a="bgadd">مجموعة جديدة</button></div>
  ${S.bGroups.map(g => { const ms = g.members.filter(m => !m.left_on), sg = g.suggested_rate, lv = ms.filter(m => m.attend_mode === 'live').length;
    return `<div class="card" ${g.is_active ? '' : 'style="opacity:.6"'}><div class="row"><div><b><bdi>${esc(g.title)}</bdi></b>${g.is_active ? '' : ' <span class="pill pending">متوقفة</span>'}
     <div class="mut">${[g.university, g.professor, g.section].filter(Boolean).map(x => `<bdi>${esc(x)}</bdi>`).join(' · ')}</div>
     <div class="mut">${g.delivery === 'video_only' ? 'فيديو فقط' : 'حضوري'} · ${studAr(ms.length)}${slotsAr(g) ? ' · ' + esc(slotsAr(g)) : ''}</div></div>
     <div style="text-align:end;flex:none"><b>${money(g.default_rate_per_hour)}</b><div class="mut">للساعة</div></div></div>
     ${g.is_active && sg != null && Number(sg) !== Number(g.default_rate_per_hour) ? `<div class="acts"><span class="pending">السعر المقترح ${money(sg)}</span><button class="btn ghost sm" data-a="bgrate" data-v="${g.id}">اعتماد للحصص القادمة</button></div>` : ''}
     ${g.is_active && sg == null && lv === 1 ? '<div class="pending mut">لا يمكن اقتراح سعر الفردي قبل كتابة جامعة الطالب.</div>' : ''}
     <div class="acts"><button class="btn ghost sm" data-a="bgmem" data-v="${g.id}">الأعضاء</button><button class="btn ghost sm" data-a="bgedit" data-v="${g.id}">تعديل</button></div></div>`; }).join('') || '<div class="card mut">لا توجد مجموعات بعد.</div>'}`;
}
function bGroupFields(g) {
  const sl = g.weekly_slots || [], days = [['', 'بلا'], ...DAYS];
  return [{ k: 'title', l: 'اسم المجموعة (مثل Heat Transfer (B) 1)', r: 1, d: g.title || '' },
    { k: 'delivery', l: 'النوع', o: [['live', 'حضوري'], ['video_only', 'فيديو فقط']], d: g.delivery || 'live' },
    { k: 'rate', l: 'سعر الساعة للطالب', t: 'number', r: 1, min: 0, d: g.default_rate_per_hour ?? 150 },
    { k: 'uni', l: 'الجامعة (اختياري)', o: bUniOpts(g.university), d: g.university || '' },
    { k: 'prof', l: 'الدكتور (اختياري)', d: g.professor || '' }, { k: 'section', l: 'الشعبة (اختياري)', d: g.section || '' },
    { k: 'course', l: 'المادة في التطبيق (اختياري)', o: [['', 'بلا'], ...S.courses.map(c => [c.id, c.title_en || c.title_ar])], d: g.course_id || '' },
    ...[0, 1, 2].flatMap(i => [{ k: 'd' + i, l: `الموعد الأسبوعي ${i + 1}: اليوم`, o: days, d: sl[i]?.day || '' }, { k: 't' + i, l: `الموعد الأسبوعي ${i + 1}: الساعة`, t: 'time', d: sl[i]?.time || '' }]),
    { k: 'active', l: 'الحالة', o: [['1', 'نشطة'], ['0', 'متوقفة']], d: g.is_active === false ? '0' : '1' }];
}
const bUniOpts = cur => [['', 'غير محددة'], ...(cur && !UNIS.includes(cur) ? [cur, ...UNIS] : UNIS).map(x => [x, x])];
function bGroupRow(v, g) {
  const rate = Number(v.rate); if (v.rate === '' || !(rate >= 0)) throw new Error('يُرجى إدخال سعر صحيح.');
  if (!v.title.trim()) throw new Error('يُرجى كتابة اسم المجموعة.');
  return { title: v.title.trim(), delivery: v.delivery, default_rate_per_hour: rate, university: v.uni || null, professor: v.prof.trim() || null,
    section: v.section.trim() || null, course_id: v.course || null, is_active: v.active === '1',
    weekly_slots: [0, 1, 2].filter(i => v['d' + i]).map(i => ({ day: v['d' + i], time: v['t' + i] || '' })).concat((g?.weekly_slots || []).slice(3)) };
}

function bMembersModal(gid, q = '') {
  const g = S.bGroups.find(x => x.id === gid); if (!g) return;
  S.bgm = gid;
  const act = g.members.filter(m => !m.left_on), t = q.trim().toLowerCase(), inn = new Set(act.map(m => m.student_id));
  const hits = t ? S.bStudents.filter(s => s.is_active && !inn.has(s.id) && (s.full_name + ' ' + (s.phone || '')).toLowerCase().includes(t)).slice(0, 6) : [];
  openModal(`<h3 style="margin-top:0">أعضاء <bdi>${esc(g.title)}</bdi></h3>
   ${act.map(m => `<div style="border-bottom:1px solid var(--line);padding:8px 0"><div class="row" style="align-items:center"><b>${esc(m.name)}</b><button class="btn bad sm" data-a="bmout" data-v="${m.student_id}">إخراج</button></div>
     <div class="bctl">${g.delivery === 'video_only' ? '<span class="mut">فيديو</span>' : `<div class="seg" role="group">${B_MODES.slice(0, 2).map(([k, l]) => `<button class="${m.attend_mode === k ? 'on' : ''}" aria-pressed="${m.attend_mode === k}" data-a="bmmode" data-v="${m.student_id}|${k}">${l}</button>`).join('')}</div>`}
     <label class="brate">سعر خاص <input type="number" min="0" step="0.5" inputmode="decimal" placeholder="—" data-bover="${m.student_id}" value="${esc(m.rate_override ?? '')}"></label></div></div>`).join('') || '<div class="mut">لا يوجد أعضاء.</div>'}
   <label style="margin-top:12px;display:block">إضافة طالب</label><input id="bm_q" placeholder="اكتب الاسم" value="${esc(q)}" autocomplete="off">
   <div class="acts" style="margin-top:0">${hits.map(s => `<button class="btn ghost sm" data-a="bmadd" data-v="${s.id}">${esc(s.full_name)}</button>`).join('')}
   ${t.length > 1 ? '<button class="btn sm" data-a="bmnew">طالب جديد بهذا الاسم</button>' : ''}</div>
   <div class="acts"><button class="btn ghost" data-a="close">تم</button></div>`);
}
async function bMemberDo(p, msg, q) {
  try { await ok(p); await loadBilling(); render(); bMembersModal(S.bgm, q); if (msg) toast(msg); } catch (e) { toast(lerr(e.message)); }
}

// ---------------------------------------------------------------- سجل الطلاب
function accStudents() {
  const t = (S.bq || '').trim().toLowerCase(), act = S.bStudents.filter(s => s.is_active);
  const miss = act.filter(s => !s.phone || !s.university);
  const list = S.bStudents.filter(s => (!t || (s.full_name + ' ' + (s.phone || '') + ' ' + (s.university || '')).toLowerCase().includes(t)) && (!S.bMiss || miss.includes(s)));
  const gs = id => S.bGroups.filter(g => g.members.some(m => m.student_id === id && !m.left_on)).map(g => g.title);
  return `${bNotice()}<div class="row"><h3 style="margin:0 0 10px">سجل الطلاب (${act.length})</h3><button class="btn sm" data-a="bsadd">طالب جديد</button></div>
   <input id="bst_q" placeholder="البحث بالاسم أو الهاتف أو الجامعة" value="${esc(S.bq || '')}">
   <div class="chips"><button class="${S.bMiss ? 'on' : ''}" data-a="bmiss">بيانات ناقصة (${miss.length})</button></div>
   ${list.map(s => `<div class="card row" ${s.is_active ? '' : 'style="opacity:.6"'}><div><b>${esc(s.full_name)}</b>
     <div class="mut">${s.phone ? `<bdi dir="ltr">${esc(s.phone)}</bdi>` : '<span class="pending">بلا هاتف</span>'} · ${s.university ? `<bdi>${esc(s.university)}</bdi>` : '<span class="pending">بلا جامعة</span>'}</div>
     <div class="mut">${gs(s.id).map(x => `<bdi>${esc(x)}</bdi>`).join('، ') || 'ليس في أي مجموعة'}</div></div>
     <button class="btn ghost sm" data-a="bstu" data-v="${s.id}">فتح</button></div>`).join('') || '<div class="card mut">لا يوجد طلاب.</div>'}`;
}
const bStudFields = s => [{ k: 'name', l: 'الاسم', r: 1, d: s.full_name || '' }, { k: 'phone', l: 'الهاتف (واتساب)', t: 'tel', d: s.phone || '' },
  { k: 'uni', l: 'الجامعة', o: bUniOpts(s.university), d: s.university || '' }, { k: 'notes', l: 'ملاحظات (اختيارية)', d: s.notes || '' },
  ...(s.id ? [{ k: 'active', l: 'الحالة', o: [['1', 'نشط'], ['0', 'متوقف']], d: s.is_active ? '1' : '0' }] : [])];
const bStudRow = v => ({ full_name: v.name.trim(), phone: v.phone.trim() || null, university: v.uni || null, notes: v.notes.trim() || null, ...(v.active ? { is_active: v.active === '1' } : {}) });
// اسم قريب من اسم موجود (همزات، ة/ه، مسافات «عبد العزيز»): تنبيه قبل إضافة مكرر
const bNorm = s => s.replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ\s]/g, '').toLowerCase();
const bDupOk = name => { const d = S.bStudents.find(s => bNorm(s.full_name) === bNorm(name)); return !d || confirm(`يوجد طالب باسم «${d.full_name}». هل تريد إضافة طالب آخر بهذا الاسم؟`); };
async function bAddStudent(row) {
  const r = await sb.from('students').insert(row).select('id').single();
  if (r.error) throw new Error(lerr(r.error.message));
  return r.data.id;
}

Object.assign(A, {
  async bsnew(gid) { try { S.bs = await bOpen(gid, bToday()); render(); window.scrollTo(0, 0); } catch (e) { toast(lerr(e.message)); } },
  async bsedit(id) {
    const x = S.bSessions.find(s => s.id === id); if (!x) return;
    try { S.bs = await bOpen(x.group_id, ymdQ(x.starts_at), x); render(); window.scrollTo(0, 0); } catch (e) { toast(lerr(e.message)); }
  },
  bsback() { if (S.bs?.busy) return; S.bs = null; render(); },
  bshours(h) { if (S.bs.busy) return; S.bs.hours = Number(h); render(); },
  bshoursx() {
    if (S.bs.busy) return;
    const v = prompt('المدة بالساعات (بنصف ساعة، من 0.5 إلى 8)، مثل 2.5:', String(S.bs.hours || ''));
    if (v == null) return;
    const h = Number(String(v).replace(',', '.').trim());
    if (!(h > 0) || h > 8 || h * 2 !== Math.trunc(h * 2)) return toast('المدة يجب أن تكون بنصف ساعة، من 0.5 إلى 8 ساعات.');
    S.bs.hours = h; render();
  },
  bsrec() {
    const b = S.bs; if (b.busy) return; b.recorded = !b.recorded;
    for (const r of b.rows) {
      if (b.recorded && r.mode === 'live') { r.was = { mode: r.mode, rate: r.rate }; r.mode = 'absent'; r.charge = false; r.rate = Number(r.absent_rate); }
      else if (!b.recorded && r.was) { Object.assign(r, r.was); delete r.was; }
    }
    render();
  },
  bslast() {
    const b = S.bs; if (b.busy) return; b.hours = Number(b.last.hours); b.recorded = b.last.recorded_only;
    for (const r of b.rows) if (r.last_mode) { r.mode = r.last_mode; r.charge = r.last_mode === 'absent' && !!r.last_charged; r.rate = Number(bRateFor(r, r.mode)); r.discount = Number(r.last_discount) || 0; }
      else if (b.recorded && r.mode === 'live') { r.mode = 'absent'; r.rate = Number(r.absent_rate); }
    render(); toast('طُبّقت بيانات آخر حصة. يُرجى المراجعة ثم الحفظ.');
  },
  bsmode(v) { const [id, m] = v.split('|'), r = bRow(id); if (!r || S.bs.busy || r.mode === m) return; r.mode = m; r.charge = false; r.rate = Number(bRateFor(r, m)); delete r.was; render(); },
  async bssave(_, same) {
    const b = S.bs; if (!b || b.busy) return;
    if (b.rows.some(r => !(r.rate >= 0) || r.rate === '')) return toast('يُرجى إدخال سعر صحيح لكل طالب.');
    b.busy = true; render();
    let r;
    try {
      r = await sb.rpc('billing_save_session', { p_session: b.id, p_group: b.gid, p_date: b.date, p_hours: b.hours, p_recorded_only: b.recorded, p_allow_same_day: same === true,
        p_rows: b.rows.map(x => ({ student_id: x.student_id, mode: x.mode, rate: x.rate, discount: x.discount || 0, charge: !!x.charge })) });
    } catch (e) { r = { error: { message: 'network' } }; }
    b.busy = false;
    if (r.error) {
      render(); const m = r.error.message || '';
      if (m.includes('same_day_exists')) { if (confirm('توجد حصة أخرى لهذه المجموعة في اليوم نفسه. هل تريد تسجيل حصة إضافية؟')) return A.bssave(null, true); return; }
      if (/network|fetch|load failed/i.test(m)) return toast('لم يتأكد الحفظ. اضغط «حفظ» مرة أخرى، ولن تتكرر الحصة.');
      return toast(lerr(m));
    }
    S.bs = null; await billingRefresh(); window.scrollTo(0, 0);
    toast(`تم الحفظ: ${money(r.data.total)} على ${studAr(r.data.charged_students)}.`);
  },
  async bscancel() {
    const why = prompt('سبب إلغاء الحصة:', ''); if (why === null) return;
    if (!why.trim()) return toast('يُرجى كتابة السبب.');
    try { await ok(sb.rpc('billing_cancel_session', { p_session: S.bs.id, p_reason: why.trim() })); S.bs = null; await billingRefresh(); toast('أُلغيت الحصة وعُكست مبالغها.'); }
    catch (e) { toast(lerr(e.message)); }
  },
  bgadd() { formModal('مجموعة جديدة', bGroupFields({}), 'إضافة', async v => { const r = bGroupRow(v); await ok(sb.from('class_groups').insert(r)); await billingRefresh(); toast('تمت الإضافة. أضف الأعضاء الآن.'); }); },
  bgedit(id) { const g = S.bGroups.find(x => x.id === id); formModal('تعديل المجموعة', bGroupFields(g), 'حفظ', async v => { await ok(sb.from('class_groups').update(bGroupRow(v, g)).eq('id', id)); await billingRefresh(); toast('تم الحفظ'); }); },
  async bgrate(id) {
    const g = S.bGroups.find(x => x.id === id);
    if (!confirm(`تغيير سعر الساعة من ${money(g.default_rate_per_hour)} إلى ${money(g.suggested_rate)}؟ لا تتغيّر الحصص المسجّلة.`)) return;
    try { await ok(sb.from('class_groups').update({ default_rate_per_hour: g.suggested_rate }).eq('id', id)); await billingRefresh(); toast('تم تغيير السعر'); } catch (e) { toast(lerr(e.message)); }
  },
  bgmem(id) { bMembersModal(id); },
  bmadd(sid) {
    const g = S.bGroups.find(x => x.id === S.bgm);
    return bMemberDo(sb.from('group_members').upsert({ group_id: S.bgm, student_id: sid, attend_mode: g.delivery === 'video_only' ? 'video' : 'live', left_on: null }), 'تمت إضافة العضو');
  },
  async bmnew() {
    const name = $('#bm_q').value.trim(); if (!name || !bDupOk(name)) return;
    try { const id = await bAddStudent({ full_name: name }); await loadBilling(); await A.bmadd(id); } catch (e) { toast(lerr(e.message)); }
  },
  bmmode(v) { const [sid, m] = v.split('|'); return bMemberDo(sb.from('group_members').update({ attend_mode: m }).eq('group_id', S.bgm).eq('student_id', sid)); },
  async bmout(sid) {
    const g = S.bGroups.find(x => x.id === S.bgm), m = g.members.find(x => x.student_id === sid);
    if (!confirm(`إخراج ${m.name} من المجموعة؟ تبقى حصصه السابقة وحسابه كما هي.`)) return;
    const at = await sb.from('session_attendance').select('id,s:class_sessions!inner(group_id)').eq('student_id', sid).eq('s.group_id', S.bgm).limit(1);
    if (at.error) return toast(emsg(at.error.message));
    const w = sb.from('group_members'), yest = ymdAdd(bToday(), -1);
    // له حصص = يفضل مسجّل بتاريخ خروج (عشان حصصه القديمة تتعدّل)، من غير حصص = يتشال خالص
    return bMemberDo((at.data.length ? w.update({ left_on: yest, joined_on: m.joined_on && m.joined_on > yest ? yest : m.joined_on }) : w.delete()).eq('group_id', S.bgm).eq('student_id', sid), 'تم إخراج العضو');
  },
  bmiss() { S.bMiss = !S.bMiss; render(); },
  bsadd() { formModal('طالب جديد', bStudFields({}), 'إضافة', async v => { if (!bDupOk(v.name)) throw new Error('لم تتم الإضافة.'); await bAddStudent(bStudRow(v)); await billingRefresh(); toast('تمت الإضافة'); }); },
  bsted(id) { const s = S.bStudents.find(x => x.id === id); formModal('تعديل الطالب', bStudFields(s), 'حفظ', async v => {
    const r = await sb.from('students').update(bStudRow(v)).eq('id', id); if (r.error) throw new Error(lerr(r.error.message)); await bAfter(); toast('تم الحفظ'); }); },
  gomonth() { S.tab = 'acc'; return A.acctab('month'); },
});

document.addEventListener('change', async e => {
  const d = e.target.dataset || {}, b = S.bs;
  if (d.bcharge && bRow(d.bcharge)) { bRow(d.bcharge).charge = e.target.checked; render(); }
  else if (d.brate && bRow(d.brate)) { bRow(d.brate).rate = e.target.value === '' ? '' : Number(e.target.value); render(); }
  else if (d.bdisc && bRow(d.bdisc)) {
    const v = e.target.value === '' ? 0 : Number(e.target.value);
    if (!Number.isInteger(v) || v < 0 || v > 100) { toast('الخصم نسبة صحيحة من 0 إلى 100.'); e.target.value = bRow(d.bdisc).discount || 0; return; }
    bRow(d.bdisc).discount = v; render();
  }
  else if (d.bover) {
    const v = e.target.value.trim(); if (v !== '' && !(Number(v) >= 0)) return toast('يُرجى إدخال سعر صحيح.');
    bMemberDo(sb.from('group_members').update({ rate_per_hour_override: v === '' ? null : Number(v) }).eq('group_id', S.bgm).eq('student_id', d.bover), 'تم حفظ السعر');
  } else if (e.target.id === 'bs_date' && b && e.target.value) {
    // أعضاء المجموعة بيختلفوا بالتاريخ: نجيب القايمة تاني ونسيب اللي اتعلّم عليه
    const date = e.target.value; b.busy = true; b.date = date; render();
    try {
      const ro = await ok(sb.rpc('billing_roster', { p_group: b.gid, p_on: date }));
      const keep = b.edit ? b.rows : b.rows.filter(r => ro.rows.some(x => x.student_id === r.student_id));
      b.rows = [...keep, ...ro.rows.filter(x => !keep.some(r => r.student_id === x.student_id)).map(x => bRosterRow(x, b.recorded))];
    } catch (x) { toast(lerr(x.message)); }
    b.busy = false; render();
  }
});
document.addEventListener('input', e => {
  const id = e.target.id; if (id !== 'bm_q' && id !== 'bst_q') return;
  const v = e.target.value, pos = e.target.selectionStart;
  if (id === 'bm_q') bMembersModal(S.bgm, v); else { S.bq = v; render(); }
  const n = $('#' + id); n.focus(); n.setSelectionRange(pos, pos);
});
