// صفحة الطالب في اللوحة ← «حساب الدخول»: إيميل الطالب ورابط تعيين كلمة المرور (src/student.ts وsrc/learn.ts).
// الرابط بيظهر للأدمن مرة واحدة، والأدمن بيبعته للطالب بنفسه. مفيش إيميل ولا رسالة بتطلع من هنا.
const LG_ST = { none: ['لا يوجد حساب', ''], invited: ['بانتظار تعيين كلمة المرور', 'pending'], expired: ['انتهت صلاحية الرابط', 'rejected'], active: ['مفعّل', 'approved'] };
const accStudentPageL = accStudentPage;
accStudentPage = function () {
  const s = S.bstu, h = accStudentPageL();
  if (S.lgFor !== s.id) { S.lgFor = s.id; S.lg = null; S.lgLink = null; lgLoad(s.id); }
  const L = S.lg;
  if (!L) return h + '<div class="card mut">حساب الدخول: جارٍ التحميل…</div>';
  const st = LG_ST[L.status] || [L.status, ''];
  return h + `<div class="card"><div class="row"><b>حساب الدخول</b><span class="pill ${st[1]}" style="flex:none">${st[0]}</span></div>
    <div class="mut">يدخل الطالب بالبريد الإلكتروني وكلمة المرور إلى صفحة الطلاب. أنشئ رابطًا وأرسله إليه بنفسك؛ الرابط صالح سبعة أيام ولمرة واحدة.</div>
    ${L.email ? `<div class="mut" style="margin-top:6px"><bdi>${esc(L.email)}</bdi>${L.last_login_at ? ' · آخر دخول ' + esc(dtLg(L.last_login_at)) : ''}${L.sessions ? ' · ' + esc(arCount(L.sessions, 'جهاز', 'جهازان', 'أجهزة', 'جهازًا')) + ' متصل' : ''}</div>` : ''}
    ${S.lgLink ? `<div style="margin-top:10px"><label class="mut">رابط تعيين كلمة المرور (يظهر الآن فقط)</label>
      <input id="lg_link" dir="ltr" readonly value="${esc(S.lgLink)}" style="width:100%">
      <div class="acts" style="margin-top:6px"><button class="btn sm" data-a="lgcopy">نسخ الرابط</button></div></div>` : ''}
    <form id="lgf" class="row" style="margin-top:10px;gap:8px;flex-wrap:wrap">
      <input name="email" type="email" dir="ltr" placeholder="student@example.com" value="${esc(L.email || '')}" required style="flex:1;min-width:200px">
      <button class="btn sm" data-a="lginvite" type="button">${L.status === 'none' ? 'إنشاء الحساب والرابط' : 'رابط جديد (تتوقف كلمة المرور الحالية)'}</button>
      ${L.status !== 'none' ? '<button class="btn ghost sm" data-a="lgoff" type="button">إيقاف الحساب</button>' : ''}</form></div>
    ${L.erased ? '<div class="card mut">حُذفت البيانات الشخصية لهذا الطالب.</div>' : L.delete_requested_at || !L.is_active ? `<div class="card"><div class="row"><b>حذف الحساب</b>${L.delete_requested_at ? `<span class="pill rejected" style="flex:none">طلب الطالب الحذف · ${esc(dtLg(L.delete_requested_at))}</span>` : ''}</div>
      <div class="mut">${L.is_active ? 'فعّل الطالب؟ أوقفه أولًا من «تعديل الطالب» قبل حذف بياناته.' : 'يحذف الاسم ورقم الهاتف والجامعة والملاحظات وحساب الدخول والأجهزة وملاحظات الطالب والسجلات الأمنية. تبقى الفواتير والحضور ونتائج الاختبارات دون اسم لأغراض المحاسبة. لا يمكن التراجع عن ذلك.'}</div>
      ${L.is_active ? '' : '<div class="acts" style="margin-top:8px"><button class="btn sm" style="background:#c62828;color:#fff" data-a="sterase" type="button">حذف البيانات الشخصية</button></div>'}</div>` : ''}`;
};
const dtLg = iso => { try { return new Date(iso).toLocaleString('ar-QA-u-nu-latn', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch { return iso; } };
async function lgLoad(id) {
  try { const d = await cRpc('student_login_get', { p_student: id }); if (S.lgFor === id) { S.lg = d; render(); } } catch (e) { toast(e.message); }
}
Object.assign(A, {
  async lginvite() {
    const s = S.bstu, email = $('#lgf').email.value.trim();
    if (!email) return toast('اكتب البريد الإلكتروني.');
    if (S.lg.status !== 'none' && !confirm('سيتوقف الدخول بكلمة المرور الحالية وتُغلق الأجهزة المتصلة. هل تريد المتابعة؟')) return;
    try {
      const r = await fetch('/api/student-login-invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ student: s.id, email }) });
      const out = await r.json();
      if (out.error) throw new Error(lerr(out.error));
      S.lgLink = out.data.link; S.lg = null; await lgLoad(s.id); toast('أُنشئ الرابط. انسخه وأرسله إلى الطالب.');
    } catch (e) { toast(e.message); }
  },
  async lgcopy() { try { await navigator.clipboard.writeText(S.lgLink); toast('نُسخ الرابط.'); } catch { $('#lg_link')?.select(); toast('انسخ الرابط من الحقل.'); } },
  async sterase() {
    if (!confirm('حذف البيانات الشخصية لهذا الطالب نهائيًا؟ لا يمكن التراجع عن ذلك.')) return;
    try { await cRpc('student_erase', { p_student: S.bstu.id }); S.lg = null; await lgLoad(S.bstu.id); toast('حُذفت البيانات الشخصية.'); } catch (e) { toast(e.message); }
  },
  async lgoff() {
    if (!confirm('إيقاف حساب الدخول لهذا الطالب؟ ستُغلق أجهزته المتصلة، ويمكن إنشاء رابط جديد لاحقًا.')) return;
    try { await cRpc('student_login_disable', { p_student: S.bstu.id }); S.lgLink = null; S.lg = null; await lgLoad(S.bstu.id); toast('أُوقف الحساب.'); } catch (e) { toast(e.message); }
  },
});
Object.assign(LEDGER_ERR, { bad_email: 'البريد الإلكتروني غير صحيح.', email_taken: 'هذا البريد مستخدم لطالب آخر.', student_inactive: 'الطالب موقوف. فعّله أولًا.', student_active: 'أوقف الطالب أولًا قبل حذف بياناته.', bad_token: 'الرابط غير صالح.' });
