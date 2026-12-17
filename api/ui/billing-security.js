// «المزيد» ← الأجهزة والأمان، وكارت في صفحة الطالب (src/security.ts). نفس قواعد لوحة madareng.net:
// جهازين لكل طالب، وجلسة تشغيل واحدة، والتجميد، وطلبات إعادة الفتح، ونقاط الخطورة، وإعدادات الحماية.
SUBS.more.push(['security', 'الأجهزة والأمان']);
const SEC_ROLE = { primary: 'أساسي', backup: 'احتياطي' };
const SEC_STATE = { normal: ['سليم', 'approved'], suspicious: ['مشتبه', 'pending'], restricted: ['مقيّد', 'rejected'] };
const SEC_LVL = { normal: ['طبيعي', 'approved'], suspicious: ['مشتبه', 'pending'], high: ['مرتفع', 'rejected'], critical: ['حرج', 'rejected'] };
const SEC_SIG = { device_change: 'جهاز جديد', device_limit_hit: 'محاولة جهاز زائد', device_suspicious: 'جهاز مشتبه', device_restricted: 'جهاز مقيّد',
  concurrent_session: 'تشغيل من جهازين', screen_capture: 'تسجيل الشاشة أو لقطة' };
const SEC_EV = { device_added: 'أُضيف جهاز', device_limit: 'رُفض جهاز زائد', device_state: 'تغيّرت حالة الجهاز', device_state_reset: 'أُعيد ضبط الجهاز', devices_reset: 'أُعيد ضبط كل الأجهزة',
  playback_started: 'بدأ التشغيل', playback_denied: 'رُفض التشغيل', concurrent_playback: 'تشغيل من جهاز آخر', reopen_requested: 'طلب إعادة فتح',
  screen_capture_started: 'بدأ تسجيل الشاشة', screenshot_taken: 'لقطة شاشة', app_open: 'فتح التطبيق', login: 'دخول' };
