// التشغيل على Cloudflare: نفس accView بتاعة admin-ledger.js بأقسام الحسابات الخمسة بس (من غير اشتراكات التطبيق).
accView = function () {
  const T = [['log', 'تسجيل حصة'], ['quick', 'تسجيل سريع'], ['balances', 'المستحقات'], ['month', 'قفل الشهر'], ['groups', 'المجموعات'], ['bstudents', 'سجل الطلاب']];
  const body = { log: accLog, quick: accQuick, groups: accGroups, bstudents: accStudents, month: accMonth, balances: accGroupBalances }[S.accTab] || accLog;
  if (S.bstu) return accStudentPage();
  if (S.bs && S.accTab === 'log') return body();
  return `<h2>الحسابات</h2><div class="acts" style="margin:0 0 12px">${T.map(([k, t]) =>
    `<button class="btn ${S.accTab === k ? '' : 'ghost'} sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div>${body()}`;
};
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
Object.assign(LEDGER_ERR, { not_available: 'غير متاح في هذه النسخة.', has_sessions: 'لهذا الطالب حصص في المجموعة.', too_early: 'لم ينتهِ الشهر بعد.',
  already_sent: 'أُرسل كشف من هذا الشهر، ولا يمكن إعادة فتحه.', same_day_exists: 'توجد حصة لهذه المجموعة في اليوم نفسه.' });
(async () => {
  try { await loadBilling(); if (!S.billingOn) throw new Error(); S.accTab = location.hash === '#month' ? 'month' : 'log'; }
  catch (e) { S.bootErr = 'تعذّر الاتصال بالخادم. تأكّد من تسجيل الدخول ثم أعد المحاولة.'; }
  render();
})();
