// التسجيل الذاتي (قرار أحمد 17 ديسمبر): الطالب بيطلب حساب من الموقع أو التطبيق، والأدمن بيقبل (ويختار المجموعة) أو يرفض.
// الطلبات فوق «سجل الطلاب»، وتنبيه في «اليوم» لو فيه طلبات مستنية. (src/student.ts: signup_list / signup_approve / signup_reject)
S.sgList = [];
async function sgLoad() { try { const r = await sb.rpc('signup_list'); if (!r.error) S.sgList = r.data || []; } catch { } }
const loadBillingSg = loadBilling;
loadBilling = async function () { await Promise.all([loadBillingSg(), sgLoad()]); };
const sgPending = () => S.sgList.filter(x => x.status === 'pending');
const sgDate = iso => { try { return new Date(iso).toLocaleString('ar-QA-u-nu-latn', { timeZone: 'Asia/Qatar', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }); } catch { return iso; } };
function sgCard() {
  const p = sgPending();
  if (!p.length) return '';
  const groups = S.bGroups.filter(g => g.is_active);
  return `<div class="card" id="signups"><div class="row"><b>طلبات التسجيل (${p.length})</b></div>
    <div class="mut">طلب الطالب حسابًا من صفحة الطلاب أو التطبيق. عند القبول يُنشأ الطالب ويدخل بكلمة المرور التي اختارها، ويُضاف إلى المجموعة المختارة.</div>
    ${p.map(x => `<div class="card" style="margin:10px 0 0;padding:10px"><b>${esc(x.full_name)}</b>
      <div class="mut"><bdi dir="ltr">${esc(x.phone)}</bdi> · ${x.university ? `<bdi>${esc(x.university)}</bdi>` : 'بلا جامعة'} · <bdi dir="ltr">${esc(x.email)}</bdi></div>
      <div class="mut">${esc(sgDate(x.created_at))}</div>
      <div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap;justify-content:flex-start">
        <select id="sg_g_${x.id}" style="flex:1;min-width:180px"><option value="">بلا مجموعة الآن</option>${groups.map(g => `<option value="${g.id}">${esc(g.title)}</option>`).join('')}</select>
        <button class="btn sm" data-a="sgok" data-v="${x.id}">قبول</button><button class="btn ghost sm" data-a="sgno" data-v="${x.id}">رفض</button></div></div>`).join('')}</div>`;
}
const accStudentsSg = accStudents;
accStudents = function () { return sgCard() + accStudentsSg(); };
const accTodaySg = accToday;
accToday = function () {
  const n = sgPending().length;
  return (n ? `<div class="card row"><div><b>طلبات تسجيل جديدة</b><div class="mut">${esc(arCount(n, 'طلب', 'طلبان', 'طلبات', 'طلبًا'))} بانتظار المراجعة.</div></div><button class="btn sm" data-a="sggo">مراجعة</button></div>` : '') + accTodaySg();
};
Object.assign(A, {
  sggo() { A.acctab('bstudents'); },
  async sgok(id) {
    const x = S.sgList.find(r => r.id === id); if (!x) return;
    const g = $('#sg_g_' + id)?.value || null, gt = g ? S.bGroups.find(y => y.id === g)?.title : null;
    if (!confirm(`قبول «${x.full_name}»${gt ? ` وإضافته إلى «${gt}»` : ''}؟`)) return;
    try { await cRpc('signup_approve', { p_id: id, p_group: g }); await loadBilling(); render(); toast('قُبل الطلب وأُنشئ الطالب'); } catch (e) { toast(e.message); }
  },
  async sgno(id) {
    const x = S.sgList.find(r => r.id === id); if (!x) return;
    if (!confirm(`رفض طلب «${x.full_name}»؟ سيظهر للطالب أن طلبه رُفض عند محاولة الدخول.`)) return;
    try { await cRpc('signup_reject', { p_id: id }); await sgLoad(); render(); toast('رُفض الطلب'); } catch (e) { toast(e.message); }
  },
});
Object.assign(LEDGER_ERR, { already_resolved: 'تمت مراجعة هذا الطلب من قبل.', group_not_found: 'المجموعة غير موجودة.' });
// أول تحميل للصفحة بيحصل قبل ما الملف ده يتقري، فبنحمّل الطلبات بنفسنا ونرسم تاني
sgLoad().then(() => { if (sgPending().length && typeof render === 'function') render(); });