const SEC_POL = [
  ['max_devices', 'عدد الأجهزة لكل طالب', [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']]],
  ['concurrent_sessions', 'التشغيل في الوقت نفسه', [['1', 'جهاز واحد'], ['2', 'جهازان'], ['0', 'بلا حد']]],
  ['concurrent_action', 'عند التشغيل من جهاز ثانٍ', [['deny', 'يُمنع الجهاز الجديد'], ['replace', 'يتوقف الجهاز القديم'], ['log', 'يُسجَّل فقط']]],
  ['max_playback_sessions', 'مرات المشاهدة لكل موضوع', [['0', 'بلا حد'], ['3', '3'], ['5', '5'], ['10', '10']]],
  ['lesson_expiry_days', 'مدة إتاحة الموضوع من أول مشاهدة', [['0', 'بلا حد'], ['30', '30 يومًا'], ['60', '60 يومًا'], ['120', '120 يومًا']]],
  ['reopen_extra_sessions', 'مشاهدات إضافية عند الموافقة', [['1', '1'], ['3', '3'], ['5', '5']]],
  ['jailbreak_policy', 'الجهاز المقيّد (جيلبريك أو روت)', [['restrict', 'يُمنع الفيديو'], ['log', 'يُسجَّل فقط'], ['off', 'لا شيء']]],
  ['screen_capture_action', 'عند تسجيل الشاشة', [['stop_video', 'يتوقف الفيديو'], ['log', 'يُسجَّل فقط']]],
];
// القيم الرقمية اللي ممكن تتكتب يدوي («أخرى…»): [أقل، أكبر، وصف]
const SEC_NUM = { max_devices: [1, 5, 'عدد الأجهزة'], concurrent_sessions: [0, 5, 'عدد الأجهزة في الوقت نفسه (0 = بلا حد)'],
  max_playback_sessions: [0, 999, 'مرات المشاهدة (0 = بلا حد)'], lesson_expiry_days: [0, 999, 'عدد الأيام (0 = بلا حد)'], reopen_extra_sessions: [0, 99, 'عدد المشاهدات الإضافية'] };
const secPill = (m, k) => `<span class="pill ${m[k]?.[1] || ''}" style="flex:none">${esc(m[k]?.[0] || k)}</span>`;
const secDt = iso => { try { return new Date(iso).toLocaleString('ar-QA-u-nu-latn', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch { return iso; } };
const secDay = iso => { try { return new Date(iso).toLocaleDateString('ar-QA-u-nu-latn', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'long' }); } catch { return iso; } };
const secStu = (id, name) => `<a href="#" data-a="bstu" data-v="${esc(id)}"><b>${esc(name || 'بلا اسم')}</b></a>`;

// ---------------------------------------------------------------- صفحة «الأجهزة والأمان»
function secLoad() {
  if (S.secBusy) return; S.secBusy = 1;
  cRpc('security_overview').then(d => { S.secD = d; S.secErr = null; }).catch(e => { S.secErr = e.message; }).finally(() => { S.secBusy = 0; if (S.accTab === 'security' || S.accTab === 'more') render(); });
}
function accSecurity() {
  if (!S.secD) { if (!S.secErr) secLoad(); return `<div class="card mut">${S.secErr ? esc(S.secErr) : 'جارٍ التحميل…'}</div>`; }
  const D = S.secD, P = D.policies;
  return `<div class="mut" style="margin:0 2px 10px">تنطبق هذه القواعد على صفحة الطلاب الجديدة وعلى التطبيق بعد انتقاله إلى هنا. أما التطبيق الحالي فما زال يتبع لوحة madareng.net.</div>
   <div class="card"><b>طلبات إعادة الفتح</b>${D.reopen.map(r => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
      <div style="min-width:0">${secStu(r.student_id, r.full_name)} · <bdi>${esc(r.topic_title)}</bdi><div class="mut">${esc(secDt(r.created_at))}${r.reason ? ' · <bdi>' + esc(r.reason) + '</bdi>' : ''}</div></div>
      <div class="acts" style="flex:none"><button class="btn sm" data-a="secreopenok" data-v="${r.id}">موافقة</button><button class="btn ghost sm" data-a="secreopen" data-v="${r.id}">رفض</button></div></div>`).join('') || '<div class="mut">لا توجد طلبات.</div>'}</div>
   <div class="card"><b>طلاب بنقاط خطورة مرتفعة</b><div class="mut">مجموع الإشارات في آخر 30 يومًا. تبدأ القائمة من 31 نقطة.</div>${D.at_risk.map(r => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
      <div>${secStu(r.student_id, r.full_name)}</div><div style="flex:none">${esc(String(r.score))} ${secPill(SEC_LVL, r.level)}</div></div>`).join('') || '<div class="mut">لا يوجد.</div>'}</div>
   <div class="card"><b>أجهزة غير سليمة</b>${D.restricted.map(d => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
      <div style="min-width:0">${secStu(d.student_id, d.full_name)} · <bdi>${esc(d.name || 'جهاز')}</bdi> ${secPill(SEC_STATE, d.state)}<div class="mut">${d.state_reason ? '<bdi>' + esc(d.state_reason) + '</bdi> · ' : ''}${d.last_seen_at ? 'آخر ظهور ' + esc(secDt(d.last_seen_at)) : ''}</div></div>
      <button class="btn ghost sm" style="flex:none" data-a="secreset" data-v="${d.id}">إعادة الضبط</button></div>`).join('') || '<div class="mut">كل الأجهزة سليمة.</div>'}</div>
   <div class="card"><b>مجمّدون الآن</b>${D.frozen_now.map(f => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
      <div>${secStu(f.student_id, f.full_name)} · ${f.course_code ? ltr(f.course_code) : 'كل المواد'}<div class="mut">حتى ${esc(secDay(f.ends_at))} · <bdi>${esc(f.reason)}</bdi></div></div>
      <button class="btn ghost sm" style="flex:none" data-a="secunfreeze" data-v="${f.id}">إنهاء التجميد</button></div>`).join('') || '<div class="mut">لا يوجد.</div>'}</div>
   <div class="card"><b>إعدادات الحماية</b><form id="secpol">${SEC_POL.map(([k, label, opts]) => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0"><label>${label}</label>
      <select name="${k}" style="flex:none;min-width:170px">${(opts.some(o => o[0] === P[k]) ? opts : [[P[k], P[k]], ...opts]).map(([v, t]) => `<option value="${esc(v)}" ${P[k] === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}${SEC_NUM[k] ? '<option value="__other">أخرى…</option>' : ''}</select></div>`).join('')}
      <div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0"><label>أقل إصدار مسموح للتطبيق</label><input name="critical_app_version" dir="ltr" value="${esc(P.critical_app_version)}" style="flex:none;width:120px"></div>
      <div class="acts"><button class="btn">حفظ الإعدادات</button></div></form></div>`;
}

// ---------------------------------------------------------------- كارت الطالب
function secStuLoad(id) {
  cRpc('security_student', { p_student: id }).then(d => { if (S.secFor === id) { S.secS = d; render(); } }).catch(e => toast(e.message));
}
const accStudentPageSec = accStudentPage;
accStudentPage = function () {
  const s = S.bstu, h = accStudentPageSec();
  if (S.secFor !== s.id) { S.secFor = s.id; S.secS = null; secStuLoad(s.id); }
  const V = S.secS;
  if (!V) return h + '<div class="card mut">الأجهزة والأمان: جارٍ التحميل…</div>';
  const live = V.devices.filter(d => !d.revoked_at), max = V.max_devices ?? V.default_max_devices;
  // مواد مجموعاته بس (زي كارت «المحتوى»)
  const gids = new Set((s.groups || []).filter(g => !g.left_on).map(g => g.group_id));
  const cids = new Set(S.bGroups.filter(g => gids.has(g.id) && g.course_id).map(g => g.course_id));
  const courses = (S.cList || []).filter(c => cids.has(c.id));
  return h + `<div class="card"><div class="row"><b>الأجهزة والأمان</b><span style="flex:none">نقاط الخطورة ${esc(String(V.risk.score))} ${secPill(SEC_LVL, V.risk.level)}</span></div>
    <div class="mut">${esc(arCount(live.length, 'جهاز', 'جهازان', 'أجهزة', 'جهازًا'))} من ${esc(String(max))}${V.active_playback.length ? ' · يشاهد الآن: <bdi>' + esc(V.active_playback[0].topic_title) + '</bdi>' : ''}</div>
    ${V.devices.map(d => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0;${d.revoked_at ? 'opacity:.55' : ''}">
      <div style="min-width:0"><bdi>${esc(d.name || 'جهاز')}</bdi> · ${SEC_ROLE[d.role] || d.role} ${d.revoked_at ? '<span class="pill">موقوف</span>' : secPill(SEC_STATE, d.state)}
        <div class="mut">${d.app_version ? 'الإصدار <bdi dir="ltr">' + esc(d.app_version) + '</bdi> · ' : ''}${d.os_version ? '<bdi dir="ltr">' + esc(d.os_version) + '</bdi> · ' : ''}${d.last_seen_at ? 'آخر ظهور ' + esc(secDt(d.last_seen_at)) : 'سُجّل ' + esc(secDt(d.bound_at))}${d.state_reason ? ' · <bdi>' + esc(d.state_reason) + '</bdi>' : ''}</div></div>
      ${d.revoked_at ? '' : `<div class="acts" style="flex:none">${d.state !== 'normal' ? `<button class="btn ghost sm" data-a="secreset" data-v="${d.id}">إعادة الضبط</button>` : ''}<button class="btn ghost sm" data-a="secrevoke" data-v="${d.id}">إيقاف الجهاز</button></div>`}</div>`).join('') || '<div class="mut" style="margin-top:6px">لم يُسجَّل أي جهاز بعد.</div>'}
    ${live.length ? `<div class="acts" style="margin:6px 0"><button class="btn ghost sm" data-a="secdevreset">إعادة ضبط الأجهزة</button><span class="mut">تُوقَف كل أجهزته، ويُسجَّل أول جهاز يدخل منه بعد ذلك.</span></div>` : ''}
    <div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0"><label>عدد الأجهزة المسموح</label>
      <select id="sec_max" style="flex:none;min-width:150px"><option value="">الافتراضي (${esc(String(V.default_max_devices))})</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${V.max_devices === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
    <details style="margin-top:8px"><summary><b>التجميد</b>${V.freezes.length ? ' · ' + esc(arCount(V.freezes.length, 'مرة', 'مرتان', 'مرات', 'مرة', true)) : ''}</summary>
      ${V.freezes.map(f => { const now = new Date().toISOString(), on = f.starts_at <= now && f.ends_at > now, later = f.starts_at > now; return `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
        <div>${f.course_code ? ltr(f.course_code) : 'كل المواد'} · ${esc(secDay(f.starts_at))} ← ${esc(secDay(f.ends_at))} ${on ? '<span class="pill pending">ساري</span>' : later ? '<span class="pill">لاحق</span>' : ''}<div class="mut"><bdi>${esc(f.reason)}</bdi></div></div>
        ${on || later ? `<button class="btn ghost sm" style="flex:none" data-a="secunfreeze" data-v="${f.id}">${on ? 'إنهاء التجميد' : 'إلغاء'}</button>` : ''}</div>`; }).join('')}
      <form id="secfr" class="row" style="gap:8px;flex-wrap:wrap;margin-top:8px;align-items:end">
        <div><label class="mut">المادة</label><select name="course"><option value="">كل المواد</option>${courses.map(c => `<option value="${c.id}">${esc(c.code || c.title)}</option>`).join('')}</select></div>
        <div><label class="mut">من</label><input name="from" type="date" required value="${new Date().toISOString().slice(0, 10)}"></div>
        <div><label class="mut">إلى</label><input name="to" type="date" required></div>
        <div style="flex:1;min-width:160px"><label class="mut">السبب</label><input name="reason" required maxlength="300" style="width:100%"></div>
        <button class="btn sm">تجميد</button></form>
      <div class="mut" style="margin-top:4px">أثناء التجميد تختفي المادة من صفحة الطالب ويتوقف أي فيديو يعمل.</div></details>
    ${V.reopen.length ? `<details style="margin-top:8px"><summary><b>طلبات إعادة الفتح</b></summary>${V.reopen.map(r => `<div class="row" style="align-items:center;border-top:1px solid var(--line);padding:6px 0">
      <div><bdi>${esc(r.topic_title)}</bdi> <span class="pill ${r.status === 'pending' ? 'pending' : r.status === 'approved' ? 'approved' : 'rejected'}">${r.status === 'pending' ? 'بانتظار الرد' : r.status === 'approved' ? 'وُوفق عليه' : 'رُفض'}</span><div class="mut">${esc(secDt(r.created_at))}${r.reason ? ' · <bdi>' + esc(r.reason) + '</bdi>' : ''}</div></div>
      ${r.status === 'pending' ? `<div class="acts" style="flex:none"><button class="btn sm" data-a="secreopenok" data-v="${r.id}">موافقة</button><button class="btn ghost sm" data-a="secreopen" data-v="${r.id}">رفض</button></div>` : ''}</div>`).join('')}</details>` : ''}
    <details style="margin-top:8px"><summary><b>آخر النشاط</b></summary>
      ${V.risk.signals.length ? `<div class="mut" style="margin:6px 0">إشارات الخطورة: ${V.risk.signals.map(g => esc(SEC_SIG[g.signal] || g.signal) + ' (' + g.weight + ')').join('، ')}</div>
        <div class="acts"><button class="btn ghost sm" data-a="secdismiss">تصفير النقاط</button></div>` : ''}
      ${V.events.map(e => `<div class="mut" style="border-top:1px solid var(--line);padding:4px 0">${esc(secDt(e.created_at))} · ${esc(SEC_EV[e.type] || e.type)}</div>`).join('') || '<div class="mut">لا يوجد نشاط بعد.</div>'}</details></div>`;
};

// ---------------------------------------------------------------- التنقل
const accViewSec = accView;
accView = function () {
  if (!S.bstu && S.accTab === 'security') {
    return `<h2>المزيد</h2><div class="acts" style="margin:0 0 12px">${SUBS.more.map(([k, t]) => `<button class="btn ${S.accTab === k ? '' : 'ghost'} sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div>` + accSecurity();
  }
  return accViewSec();
};
const accMoreSec = accMore;
accMore = function () {
  const D = S.secD;
  if (!D && !S.secBusy && !S.secErr) secLoad();
  const n = D ? D.reopen.length : 0;
  return accMoreSec().replace(/<div class="card"><b>الأجهزة<\/b>[\s\S]*?<\/div><\/div>/, `<div class="card"><b>الأجهزة والأمان</b><div class="mut">${D ? `${n ? esc(arCount(n, 'طلب إعادة فتح', 'طلبا إعادة فتح', 'طلبات إعادة فتح', 'طلب إعادة فتح')) : 'لا توجد طلبات إعادة فتح'} · ${esc(arCount(D.at_risk.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا'))} بنقاط مرتفعة` : 'جارٍ التحميل…'}</div>
     <div class="acts"><button class="btn ghost sm" data-a="acctab" data-v="security">فتح الأجهزة والأمان</button></div></div>`);
};
const secResolve = (id, ok) => bTry(async () => { await cRpc('reopen_resolve', { p_id: id, p_approve: ok }); toast(ok ? 'وُوفق على الطلب.' : 'رُفض الطلب.'); await secRefresh(); });
const secRefresh = async () => { S.secD = null; if (S.bstu) { S.secS = null; secStuLoad(S.bstu.id); } else secLoad(); render(); };
Object.assign(A, {
  secrevoke(id) {
    if (!confirm('إيقاف هذا الجهاز؟ سيتوقف أي فيديو يعمل عليه، ويحتاج الطالب إلى تسجيله من جديد إن كان لديه مكان.')) return;
    return bTry(async () => { await cRpc('device_revoke', { p_device: id }); toast('أُوقف الجهاز.'); await secRefresh(); });
  },
  secdevreset() {
    if (!confirm('إيقاف كل أجهزة هذا الطالب؟ سيُسجَّل أول جهاز يدخل منه بعد ذلك.')) return;
    return bTry(async () => { const r = await cRpc('devices_reset', { p_student: S.bstu.id }); toast(r.revoked ? 'أُعيد ضبط الأجهزة.' : 'لا توجد أجهزة.'); await secRefresh(); });
  },
  secreset(id) { return bTry(async () => { await cRpc('device_reset_state', { p_device: id, p_reason: 'من اللوحة' }); toast('أُعيد ضبط الجهاز.'); await secRefresh(); }); },
  secmax() { const v = $('#sec_max').value; return bTry(async () => { await cRpc('student_max_devices', { p_student: S.bstu.id, p_max: v ? Number(v) : null }); toast('حُفظ عدد الأجهزة.'); await secRefresh(); }); },
  secunfreeze(id) { if (!confirm('إنهاء هذا التجميد الآن؟')) return; return bTry(async () => { await cRpc('freeze_end', { p_id: id }); toast('انتهى التجميد.'); await secRefresh(); }); },
  secdismiss() { if (!confirm('تصفير نقاط الخطورة لهذا الطالب؟')) return; return bTry(async () => { await cRpc('risk_dismiss', { p_student: S.bstu.id }); toast('صُفّرت النقاط.'); await secRefresh(); }); },
  secreopenok(id) { return secResolve(id, true); },
  secreopen(id) { return secResolve(id, false); },
});
// القوائم المنسدلة بتتغيّر بـ change مش click
document.addEventListener('change', e => {
  const el = e.target;
  if (el.tagName === 'SELECT' && el.value === '__other' && el.closest('#secpol')) {
    const [lo, hi, what] = SEC_NUM[el.name];
    const v = prompt(`${what}: رقم من ${lo} إلى ${hi}`, '');
    const n = v == null ? NaN : Number(String(v).trim());
    if (!Number.isInteger(n) || n < lo || n > hi) { if (v != null) toast(`أدخل رقمًا صحيحًا من ${lo} إلى ${hi}.`); el.selectedIndex = 0; return; }
    const o = [...el.options].find(x => x.value === String(n)) || el.insertBefore(new Option(String(n), String(n)), el.lastElementChild);
    el.value = o.value;
  }
  if (el.id === 'sec_max') A.secmax();
});
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.id === 'secpol') {
    e.preventDefault();
    const v = {}; for (const el of f.elements) if (el.name) v[el.name] = el.value.trim();
    bTry(async () => { await cRpc('security_policies_save', { p_values: v }); toast('حُفظت الإعدادات.'); await secRefresh(); });
  }
  if (f.id === 'secfr') {
    e.preventDefault();
    const from = f.from.value, to = f.to.value;
    if (!to || to < from) return toast('تاريخ النهاية يجب أن يكون بعد البداية.');
    // من بداية يوم «من» لنهاية يوم «إلى» بتوقيت قطر
    bTry(async () => { await cRpc('freeze_add', { p_student: S.bstu.id, p_course: f.course.value || null, p_start: from + 'T00:00:00+03:00', p_end: to + 'T23:59:59+03:00', p_reason: f.reason.value }); toast('جُمّد الطالب.'); await secRefresh(); });
  }
});
Object.assign(LEDGER_ERR, { freeze_overlaps_existing: 'يوجد تجميد آخر في المدة نفسها.', freeze_bad_range: 'المدة غير صحيحة.', freeze_reason: 'اكتب سبب التجميد.',
  bad_policy: 'قيمة غير صحيحة.', request_unavailable: 'تم الرد على هذا الطلب من قبل.' });
