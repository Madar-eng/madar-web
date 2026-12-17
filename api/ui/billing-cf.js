// التشغيل على Cloudflare: 5 أقسام (اليوم، المجموعات، الطلاب، المحتوى، الفلوس) و«المزيد»، وجوه كل قسم تابات صغيرة.
// على الموبايل الشريط اللي تحت فيه 5 بس (اليوم، المجموعات، الطلاب، المحتوى، المزيد)، و«الفلوس» جوه «المزيد».
// الدعم والأجهزة لسه على Supabase (لوحة madareng.net/admin)، فـ«المزيد» فيه رابطها.
const SECS = [['today', 'اليوم'], ['groups', 'المجموعات'], ['students', 'الطلاب'], ['content', 'المحتوى'], ['money', 'الفلوس'], ['more', 'المزيد']];
const SUBS = {
  today: [['today', 'اليوم'], ['sched', 'الجدول'], ['log', 'تسجيل حصة']],
  groups: [['groups', 'المجموعات']],
  content: [['content', 'المحتوى']],
  students: [['bstudents', 'سجل الطلاب'], ['quick', 'تسجيل سريع']],
  money: [['balances', 'المستحقات'], ['payments', 'الدفعات'], ['month', 'قفل الشهر'], ['revenue', 'الإيراد']],
  more: [['more', 'المزيد']],
};
const secOf = tab => (SECS.find(([k]) => SUBS[k].some(([t]) => t === tab)) || SECS[0])[0];
accView = function () {
  const body = { today: accToday, sched: accSched, log: accLog, quick: accQuick, groups: accGroups, bstudents: accStudents, month: accMonth,
    balances: accGroupBalances, payments: accPayments, revenue: accRevenue, more: accMore, content: accContent }[S.accTab] || accToday;
  if (S.bstu) return accStudentPage();
  if (S.bgp && S.accTab === 'groups') return accGroupPage();
  if (S.bs && S.accTab === 'log') return body();
  const sec = secOf(S.accTab), subs = SUBS[sec];
  return `<h2>${SECS.find(([k]) => k === sec)[1]}</h2>${subs.length > 1 ? `<div class="acts" style="margin:0 0 12px">${subs.map(([k, t]) =>
    `<button class="btn ${S.accTab === k ? '' : 'ghost'} sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div>` : ''}${body()}`;
};
// ---------------------------------------------------------------- اليوم: حصص النهارده، واللي فات، وأرقام الشهر
const loadBillingBase = loadBilling;
// مواد Cloudflare لقائمة «المادة في التطبيق» في فورم المجموعة (كانت بتيجي من Supabase فبتطلع فاضية)
// (تحميل Supabase القديم بيكتب فوقها [] فالقائمة بتتقرا من نسختنا بس)
let bCourses = [];
Object.defineProperty(S, 'courses', { get: () => bCourses, set: () => {}, configurable: true });
async function bCoursesLoad() { try { const r = await sb.rpc('content_courses'); if (r.error) return; const l = r.data; bCourses = (l || []).map(c => ({ id: c.id, title_en: (c.code ? c.code + ' · ' : '') + c.title, title_ar: c.title_ar })); } catch { } }
loadBilling = async function () { await Promise.all([loadBillingBase(), bCoursesLoad()]); S.dash = null; S.sch = null; S.pay = null; S.revD = null; if (S.bgp) { try { S.bgp = await bGroupLoad(S.bgp.id); } catch { S.bgp = null; } } };
// «لم تُعقد»: بتتشال من القايمة على المتصفح ده (مش في الحسابات)
const dSkips = () => { try { return JSON.parse(localStorage.getItem('madar_dash_skip') || '{}'); } catch { return {}; } };
async function dashLoad() {
  if (S.dashBusy) return; S.dashBusy = true;
  try { const r = await sb.rpc('dashboard'); if (r.error) throw new Error(r.error.message); const k = dSkips(); S.dash = r.data; S.dash.missed = S.dash.missed.filter(x => !k[x.group_id + '|' + x.date]); S.dashErr = null; }
  catch (e) { S.dashErr = lerr(e.message); }
  S.dashBusy = false; if (S.accTab === 'today' && !S.bs && !S.bstu) render();
}
const dDay = x => { try { return new Date(x + 'T12:00:00').toLocaleDateString('ar', { weekday: 'long', day: 'numeric', month: 'long' }); } catch { return x; } };
const dShort = x => { try { return new Date(x + 'T12:00:00').toLocaleDateString('ar', { day: 'numeric', month: 'short' }); } catch { return x; } };
const dTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
// رسم أعمدة لسلسلة واحدة: لون واحد، والقيمة فوق كل عمود، والتفاصيل عند المرور أو اللمس
function dBars(items, fmt) {
  if (!items.length) return '<div class="mut">لا توجد بيانات بعد.</div>';
  const max = Math.max(1, ...items.map(i => i.v)), W = 100 / items.length;
  return `<div class="dbars" role="img" aria-label="${esc(items.map(i => i.label + ': ' + fmt(i.v)).join('، '))}">${items.map(i =>
    `<div class="dbar" style="width:${W}%" tabindex="0" data-tip="${esc(i.tip || (i.label + ': ' + fmt(i.v)))}"><div class="dval">${i.v ? esc(fmt(i.v)) : ''}</div>
      <div class="dcol" style="height:${Math.max(i.v ? 3 : 0, Math.round(i.v / max * 100))}%"></div><div class="dlab">${esc(i.label)}</div></div>`).join('')}</div>`;
}
function accToday() {
  const D = S.dash;
  if (!D) { if (!S.dashErr) dashLoad(); return `${bNotice()}<div class="card mut">${S.dashErr ? esc(S.dashErr) : 'جارٍ التحميل…'}</div>`; }
  const T = D.totals, rec = x => `<button class="btn sm" data-a="dashrec" data-v="${x.group_id}|${x.date}">سجّل الحصة</button>`;
  const billed = T ? T.opening + T.charges + T.adjustments : 0, pct = billed > 0 ? Math.min(100, Math.round(T.payments / billed * 100)) : 0;
  const waiting = [];
  if (D.period && D.period.can_close) waiting.push(`<div class="card row" style="align-items:center"><div><b>حان قفل ${esc(D.period.label)}</b><div class="mut">راجع الكشوف ثم اقفل الشهر.</div></div><button class="btn sm" data-a="acctab" data-v="month">قفل الشهر</button></div>`);
  else if (D.period && D.period.days_left <= 3) waiting.push(`<div class="card row"><div><b>يُقفل ${esc(D.period.label)} يوم ${esc(dDay(D.period.ends_on))}</b><div class="mut">بعد ${esc(arCount(D.period.days_left, 'يوم', 'يومين', 'أيام', 'يومًا'))}.</div></div></div>`);
  if (D.last_closed && D.last_closed.unsent) waiting.push(`<div class="card row" style="align-items:center"><div><b>كشوف ${esc(D.last_closed.label)} لم تُرسل بعد</b><div class="mut">${esc(studAr(D.last_closed.unsent))} عليهم مبالغ.</div></div><button class="btn ghost sm" data-a="acctab" data-v="month">إرسال</button></div>`);
  return `${bNotice()}
  <h3 style="margin:4px 0 8px">${esc(dDay(D.today))}</h3>
  ${waiting.join('')}
  <div class="card"><b>حصص اليوم</b>
   ${D.before_start ? '<div class="mut">تبدأ الحسابات يوم ' + esc(dDay(D.start_on)) + '.</div>' : D.today_sessions.length ? D.today_sessions.map(x => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:8px 0">
     <div><b><bdi>${esc(x.title)}</bdi></b><div class="mut">${esc(dTime(x.time))}</div></div>${x.recorded ? '<span class="ok">✓ سُجّلت</span>' : rec(x)}</div>`).join('')
     : '<div class="mut">لا توجد حصص في المواعيد الأسبوعية اليوم. أضف المواعيد من صفحة المجموعة.</div>'}</div>
  ${D.missed.length ? `<div class="card"><b>حصص فاتت ولم تُسجّل (${D.missed.length})</b>${D.missed.map(x => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:8px 0">
     <div><b><bdi>${esc(x.title)}</bdi></b><div class="mut">${esc(dDay(x.date))} ${esc(dTime(x.time))}</div></div>
     <div class="acts" style="margin:0">${rec(x)}<button class="btn ghost sm" data-a="dashskip" data-v="${x.group_id}|${x.date}">لم تُعقد</button></div></div>`).join('')}</div>` : ''}
  ${T ? `<h3 style="margin:16px 0 8px">${esc(D.period.label)} <span class="mut" style="font-weight:400">(${esc(dShort(D.period.starts_on))} – ${esc(dShort(D.period.ends_on))})</span></h3>
  <div class="dtiles">
   <div class="card"><div class="mut">المطلوب حتى الآن</div><div class="dnum">${money(T.closing)}</div><div class="mut">${esc(studAr(D.students_billed))}</div></div>
   <div class="card"><div class="mut">المحصّل هذا الشهر</div><div class="dnum">${money(T.payments)}</div><div class="mut">من ${money(billed)}</div></div>
   <div class="card"><div class="mut">عليهم مبالغ</div><div class="dnum">${money(D.debt_total)}</div><div class="mut">${esc(studAr(D.debtors_count))}</div></div>
  </div>
  <div class="card"><div class="row"><b>المحصّل من المطلوب</b><b>${pct}%</b></div>
   <div class="dmeter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="المحصّل من المطلوب"><div style="width:${pct}%"></div></div>
   <div class="mut">${money(T.payments)} من ${money(billed)} (الباقي من قبل ${money(T.opening)} + الحصص ${money(T.charges)} + التسويات ${money(T.adjustments)})</div></div>
  <div class="card"><b>ساعات الحصص كل أسبوع</b>
   ${dBars(D.weeks.map(w => ({ label: dShort(w.from), v: w.hours, tip: `${dShort(w.from)} – ${dShort(w.to)}: ${w.hours} ساعة في ${arCount(w.sessions, 'حصة', 'حصتان', 'حصص', 'حصة', true)}` })), v => String(v))}</div>` : ''}
  ${D.debtors.length ? `<div class="card"><b>الأكثر مبالغ</b>${D.debtors.map(b => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:8px 0;cursor:pointer" data-a="bstu" data-v="${b.student_id}">
     <span>${esc(b.name)}${b.overdue ? ' <span class="pill pending">متأخر</span>' : ''}</span><b>${money(b.balance)}</b></div>`).join('')}
     ${D.debtors_count > 5 ? '<div class="acts"><button class="btn ghost sm" data-a="acctab" data-v="balances">كل المستحقات</button></div>' : ''}</div>` : ''}
  ${D.attendance.length ? `<div class="card"><b>الحضور في آخر 7 أيام</b><table class="dtab"><thead><tr><th>المجموعة</th><th>حضوري</th><th>فيديو</th><th>غياب</th></tr></thead><tbody>
     ${D.attendance.map(a => `<tr><td><bdi>${esc(a.title)}</bdi></td><td>${a.live}</td><td>${a.video}</td><td>${a.absent}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${D.months.length ? `<div class="card"><b>المحصّل كل شهر</b>${dBars(D.months.map(x => ({ label: x.label.split(' ')[0], v: x.paid, tip: `${x.label}: المحصّل ${money(x.paid)} من ${money(x.billed)}` })), v => Number(v).toLocaleString('en'))}</div>` : ''}
  <div class="acts"><button class="btn ghost sm" data-a="dashreload">تحديث</button></div>`;
}
Object.assign(A, {
  async dashrec(v) { const [g, d] = v.split('|'); try { S.bs = await bOpen(g, d); S.accTab = 'log'; render(); window.scrollTo(0, 0); } catch (e) { toast(lerr(e.message)); } },
  dashskip(v) { const k = dSkips(); k[v] = 1; localStorage.setItem('madar_dash_skip', JSON.stringify(k)); S.dash.missed = S.dash.missed.filter(x => !k[x.group_id + '|' + x.date]); render(); },
  dashreload() { S.dash = null; render(); },
});
document.head.insertAdjacentHTML('beforeend', `<style>
.dtiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.dtiles .card{margin:0}
.dnum{font-size:1.5rem;font-weight:700;font-variant-numeric:tabular-nums;margin:2px 0}
.dmeter{height:10px;border-radius:5px;background:var(--grid);margin:10px 0 6px;overflow:hidden}.dmeter div{height:100%;background:var(--blue);border-radius:5px}
.dbars{display:flex;align-items:flex-end;height:170px;gap:0;margin-top:10px;direction:ltr}
.dbar{height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;padding:0 4px;box-sizing:border-box;position:relative;outline:none}
.dcol{width:100%;max-width:44px;background:var(--blue);border-radius:4px 4px 0 0}.dbar:hover .dcol,.dbar:focus .dcol{opacity:.8}
.dval{font-size:.8rem;color:var(--ink);font-variant-numeric:tabular-nums;margin-bottom:3px}.dlab{font-size:.75rem;color:var(--mut);margin-top:4px;white-space:nowrap;border-top:1px solid var(--line);width:100%;text-align:center;padding-top:3px}
.dbar:hover::after,.dbar:focus::after{content:attr(data-tip);position:absolute;bottom:100%;background:var(--ink);color:var(--paper);font-size:.75rem;padding:4px 8px;border-radius:6px;white-space:nowrap;z-index:2;direction:rtl}
.dtab{width:100%;border-collapse:collapse;margin-top:8px;font-variant-numeric:tabular-nums}.dtab th,.dtab td{text-align:start;padding:6px 4px;border-top:1px solid var(--line)}.dtab th{color:var(--mut);font-weight:500}
</style>`);

// ---------------------------------------------------------------- الجدول: الأسبوع من المواعيد، والتنبيهات، ورابط التقويم
const pTime = m => dTime(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
async function schedLoad() {
  if (S.schBusy) return; S.schBusy = true;
  try {
    const [a, b] = await Promise.all([sb.rpc('schedule', { p_from: S.schFrom || null }), sb.rpc('calendar_info')]);
    if (a.error) throw new Error(a.error.message); if (b.error) throw new Error(b.error.message);
    S.sch = a.data; S.calUrl = b.data.url; S.schErr = null;
  } catch (e) { S.schErr = lerr(e.message); }
  S.schBusy = false; if (S.accTab === 'sched' && !S.bs && !S.bstu) render();
}
function accSched() {
  const D = S.sch;
  if (!D) { if (!S.schErr) schedLoad(); return `${bNotice()}<div class="card mut">${S.schErr ? esc(S.schErr) : 'جارٍ التحميل…'}</div>`; }
  const empty = D.days.every(d => !d.sessions.length);
  return `${bNotice()}<div class="row" style="align-items:center"><h3 style="margin:4px 0 8px">جدول الأسبوع</h3>
    <div class="acts" style="margin:0"><button class="btn ghost sm" data-a="schweek" data-v="-7">السابق</button><button class="btn ghost sm" data-a="schweek" data-v="0">هذا الأسبوع</button><button class="btn ghost sm" data-a="schweek" data-v="7">التالي</button></div></div>
  ${D.warnings ? `<div class="card" style="border-color:var(--amber)"><b>⚠ ${esc(arCount(D.warnings, 'تنبيه', 'تنبيهان', 'تنبيهات', 'تنبيهًا'))} في هذا الأسبوع</b><div class="mut">حصص متقاربة أقل من نصف ساعة، أو داخلة على وقت صلاة. مواعيد الصلاة تقريبية (±2 دقيقة) للدوحة.</div></div>` : ''}
  ${empty ? '<div class="card mut">لا توجد مواعيد أسبوعية بعد. أضف المواعيد من «المجموعات» ← «تعديل».</div>' : ''}
  ${D.days.map(d => `<div class="card"><div class="row" style="align-items:baseline"><b>${esc(dDay(d.date))}</b>
     <span class="mut" style="font-size:.8rem">الظهر ${esc(pTime(d.prayers.dhuhr))} · العصر ${esc(pTime(d.prayers.asr))} · المغرب ${esc(pTime(d.prayers.maghrib))} · العشاء ${esc(pTime(d.prayers.isha))}</span></div>
     ${d.sessions.length ? d.sessions.map(x => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:8px 0">
       <div><b><bdi>${esc(x.title)}</bdi></b><div class="mut">${esc(dTime(x.time))} – ${esc(dTime(x.end))} (${esc(hoursAr(x.hours))})</div>
       ${x.warnings.map(w => `<div class="pending" style="font-size:.85rem">⚠ <bdi>${esc(w)}</bdi></div>`).join('')}</div>
       ${x.recorded ? '<span class="ok">✓ سُجّلت</span>' : d.date <= (S.dash?.today || D.from) && d.date >= (S.dash?.start_on || '') ? `<button class="btn ghost sm" data-a="dashrec" data-v="${x.group_id}|${d.date}">سجّل الحصة</button>` : ''}</div>`).join('')
       : '<div class="mut">لا توجد حصص.</div>'}</div>`).join('')}
  <div class="card"><b>الجدول في Google Calendar</b>
   <div class="mut">رابط سري يُضاف مرة واحدة إلى تقويمك ويتحدّث وحده. فيه اسم المجموعة وموعدها فقط، بلا أسماء طلاب. من يعرف الرابط يرى المواعيد، فلا تشاركه. وإذا انتشر، أنشئ رابطًا جديدًا فيتوقف القديم.</div>
   ${S.calUrl ? `<input readonly dir="ltr" value="${esc(S.calUrl)}" style="margin-top:8px" onclick="this.select()">
     <div class="acts"><button class="btn sm" data-a="calcopy">نسخ الرابط</button><button class="btn ghost sm" data-a="calreset">رابط جديد (يتوقف القديم)</button></div>
     <ol class="mut" style="margin:6px 0 0;padding-inline-start:18px;line-height:1.9">
      <li>افتح <bdi dir="ltr">calendar.google.com</bdi> من الكمبيوتر (لا يمكن ذلك من تطبيق الموبايل).</li>
      <li>بجانب «تقاويم أخرى» (Other calendars) اضغط <b>+</b> ثم «من عنوان URL» (From URL).</li>
      <li>الصق الرابط ثم «إضافة تقويم» (Add calendar).</li>
      <li>يظهر التقويم «مدار: الحصص» على الموبايل والكمبيوتر. يحدّثه Google كل بضع ساعات، فقد يتأخر التعديل الجديد.</li></ol>`
   : '<div class="acts"><button class="btn sm" data-a="calreset">إنشاء الرابط</button></div>'}</div>`;
}
Object.assign(A, {
  schweek(v) { const n = Number(v); const base = S.sch?.from || S.dash?.today; S.schFrom = n && base ? (() => { const d = new Date(base + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); })() : null; S.sch = null; render(); },
  async calcopy() { try { await navigator.clipboard.writeText(S.calUrl); toast('نُسخ الرابط.'); } catch { toast('انسخ الرابط من الحقل.'); } },
  async calreset() {
    if (S.calUrl && !confirm('سيتوقف الرابط القديم، وستحتاج إلى إضافة الرابط الجديد في Google Calendar. متابعة؟')) return;
    try { const r = await sb.rpc('calendar_reset'); if (r.error) throw new Error(r.error.message); S.calUrl = r.data.url; render(); toast(S.calUrl ? 'أُنشئ الرابط.' : 'تعذّر إنشاء الرابط.'); } catch (e) { toast(lerr(e.message)); }
  },
});

// ---------------------------------------------------------------- صفحة المجموعة: الأعضاء والسعر والمواعيد والحصص في مكان واحد
const MODE_SHORT = { live: 'حضوري', video: 'فيديو', absent: 'غائب' };
async function bGroupLoad(id) {
  const [r, f] = await Promise.all([sb.rpc('billing_group', { p_group: id }), sb.rpc('group_files', { p_group: id })]);
  if (r.error) throw new Error(r.error.message);
  return { ...r.data, files: f.error ? [] : f.data };
}
// رفع ملفات المجموعة واحد ورا التاني
document.addEventListener('change', async e => {
  if (e.target.id !== 'gf_in' || !S.bgp) return;
  const files = [...e.target.files], gid = S.bgp.id; let done = 0;
  for (const f of files) {
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { toast(`«${f.name}» ليس PDF.`); continue; }
    if (f.size > 95 * 1048576) { toast(`«${f.name}» أكبر من 95 ميجابايت.`); continue; }
    S.gfUp = f.name; render();
    try {
      const r = await fetch(`/api/group-files?group=${gid}&title=${encodeURIComponent(f.name)}`, { method: 'POST', headers: { 'content-type': 'application/pdf' }, body: f });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) throw new Error(j.error?.message || j.error || 'upload');
      done++;
    } catch (err) { toast(`تعذّر رفع «${f.name}».`); }
  }
  S.gfUp = null;
  try { if (S.bgp && S.bgp.id === gid) S.bgp = await bGroupLoad(gid); } catch {}
  render(); if (done) toast(done === 1 ? 'رُفع الملف.' : `رُفعت ${done} ملفات.`);
});
const cntLine = x => [x.live ? `حضوري ${x.live}` : '', x.video ? `فيديو ${x.video}` : '', x.absent ? `غائب ${x.absent}` : ''].filter(Boolean).join(' · ') || '—';
function accGroupPage() {
  const P = S.bgp, g = S.bGroups.find(x => x.id === P.id);
  if (!g) return `<div class="card mut">لم تُعثر على المجموعة.</div><div class="acts"><button class="btn ghost" data-a="bgpback">رجوع</button></div>`;
  const sg = g.suggested_rate, act = P.members.filter(m => !m.left_on), left = P.members.filter(m => m.left_on);
  const mem = m => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:8px 0${m.left_on ? ';opacity:.6' : ''}">
     <div><a href="#" data-a="bstu" data-v="${m.student_id}"><b>${esc(m.name)}</b></a>${m.left_on ? ' <span class="pill pending">خرج</span>' : ''}
      <div class="mut">${g.delivery === 'video_only' ? 'فيديو' : MODE_SHORT[m.attend_mode]}${m.rate_override != null ? ` · سعر خاص ${money(m.rate_override)}` : ''} · هذا الشهر: ${esc(cntLine(m.month))}</div></div>
     <div style="text-align:end;flex:none"><b class="${m.balance > 0 ? '' : 'approved'}">${money(m.balance)}</b><div class="mut">${m.balance < 0 ? 'رصيد له' : 'المطلوب'}</div></div></div>`;
  return `<div class="row" style="align-items:center"><h3 style="margin:6px 0"><bdi>${esc(g.title)}</bdi>${g.is_active ? '' : ' <span class="pill pending">متوقفة</span>'}</h3><button class="btn ghost sm" data-a="bgpback">رجوع</button></div>
  <div class="card"><div class="row"><div>
     <div class="mut">${[g.university, g.professor, g.section].filter(Boolean).map(x => `<bdi>${esc(x)}</bdi>`).join(' · ') || 'بلا جامعة أو دكتور'}</div>
     <div class="mut">${g.delivery === 'video_only' ? 'فيديو فقط' : 'حضوري'} · ${studAr(act.length)}${slotsAr(g) ? ' · ' + esc(slotsAr(g)) : ' · بلا مواعيد أسبوعية'}</div></div>
     <div style="text-align:end;flex:none"><b>${money(g.default_rate_per_hour)}</b><div class="mut">للساعة</div></div></div>
   ${g.is_active && sg != null && Number(sg) !== Number(g.default_rate_per_hour) ? `<div class="acts"><span class="pending">السعر المقترح ${money(sg)}</span><button class="btn ghost sm" data-a="bgrate" data-v="${g.id}">اعتماد للحصص القادمة</button></div>` : ''}
   <div class="acts">${g.is_active ? `<button class="btn sm" data-a="bgplog" data-v="${g.id}">تسجيل حصة</button>` : ''}<button class="btn ghost sm" data-a="bgmem" data-v="${g.id}">الأعضاء</button><button class="btn ghost sm" data-a="bgedit" data-v="${g.id}">تعديل</button></div></div>
  ${P.month.label ? `<h3 style="margin:14px 0 8px">${esc(P.month.label)} <span class="mut" style="font-weight:400;font-size:.85rem">(${esc(dShort(P.month.from))} – ${esc(dShort(P.month.to))})</span></h3>
  <div class="dtiles"><div class="card"><div class="mut">الحصص</div><div class="dnum">${P.month.sessions}</div></div>
   <div class="card"><div class="mut">الساعات</div><div class="dnum">${P.month.hours}</div></div>
   <div class="card"><div class="mut">المطلوب من الحصص</div><div class="dnum">${money(P.month.billed)}</div></div></div>` : ''}
  ${P.next.length ? `<div class="card"><b>المواعيد القادمة</b>${P.next.map(x => `<div class="mut">${esc(dDay(x.date))} ${esc(dTime(x.time))}</div>`).join('')}</div>` : ''}
  <div class="card"><b>الأعضاء (${act.length})</b>${act.map(mem).join('') || '<div class="mut">لا يوجد أعضاء. أضفهم من «الأعضاء».</div>'}${left.length ? `<details><summary class="mut" style="margin-top:6px">من خرجوا (${left.length})</summary>${left.map(mem).join('')}</details>` : ''}</div>
  <div class="card"><b>الحصص المسجّلة</b>
   ${P.sessions.map(c => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:8px 0"><div><b>${esc(dDay(c.date))}</b> <span class="mut">${esc(dTime(c.time))} · ${esc(hoursAr(c.hours))}</span>
      <div class="mut">${c.recorded_only ? 'تسجيل فيديو فقط' : esc(cntLine(c))} · ${money(c.charged)}</div></div>
      <button class="btn ghost sm" data-a="bgpedit" data-v="${c.id}">فتح</button></div>`).join('') || '<div class="mut">لا توجد حصص بعد.</div>'}
   ${P.sessions.length >= 30 ? '<div class="mut">آخر 30 حصة.</div>' : ''}</div>
  <div class="card"><div class="row" style="align-items:center"><b>ملفات المجموعة${P.files ? ` (${P.files.length})` : ''}</b>
     <label class="btn sm" style="margin:0;cursor:pointer">رفع PDF<input type="file" id="gf_in" accept="application/pdf,.pdf" multiple hidden></label></div>
   <div class="mut">ملفات PDF حتى 95 ميجابايت للملف، مثل ما يُصدَّر من Notability. يمكن اختيار أكثر من ملف معًا. لا تظهر للطلاب بعد.</div>
   ${S.gfUp ? `<div class="pending">جارٍ رفع ${esc(S.gfUp)}…</div>` : ''}
   ${(P.files || []).map(f => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
      <div><a href="${esc(f.url)}" target="_blank" rel="noopener"><bdi>${esc(f.title)}</bdi></a><div class="mut">${f.size < 1048576 ? Math.max(1, Math.round(f.size / 1024)) + ' كيلوبايت' : (f.size / 1048576).toFixed(1) + ' ميجابايت'} · ${esc(dShort(ymdQ(f.created_at)))}</div></div>
      <div class="acts" style="margin:0;flex:none"><button class="btn ghost sm" data-a="gfren" data-v="${f.id}">تغيير الاسم</button><button class="btn ghost sm" data-a="gfdel" data-v="${f.id}">حذف</button></div></div>`).join('') || '<div class="mut">لا توجد ملفات بعد.</div>'}</div>
  <div class="mut" style="margin:6px 2px">فيديوهات الحصص تُرفع من التطبيق، وتظهر لأعضاء المجموعة فقط.</div>`;
}
// ---------------------------------------------------------------- صفحة الطالب: الشهر، والمواعيد الجاية، والحضور، والمجموعات بروابط
const accStudentPageCF = accStudentPage;
accStudentPage = function () {
  const s = S.bstu, M = s.month;
  let h = accStudentPageCF();
  const extra = `${M && M.label ? `<h3 style="margin:14px 0 8px">${esc(M.label)} <span class="mut" style="font-weight:400;font-size:.85rem">(${esc(dShort(M.from))} – ${esc(dShort(M.to))})</span></h3>
   <div class="dtiles"><div class="card"><div class="mut">الحضور</div><div class="dnum" style="font-size:1.1rem">${esc(cntLine(M))}</div>${M.hours ? `<div class="mut">${esc(hoursAr(M.hours))}</div>` : ''}</div>
    <div class="card"><div class="mut">الحصص هذا الشهر</div><div class="dnum">${money(M.charged)}</div></div>
    <div class="card"><div class="mut">المدفوع هذا الشهر</div><div class="dnum">${money(M.paid)}</div></div></div>` : ''}
   ${(s.next || []).length ? `<div class="card"><b>الحصص القادمة</b>${s.next.map(x => `<div class="mut">${esc(dDay(x.date))} ${esc(dTime(x.time))} · <bdi>${esc(x.title)}</bdi></div>`).join('')}</div>` : ''}
   <div class="card"><b>المجموعات</b>${s.groups.map(g => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0${g.left_on ? ';opacity:.6' : ''}">
      <div><a href="#" data-a="bgpopen" data-v="${g.group_id}"><bdi>${esc(g.title)}</bdi></a>${g.left_on ? ' <span class="pill pending">خرج</span>' : ''}<div class="mut">${MODE_SHORT[g.attend_mode] || ''}${g.rate_per_hour_override != null ? ` · سعر خاص ${money(g.rate_per_hour_override)}` : ''}</div></div></div>`).join('') || '<div class="mut">ليس في أي مجموعة.</div>'}</div>
   ${(s.attendance || []).length ? `<details class="card"><summary><b>سجل الحضور</b> <span class="mut">(آخر ${s.attendance.length})</span></summary>${s.attendance.map(x => `<div class="row" style="border-top:1px solid var(--line);padding:6px 0">
      <div>${esc(dDay(x.date))} <span class="mut">· <bdi>${esc(x.title)}</bdi> · ${esc(hoursAr(x.hours))}</span></div><div style="flex:none">${MODE_SHORT[x.mode]} · ${money(x.charged)}</div></div>`).join('')}</details>` : ''}`;
  // سطر المجموعات القديم بيتشال (بقى كارت بروابط)، والإضافات بعد كارت الرصيد
  h = h.replace(/<div class="mut">المجموعات: [\s\S]*?<\/div>\s*(?=<h3>الكشوف)/, '');
  return h.replace(/(data-a="bsted"[^>]*>تعديل البيانات<\/button><\/div><\/div>)/, '$1' + extra);
};
Object.assign(A, {
  bgpopen(id) { return bTry(async () => { S.bgp = await bGroupLoad(id); S.bstu = null; S.bs = null; S.accTab = 'groups'; render(); window.scrollTo(0, 0); }); },
  bgpback() { S.bgp = null; render(); window.scrollTo(0, 0); },
  gfren(id) { const f = S.bgp.files.find(x => x.id === id); formModal('تغيير اسم الملف', [{ k: 't', l: 'الاسم', r: 1, d: f.title }], 'حفظ', async v => {
    const r = await sb.rpc('group_file_update', { p_id: id, p_title: v.t }); if (r.error) throw new Error(lerr(r.error.message)); S.bgp = await bGroupLoad(S.bgp.id); render(); toast('تم الحفظ'); }); },
  async gfdel(id) { const f = S.bgp.files.find(x => x.id === id); if (!confirm(`حذف «${f.title}» من ملفات المجموعة؟`)) return;
    try { const r = await sb.rpc('group_file_update', { p_id: id, p_delete: true }); if (r.error) throw new Error(r.error.message); S.bgp = await bGroupLoad(S.bgp.id); render(); toast('حُذف الملف'); } catch (e) { toast(lerr(e.message)); } },
  async bgplog(id) { S.accTab = 'log'; await A.bsnew(id); },
  async bgpedit(id) { S.accTab = 'log'; await A.bsedit(id); },
});
// قايمة المجموعات: زرار «فتح» لكل مجموعة
const accGroupsBase = accGroups;
accGroups = function () { return accGroupsBase().replace(/<button class="btn ghost sm" data-a="bgmem" data-v="([^"]+)">/g, '<button class="btn sm" data-a="bgpopen" data-v="$1">فتح</button>$&'); };
// سجل الطلاب: الرصيد جنب كل طالب
const accStudentsBase = accStudents;
accStudents = function () {
  const bal = new Map(S.bBal.map(b => [b.student_id, b]));
  return accStudentsBase().replace(/<button class="btn ghost sm" data-a="bstu" data-v="([^"]+)">فتح<\/button>/g, (m, id) => { const b = bal.get(id);
    return `<div style="text-align:end;flex:none">${b ? `<b>${money(b.balance)}</b>${b.overdue ? ' <span class="pill pending">متأخر</span>' : ''}<div class="mut">${b.balance < 0 ? 'رصيد له' : 'المطلوب'}</div>` : '<div class="mut">لا مبالغ</div>'}${m}</div>`; });
};
const acctabBase = A.acctab;
A.accsec = v => A.acctab(SUBS[v][0][0]);
A.acctab = function (v) { S.bgp = null; S.ccur = null; S.cMenu = false; return acctabBase(v); };
// ---------------------------------------------------------------- الفلوس: الدفعات والإيراد
async function payLoad() {
  if (S.payBusy) return; S.payBusy = true;
  try { const r = await sb.rpc('payments_list', { p_from: S.payFrom || null, p_to: S.payTo || null }); if (r.error) throw new Error(r.error.message); S.pay = r.data; S.payErr = null; }
  catch (e) { S.payErr = lerr(e.message); }
  S.payBusy = false; if (S.accTab === 'payments' && !S.bstu) render();
}
function accPayments() {
  const P = S.pay;
  if (!P) { if (!S.payErr) payLoad(); return `<div class="card mut">${S.payErr ? esc(S.payErr) : 'جارٍ التحميل…'}</div>`; }
  const meth = Object.entries(P.by_method);
  return `<div class="card"><div class="row" style="align-items:end;gap:8px;flex-wrap:wrap">
     <label style="flex:1">من <input type="date" id="pay_from" value="${esc(P.from)}"></label><label style="flex:1">إلى <input type="date" id="pay_to" value="${esc(P.to)}"></label>
     <button class="btn ghost sm" data-a="payrange">عرض</button><button class="btn ghost sm" data-a="payopen">الشهر المفتوح</button></div></div>
   <div class="dtiles"><div class="card"><div class="mut">المحصّل${P.label ? ' في ' + esc(P.label) : ''}</div><div class="dnum">${money(P.total_paid)}</div>
     <div class="mut">${meth.map(([k, v]) => `${METHOD_AR[k] || esc(k)} ${money(v)}`).join(' · ') || '—'}</div></div>
    <div class="card"><div class="mut">التسويات والخصومات</div><div class="dnum">${money(P.total_credit)}</div></div></div>
   <div class="row" style="align-items:center"><h3>${arCount(P.rows.length, 'عملية', 'عمليتان', 'عمليات', 'عملية')}</h3>${P.rows.length ? '<button class="btn ghost sm" data-a="paycsv">تصدير إلى Excel</button>' : ''}</div>
   ${P.rows.map(r => `<div class="card row" ${r.reversed ? 'style="opacity:.6"' : ''}><div><a href="#" data-a="bstu" data-v="${r.student_id}"><b>${esc(r.name)}</b></a>${r.reversed ? ' <span class="pill rejected">ملغاة</span>' : ''}
      <div class="mut">${esc(dayOf(r.on))} · ${r.type === 'payment' ? (METHOD_AR[r.method] || 'دفعة') : 'تسوية أو خصم'}${r.note ? ' · ' + esc(r.note) : ''}</div></div>
      <div style="text-align:end;flex:none"><b class="approved">${money(r.amount)}</b>${r.receipt_path ? `<div><button class="btn ghost sm" data-a="breceipt" data-v="${esc(r.receipt_path)}">الإيصال</button></div>` : ''}</div></div>`).join('') || '<div class="card mut">لا توجد دفعات في هذه الفترة.</div>'}`;
}
async function revLoad() {
  if (S.revBusy) return; S.revBusy = true;
  try { const r = await sb.rpc('revenue', { p_period: S.revPer || null }); if (r.error) throw new Error(r.error.message); S.revD = r.data; S.revErr = null; }
  catch (e) { S.revErr = lerr(e.message); }
  S.revBusy = false; if (S.accTab === 'revenue' && !S.bstu) render();
}
function accRevenue() {
  const R = S.revD;
  if (!R) { if (!S.revErr) revLoad(); return `<div class="card mut">${S.revErr ? esc(S.revErr) : 'جارٍ التحميل…'}</div>`; }
  if (!R.months.length) return '<div class="card mut">لا توجد أشهر بعد. يبدأ الإيراد بعد تسجيل أول حصة.</div>';
  return `<div class="card"><b>المطلوب كل شهر</b><div class="mut">الحصص بعد التسويات والخصومات.</div>${dBars(R.months.map(m => ({ label: m.label.split(' ')[0], v: m.billed, tip: `${m.label}: ${money(m.billed)}، المحصّل ${money(m.paid)}` })), v => Number(v).toLocaleString('en'))}</div>
   <div class="card" style="overflow-x:auto"><table class="dtab"><thead><tr><th>الشهر</th><th>الساعات</th><th>المطلوب</th><th>المحصّل</th><th></th></tr></thead><tbody>
    ${[...R.months].reverse().map(m => `<tr><td>${esc(m.label)}${m.closed ? '' : ' <span class="pill pending">مفتوح</span>'}</td><td>${m.hours}</td><td>${money(m.billed)}</td><td>${money(m.paid)}</td>
      <td><button class="btn ghost sm" data-a="revper" data-v="${m.id}">المجموعات</button></td></tr>`).join('')}</tbody></table>
    <div class="acts"><button class="btn ghost sm" data-a="revcsv">تصدير إلى Excel</button></div></div>
   ${R.period ? `<div class="card"><b>المجموعات في ${esc(R.period.label)}</b>${R.groups.map(g => `<div class="row" style="border-top:1px solid var(--line);padding:6px 0">
      <div><a href="#" data-a="bgpopen" data-v="${g.id}"><bdi>${esc(g.title)}</bdi></a><div class="mut">${arCount(g.sessions, 'حصة', 'حصتان', 'حصص', 'حصة')} · ${esc(hoursAr(g.hours))}</div></div><b style="flex:none">${money(g.billed)}</b></div>`).join('') || '<div class="mut">لا توجد حصص.</div>'}</div>` : ''}`;
}
// ---------------------------------------------------------------- المزيد
function accMore() {
  return `<div class="card mo"><b>الفلوس</b><div class="acts">${SUBS.money.map(([k, t]) => `<button class="btn ghost sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div></div>
   <div class="card"><b>الدعم والأجهزة ومحتوى التطبيق الحالي</b><div class="mut">ما زالت في لوحة الإدارة الحالية إلى أن تنتقل إلى هنا.</div>
     <div class="acts"><a class="btn ghost sm" href="https://madareng.net/admin" target="_blank" rel="noopener">فتح لوحة madareng.net</a></div></div>
   <div class="card"><b>الجدول في Google Calendar</b><div class="mut">رابط سري يُضاف مرة واحدة إلى تقويمك.</div><div class="acts"><button class="btn ghost sm" data-a="acctab" data-v="sched">فتح الجدول</button></div></div>
   <div class="card"><b>التصدير إلى Excel</b><div class="acts"><button class="btn ghost sm" data-a="morecsv" data-v="students">سجل الطلاب</button><button class="btn ghost sm" data-a="morecsv" data-v="balances">المستحقات</button></div></div>
   <div class="card"><b>بداية الحسابات</b><div class="mut">${esc(dayOf(S.bStatus.start_on || ''))}. الشهر يُقفل يوم 27.</div></div>`;
}
Object.assign(A, {
  payrange() { S.payFrom = $('#pay_from').value || null; S.payTo = $('#pay_to').value || null; S.pay = null; render(); },
  payopen() { S.payFrom = S.payTo = null; S.pay = null; render(); },
  paycsv() { const P = S.pay; saveCsv(`madar-payments-${P.from}-${P.to}.csv`, [['التاريخ', 'الطالب', 'النوع', 'الطريقة', 'المبلغ', 'ملاحظة', 'ملغاة'],
    ...P.rows.map(r => [r.on, r.name, r.type === 'payment' ? 'دفعة' : 'تسوية أو خصم', METHOD_AR[r.method] || '', r.amount, r.note || '', r.reversed ? 'نعم' : ''])]); },
  revper(id) { S.revPer = id; S.revD = null; render(); },
  revcsv() { saveCsv('madar-revenue.csv', [['الشهر', 'من', 'إلى', 'الساعات', 'الحصص', 'التسويات', 'المطلوب', 'المحصّل'],
    ...S.revD.months.map(m => [m.label, m.starts_on, m.ends_on, m.hours, m.charged, m.credit, m.billed, m.paid])]); },
  morecsv(v) {
    if (v === 'students') return saveCsv('madar-students.csv', [['الاسم', 'الهاتف', 'الجامعة', 'المجموعات', 'الحالة'],
      ...S.bStudents.map(s => [s.full_name, s.phone || '', s.university || '', S.bGroups.filter(g => g.members.some(m => m.student_id === s.id && !m.left_on)).map(g => g.title).join('، '), s.is_active ? 'نشط' : 'متوقف'])]);
    saveCsv('madar-balances.csv', [['الاسم', 'الهاتف', 'الإجمالي', 'المدفوع', 'المطلوب', 'متأخر'], ...S.bBal.map(b => [b.name, b.phone || '', b.total, b.paid, b.balance, b.overdue ? 'نعم' : ''])]);
  },
});

// ---------------------------------------------------------------- تسجيل سريع: طالب جديد (أو موجود) في مجموعة أو أكثر بحفظة واحدة
S.qk = { pick: null, groups: {}, done: [] };
function qkHits(name) {
  const t = bNorm(name || '');
  return t.length < 2 ? [] : S.bStudents.filter(s => bNorm(s.full_name).includes(t)).slice(0, 5);
}
function qkHitsHtml(name) {
  const q = S.qk, hits = q.pick ? [] : qkHits(name);
  if (q.pick) { const s = S.bStudents.find(x => x.id === q.pick);
    return `<div class="pending">طالب مسجّل: <b>${esc(s ? s.full_name : '')}</b> (تُضاف المجموعات المختارة إليه) <button class="btn ghost sm" data-a="qkunpick">طالب جديد بدلًا منه</button></div>`; }
  return hits.length ? `<div class="mut">أسماء قريبة مسجّلة: ${hits.map(s => `<button class="btn ghost sm" data-a="qkpick" data-v="${s.id}">${esc(s.full_name)}</button>`).join(' ')}</div>` : '';
}
function accQuick() {
  const q = S.qk, gs = S.bGroups.filter(g => g.is_active), picked = q.pick && S.bStudents.find(x => x.id === q.pick);
  const inGroup = g => picked && g.members.some(m => m.student_id === picked.id && !m.left_on);
  return `${bNotice()}<div class="row"><h3 style="margin:0 0 10px">تسجيل سريع</h3><button class="btn ghost sm" data-a="bgadd">مجموعة جديدة</button></div>
  <div class="card">
   <label>اسم الطالب</label><input id="qk_name" autocomplete="off" placeholder="الاسم كما يظهر في الكشف" value="${esc(q.name || '')}" ${q.pick ? 'disabled' : ''}>
   <div id="qk_hits">${qkHitsHtml(q.name)}</div>
   ${q.pick ? '' : `<label>الهاتف (واتساب، اختياري)</label><input id="qk_phone" type="tel" dir="ltr" value="${esc(q.phone || '')}">
   <label>الجامعة (اختيارية)</label><select id="qk_uni">${bUniOpts(q.uni).map(([k, l]) => `<option value="${esc(k)}" ${k === (q.uni || '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`}
  </div>
  <h3 style="margin:14px 0 8px">المجموعات (${gs.length})</h3>
  ${gs.map(g => { const on = q.groups[g.id], vid = g.delivery === 'video_only', already = inGroup(g);
    return `<div class="card row" style="align-items:center"><label style="display:flex;gap:8px;align-items:center;margin:0;flex:1">
      <input type="checkbox" data-qkg="${g.id}" ${on || already ? 'checked' : ''} ${already ? 'disabled' : ''} style="width:auto">
      <span><b><bdi>${esc(g.title)}</bdi></b><span class="mut"> · ${money(g.default_rate_per_hour)} للساعة · ${studAr(g.members.filter(m => !m.left_on).length)}${already ? ' · مسجّل فيها' : ''}</span></span></label>
      ${already ? `<span class="mut">${g.members.find(m => m.student_id === picked.id && !m.left_on).attend_mode === 'video' ? 'فيديو' : 'حضوري'}</span>` : vid ? '<span class="mut">فيديو</span>' : `<div class="seg" role="group">${[['live', 'حضوري'], ['video', 'فيديو']].map(([k, l]) =>
        `<button class="${(on || 'live') === k ? 'on' : ''}" aria-pressed="${(on || 'live') === k}" data-a="qkmode" data-v="${g.id}|${k}">${l}</button>`).join('')}</div>`}</div>`; }).join('')
    || '<div class="card mut">لا توجد مجموعات نشطة بعد. أضف مجموعة أولًا.</div>'}
  <div class="acts"><button class="btn" data-a="qksave" ${q.busy ? 'disabled' : ''}>${q.busy ? 'جارٍ الحفظ…' : 'حفظ'}</button>
   <button class="btn ghost" data-a="qkclear">مسح الحقول</button></div>
  ${q.done.length ? `<h3 style="margin:14px 0 8px">سُجّل الآن (${q.done.length})</h3>${q.done.map(d => `<div class="card"><b>${esc(d.name)}</b><div class="mut">${d.groups.map(x => `<bdi>${esc(x)}</bdi>`).join('، ') || 'بلا مجموعة'}</div></div>`).join('')}` : ''}`;
}
function qkRead() {
  const q = S.qk, v = id => (document.getElementById(id) || {}).value;
  if (!q.pick) { q.name = v('qk_name') ?? q.name; q.phone = v('qk_phone') ?? q.phone; q.uni = v('qk_uni') ?? q.uni; }
}
Object.assign(A, {
  qkpick(id) { qkRead(); const s = S.bStudents.find(x => x.id === id); if (!s) return; S.qk.pick = id; S.qk.name = s.full_name; render(); },
  qkunpick() { S.qk.pick = null; render(); },
  qkmode(v) { qkRead(); const [g, m] = v.split('|'); S.qk.groups[g] = m; render(); },
  qkclear() { S.qk = { pick: null, groups: {}, done: S.qk.done }; render(); },
  async qksave() {
    const q = S.qk; if (q.busy) return; qkRead();
    const name = (q.name || '').trim();
    if (!name) return toast('يُرجى كتابة اسم الطالب.');
    const sel = Object.keys(q.groups).filter(id => S.bGroups.some(g => g.id === id && g.is_active));
    if (q.pick && !sel.length) return toast('يُرجى اختيار مجموعة واحدة على الأقل.');
    if (!q.pick && !bDupOk(name)) return;
    q.busy = true; render();
    try {
      const id = q.pick || await bAddStudent({ full_name: name, phone: (q.phone || '').trim() || null, university: q.uni || null });
      for (const g of sel) {
        const grp = S.bGroups.find(x => x.id === g);
        await ok(sb.from('group_members').upsert({ group_id: g, student_id: id, attend_mode: grp.delivery === 'video_only' ? 'video' : q.groups[g], left_on: null }));
      }
      await loadBilling();
      S.qk = { pick: null, groups: {}, done: [{ name, groups: sel.map(g => S.bGroups.find(x => x.id === g)?.title || '') }, ...q.done] };
      toast(q.pick ? 'أُضيف الطالب إلى المجموعات.' : 'تم تسجيل الطالب.');
    } catch (e) { q.busy = false; toast(lerr(e.message)); }
    render();
    const n = document.getElementById('qk_name'); if (n) n.focus();
  },
});
document.addEventListener('change', e => {
  const g = e.target.dataset && e.target.dataset.qkg; if (!g) return;
  qkRead();
  if (e.target.checked) S.qk.groups[g] = S.qk.groups[g] || 'live'; else delete S.qk.groups[g];
  render();
});
document.addEventListener('input', e => {
  if (e.target.id !== 'qk_name') return;
  S.qk.name = e.target.value;
  const h = document.getElementById('qk_hits'); if (h) h.innerHTML = qkHitsHtml(e.target.value);
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'qk_name' && S.accTab === 'quick') { e.preventDefault(); A.qksave(); } });

// ربط الطالب بحساب التطبيق مش متاح هنا لسه (الحسابات على Supabase، المرحلة 3): نشيل القسم من صفحة الطالب
const accStudentPageBase = accStudentPage;
accStudentPage = function () {
  return accStudentPageBase().replace(/<div class="card"><b>حساب التطبيق والموقع<\/b>[\s\S]*?<div class="acts">[\s\S]*?<\/div><\/div>/, '');
};

// الإيصال بيترفع لـ R2 من الـ Worker، والمسار بيرجع منه
uploadReceipt = async function (file, sid) {
  if (!file || !file.size) return null;
  if (file.size > 10 * 1024 * 1024) throw new Error('حجم الإيصال أكبر من 10 ميجابايت.');
  const r = await fetch('/api/receipts?student=' + encodeURIComponent(sid), { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.path) throw new Error('تعذّر رفع الإيصال. الصيغ المسموح بها: صورة أو PDF.');
  return j.path;
};
Object.assign(LEDGER_ERR, { bad_title: 'الاسم غير صحيح.', bad_file: 'الملف غير صالح.', not_found: 'غير موجود.', not_available: 'غير متاح في هذه النسخة.', has_sessions: 'لهذا الطالب حصص في المجموعة.', too_early: 'لم ينتهِ الشهر بعد.',
  already_sent: 'أُرسل كشف من هذا الشهر، ولا يمكن إعادة فتحه.', same_day_exists: 'توجد حصة لهذه المجموعة في اليوم نفسه.' });
(async () => {
  try { await loadBilling(); if (!S.billingOn) throw new Error(); S.accTab = location.hash === '#month' ? 'month' : location.hash === '#log' ? 'log' : 'today'; }
  catch (e) { S.bootErr = 'تعذّر الاتصال بالخادم. تأكّد من تسجيل الدخول ثم أعد المحاولة.'; }
  render();
})();
