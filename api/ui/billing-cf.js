// التشغيل على Cloudflare: نفس accView بتاعة admin-ledger.js بأقسام الحسابات الخمسة بس (من غير اشتراكات التطبيق).
accView = function () {
  const T = [['log', 'تسجيل حصة'], ['balances', 'المستحقات'], ['month', 'قفل الشهر'], ['groups', 'المجموعات'], ['bstudents', 'سجل الطلاب']];
  const body = { log: accLog, groups: accGroups, bstudents: accStudents, month: accMonth, balances: accGroupBalances }[S.accTab] || accLog;
  if (S.bstu) return accStudentPage();
  if (S.bs && S.accTab === 'log') return body();
  return `<h2>الحسابات</h2><div class="acts" style="margin:0 0 12px">${T.map(([k, t]) =>
    `<button class="btn ${S.accTab === k ? '' : 'ghost'} sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div>${body()}`;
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
Object.assign(LEDGER_ERR, { not_available: 'غير متاح في هذه النسخة.', has_sessions: 'لهذا الطالب حصص في المجموعة.', too_early: 'لم ينتهِ الشهر بعد.',
  already_sent: 'أُرسل كشف من هذا الشهر، ولا يمكن إعادة فتحه.', same_day_exists: 'توجد حصة لهذه المجموعة في اليوم نفسه.' });
(async () => {
  try { await loadBilling(); if (!S.billingOn) throw new Error(); S.accTab = location.hash === '#month' ? 'month' : 'log'; }
  catch (e) { S.bootErr = 'تعذّر الاتصال بالخادم. تأكّد من تسجيل الدخول ثم أعد المحاولة.'; }
  render();
})();
