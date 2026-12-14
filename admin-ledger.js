// قسم «الحسابات» في الأدمن (INBOX بند 2، TASK_phase1 §5.3): بانتظار التفعيل، والحصص والحضور،
// والمستحقات وكشف الحساب، والإيراد. بيعتمد على Migration 009؛ من غيرها (الإنتاج قبل 009) القسم مش بيظهر.
// بيستخدم من admin.html: S وA وsb وok وesc وmoney وdt وday وarCount وtoast وopenModal وcloseModal
// وformModal وload وrender وnm وqToday وQTZ وemsg.

const METHODS = [['cash', 'نقدًا'], ['transfer', 'تحويل بنكي'], ['fawran', 'فورًا'], ['other', 'أخرى']];
const METHOD_AR = { cash: 'نقدًا', transfer: 'تحويل بنكي', fawran: 'فورًا', code: 'كود', other: 'أخرى' };
const SOURCE_AR = { subscription: 'اشتراك', session: 'حصة', code: 'كود', manual: 'دفعة يدوية' };
const DISCOUNTS = [['0', 'بلا خصم'], ['50', 'خصم 50%'], ['80', 'خصم 80%'], ['100', 'منحة (100%)']];
const MODE_AR = { in_person: 'حضوري', zoom: 'Zoom' };
const LEDGER_ERR = {
  bad_discount: 'نسبة الخصم غير مسموح بها.', method_required: 'يُرجى اختيار طريقة الدفع.',
  bad_amount: 'المبلغ غير صحيح.', user_not_found: 'الطالب غير موجود.',
  already_reversed: 'تم عكس هذا القيد مسبقًا.', cannot_reverse_reversal: 'لا يمكن عكس قيد عكسي.',
};
const lerr = m => { for (const k in LEDGER_ERR) if ((m || '').includes(k)) return LEDGER_ERR[k]; return emsg(m); };
const qar = n => arCount(Math.round(Number(n) || 0), 'ريال قطري', 'ريالان قطريان', 'ريالات قطرية', 'ريالًا قطريًا');
const offerTitle = o => (o.title_en || o.title_ar || '') + ' · ' + money(o.price_qar);

// التحميل: لو admin_revenue مش موجودة (من غير 009) القسم كله بيستخبى
async function loadLedger() {
  const rv = await sb.rpc('admin_revenue');
  S.ledgerOn = !rv.error;
  if (!S.ledgerOn) return;
  const [b, pa, cs] = await Promise.all([
    sb.rpc('admin_balances'), sb.rpc('admin_pending_activation'),
    sb.from('class_sessions').select('*').order('starts_at', { ascending: false }).limit(200)]);
  S.rev = rv.data || {}; S.balances = b.data || []; S.pendingAct = pa.data || { students: [], payment_requests: [] };
  S.sessions = (cs.data || []).filter(x => !x.group_id);   // حصص المجموعات (014) في «تسجيل حصة»
  await loadBilling();
  if (!S.accTab && S.billingOn && location.hash === '#session') S.tab = 'acc';   // admin#session: اختصار على شاشة الموبايل
  S.accTab = S.accTab || (S.billingOn ? 'log' : 'pending');
}

// رفع إيصال (اختياري) لـ bucket receipts الخاص
async function uploadReceipt(file, uid) {
  if (!file || !file.size) return null;
  if (file.size > 10 * 1024 * 1024) throw new Error('حجم الإيصال أكبر من 10 ميجابايت.');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `admin/${uid}/${Date.now()}.${ext}`;
  const r = await sb.storage.from('receipts').upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (r.error) throw new Error('تعذّر رفع الإيصال: ' + r.error.message);
  return path;
}

function accView() {
  if (!S.ledgerOn) return '<h2>الحسابات</h2><div class="card mut">يتطلب هذا القسم تطبيق Migration 009.</div>';
  const T = [...(S.billingOn ? [['log', 'تسجيل حصة'], ['balances', 'المستحقات'], ['month', 'قفل الشهر'], ['groups', 'المجموعات'], ['bstudents', 'سجل الطلاب']] : []), ['pending', 'بانتظار التفعيل'],
    ...(!S.billingOn || S.sessions.length ? [['sessions', S.billingOn ? 'حصص سابقة' : 'الحصص']] : []), ...(S.billingOn ? [] : [['balances', 'المستحقات']]), ['revenue', 'الإيراد']];
  const body = { log: accLog, groups: accGroups, bstudents: accStudents, month: accMonth, pending: accPending, sessions: accSessions, balances: S.billingOn ? accGroupBalances : accBalances, revenue: accRevenue }[S.accTab] || accPending;
  if (S.bstu) return accStudentPage();
  if (S.bs && S.accTab === 'log') return body();   // أثناء تسجيل حصة: الشاشة كلها للحصة
  return `<h2>الحسابات</h2><div class="acts" style="margin:0 0 12px">${T.map(([k, t]) =>
    `<button class="btn ${S.accTab === k ? '' : 'ghost'} sm" data-a="acctab" data-v="${k}">${t}</button>`).join('')}</div>${body()}`;
}

function accPending() {
  const p = S.pendingAct;
  const st = p.students || [], rq = p.payment_requests || [];
  return `<h3>طلاب بلا أي اشتراك (${arCount(st.length, 'طالب', 'طالبان', 'طلاب', 'طالبًا')})</h3>
  ${st.map(x => `<div class="card row"><div><b>${esc(x.name)}</b><div class="mut"><bdi dir="ltr">${esc(x.phone || '')}</bdi> · <bdi dir="ltr">${esc(x.student_code)}</bdi> · ${day(x.created_at)}</div></div>
    <button class="btn sm" data-a="grant" data-v="${x.user_id}">تفعيل</button></div>`).join('') || '<div class="card mut">لا يوجد.</div>'}
  <h3>طلبات دفع معلّقة</h3>
  ${rq.map(r => `<div class="card row"><div><b>${esc(r.name)}</b><div class="mut">${esc(r.offer_title || '')} · ${money(r.amount_qar)} · ${dt(r.created_at)}</div></div>
    <button class="btn ghost sm" data-a="tab" data-v="pay">مراجعة</button></div>`).join('') || '<div class="card mut">لا يوجد.</div>'}`;
}

function accSessions() {
  return `<div class="row"><h3 style="margin:0">الحصص</h3>${S.billingOn ? '' : '<button class="btn sm" data-a="addsession">حصة جديدة</button>'}</div>
  ${S.sessions.map(x => `<div class="card row"><div><b>${esc(x.title)}</b><div class="mut">${esc(crs(x.course_id))} · ${dt(x.starts_at)} · ${MODE_AR[x.mode] || ''} · ${money(x.default_price_qar)}</div></div>
    <button class="btn ghost sm" data-a="attendance" data-v="${x.id}">الحضور</button></div>`).join('') || '<div class="card mut">لا توجد حصص بعد.</div>'}`;
}

function accBalances() {
  const old = x => x.oldest_unpaid_at && (Date.now() - new Date(x.oldest_unpaid_at)) > 30 * 864e5;
  return `<h3>المستحقات</h3>
  ${S.balances.map(x => `<div class="card row"><div><b>${esc(x.name)}</b><div class="mut"><bdi dir="ltr">${esc(x.phone || '')}</bdi> · <bdi dir="ltr">${esc(x.student_code)}</bdi></div>
      <div class="mut">الإجمالي ${money(x.total)} · المدفوع ${money(x.paid)}${x.oldest_unpaid_at ? ` · ${old(x) ? '<span class="err">متأخر منذ ' + day(x.oldest_unpaid_at) + '</span>' : 'منذ ' + day(x.oldest_unpaid_at)}` : ''}</div></div>
    <div style="text-align:end"><div class="price ${Number(x.balance) > 0 ? 'err' : ''}">${money(x.balance)}</div>
      <div class="acts" style="margin:4px 0 0">
        <button class="btn sm" data-a="recpay" data-v="${x.user_id}">تسجيل دفعة</button>
        ${Number(x.balance) > 0 && x.phone ? `<a class="btn ghost sm" target="_blank" rel="noopener" href="${esc(waLink(x.phone, x.balance))}">واتساب</a>` : ''}
        <button class="btn ghost sm" data-a="statement" data-v="${x.user_id}">كشف حساب</button></div></div></div>`).join('') || '<div class="card mut">لا توجد مستحقات.</div>'}`;
}

function waLink(phone, amount) {
  const msg = `السلام عليكم ورحمة الله، نودّ تذكيركم بأن المبلغ المستحق على حسابكم في مدار هو ${qar(amount)}. شكرًا لكم.`;
  return `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;
}

function accRevenue() {
  const r = S.rev || {};
  const rows = r.by_month || [];
  const months = [...new Set(rows.map(x => x.month))].sort().reverse();
  const card = (l, v, cls) => `<div class="card stat"><div class="mut">${l}</div><div class="num ${cls || ''}">${v}</div></div>`;
  return `<div class="stats">${card('المحصّل هذا الشهر', money(r.collected_this_month || 0))}${card('المستحق الكلي', money(r.outstanding || 0))}${card('متأخر أكثر من 30 يومًا', money(r.overdue_30d || 0), Number(r.overdue_30d) > 0 ? 'err' : '')}</div>
  <h3>المحصّل بالشهر</h3>
  ${months.map(m => { const xs = rows.filter(x => x.month === m); const tot = xs.reduce((a, x) => a + Number(x.amount), 0);
    return `<div class="card row"><b><bdi dir="ltr">${esc(m)}</bdi></b><div style="text-align:end"><div class="price">${money(tot)}</div><div class="mut">${xs.map(x => (METHOD_AR[x.method] || esc(x.method || '—')) + ' ' + money(x.amount)).join(' · ')}</div></div></div>`; }).join('') || '<div class="card mut">لا توجد دفعات بعد.</div>'}`;
}

// كشف الحساب: كل القيود والرصيد الجاري + عكس + CSV + طباعة
async function openStatement(uid) {
  let rows; try { rows = await ok(sb.rpc('admin_statement', { p_user: uid })) } catch (e) { return toast(lerr(e.message)) }
  S.stmt = { uid, rows: rows || [] };
  const p = S.profs.find(x => x.id === uid) || (S.balances || []).find(x => x.user_id === uid) || {};
  const name = p.full_name || p.name || p.email || '';
  const bal = rows.length ? rows[rows.length - 1].balance_after : 0;
  openModal(`<h3 style="margin-top:0">كشف حساب: ${esc(name)}</h3>
   <div class="mut">الرصيد الحالي: <b>${money(bal)}</b></div>
   <div style="max-height:380px;overflow:auto;margin-top:8px">${rows.map(e => `<div class="row" style="border-bottom:1px solid #eee;padding:6px 0;align-items:center">
     <div><div>${e.entry_type === 'charge' ? 'مستحق' : 'دفعة'} · ${SOURCE_AR[e.source] || esc(e.source)}${e.method ? ' · ' + (METHOD_AR[e.method] || esc(e.method)) : ''}${e.discount_percent ? ' · خصم ' + e.discount_percent + '%' : ''}${e.reverses_id ? ' · <span class="mut">قيد عكسي</span>' : ''}${e.reversed ? ' · <span class="mut">معكوس</span>' : ''}</div>
       <div class="mut">${dt(e.created_at)}${e.note ? ' · ' + esc(e.note) : ''}</div></div>
     <div style="text-align:end"><div class="${e.entry_type === 'charge' ? 'err' : ''}">${e.entry_type === 'charge' ? '+' : '−'}${money(e.amount_qar)}</div><div class="mut">الرصيد ${money(e.balance_after)}</div>
       ${!e.reverses_id && !e.reversed ? `<button class="btn ghost sm" data-a="reverse" data-v="${e.id}">عكس</button>` : ''}</div></div>`).join('') || '<div class="mut">لا توجد قيود.</div>'}</div>
   <div class="acts"><button class="btn ghost" data-a="stmtcsv">تصدير CSV</button><button class="btn ghost" data-a="stmtprint">طباعة</button><button class="btn" data-a="close">إغلاق</button></div>`);
}

function stmtCsv() {
  const st = S.stmt; if (!st) return;
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['التاريخ', 'النوع', 'المصدر', 'الطريقة', 'المبلغ', 'الخصم %', 'الرصيد', 'ملاحظة', 'قيد عكسي'].map(q).join(',')]
    .concat(st.rows.map(e => [new Date(e.created_at).toISOString(), e.entry_type === 'charge' ? 'مستحق' : 'دفعة', SOURCE_AR[e.source] || e.source,
      METHOD_AR[e.method] || e.method || '', e.amount_qar, e.discount_percent, e.balance_after, e.note || '', e.reverses_id ? 'نعم' : ''].map(q).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `statement-${st.uid.slice(0, 8)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function stmtPrint() {
  const st = S.stmt; if (!st) return;
  const p = S.profs.find(x => x.id === st.uid) || (S.balances || []).find(x => x.user_id === st.uid) || {};
  const w = window.open('', '_blank'); if (!w) return toast('يُرجى السماح بالنوافذ المنبثقة للطباعة.');
  w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>كشف حساب</title>
   <style>body{font-family:system-ui,sans-serif;margin:24px}table{width:100%;border-collapse:collapse;font-size:12px}td,th{border:1px solid #ccc;padding:6px;text-align:start}h1{font-size:18px}</style></head><body>
   <h1>مدار · كشف حساب: ${esc(p.full_name || p.name || p.email || '')}</h1><div>${esc(new Date().toLocaleDateString('ar-QA', { dateStyle: 'long', timeZone: QTZ }))}</div>
   <table><tr><th>التاريخ</th><th>البيان</th><th>المبلغ</th><th>الرصيد</th></tr>${st.rows.map(e => `<tr><td>${esc(day(e.created_at))}</td>
   <td>${e.entry_type === 'charge' ? 'مستحق' : 'دفعة'} · ${esc(SOURCE_AR[e.source] || e.source)}${e.note ? ' · ' + esc(e.note) : ''}${e.reverses_id ? ' (قيد عكسي)' : ''}</td>
   <td>${e.entry_type === 'charge' ? '+' : '−'}${esc(money(e.amount_qar))}</td><td>${esc(money(e.balance_after))}</td></tr>`).join('')}</table>
   <script>onload=()=>print()<\/script></body></html>`);
  w.document.close();
}

// الحضور: طلاب المادة + بحث لأي طالب، وسعر وخصم لكل طالب
async function openAttendance(sid) {
  const ses = S.sessions.find(x => x.id === sid); if (!ses) return;
  const [att, ca, cha, la] = await Promise.all([
    sb.from('session_attendance').select('*').eq('session_id', sid),
    sb.from('course_access').select('user_id').eq('course_id', ses.course_id),
    sb.from('chapter_access').select('user_id,chapter:chapters!inner(course_id)').eq('chapter.course_id', ses.course_id),
    sb.from('lesson_access').select('user_id,lesson:lessons!inner(course_id)').eq('lesson.course_id', ses.course_id)]);
  if (att.error) return toast(emsg(att.error.message));
  const present = {}; (att.data || []).forEach(a => present[a.user_id] = a);
  const ids = new Set([...(ca.data || []), ...(cha.data || []), ...(la.data || [])].map(x => x.user_id).concat(Object.keys(present)));
  S.att = { sid, ses, present, ids: [...ids] };
  renderAttendance();
}
function renderAttendance(filter = '') {
  const { ses, present, ids } = S.att;
  const studs = ids.map(id => S.profs.find(p => p.id === id)).filter(Boolean).sort((a, b) => nm(a).localeCompare(nm(b), 'ar'));
  const extra = filter.trim().length >= 2 ? S.profs.filter(p => !p.is_admin && !ids.includes(p.id) &&
    (nm(p) + ' ' + (p.phone || '') + ' ' + (p.email || '')).toLowerCase().includes(filter.trim().toLowerCase())).slice(0, 8) : [];
  const row = p => { const a = present[p.id];
    return `<div class="row att" data-u="${p.id}" style="align-items:center;border-bottom:1px solid #eee;padding:6px 0">
      <label style="display:flex;gap:8px;align-items:center;margin:0"><input type="checkbox" class="a_on" style="width:auto;margin:0" ${a ? 'checked' : ''}> ${esc(nm(p))} <span class="mut"><bdi dir="ltr">${esc(p.phone || '')}</bdi></span></label>
      <span style="display:flex;gap:6px"><input class="a_price" type="number" min="0" step="0.5" style="width:90px;margin:0" value="${esc(a ? a.price_qar : ses.default_price_qar)}">
      <select class="a_disc" style="width:auto;margin:0">${DISCOUNTS.map(([v, t]) => `<option value="${v}" ${String(a ? a.discount_percent : 0) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></span></div>`; };
  openModal(`<h3 style="margin-top:0">الحضور: ${esc(ses.title)}</h3><div class="mut">${esc(crs(ses.course_id))} · ${dt(ses.starts_at)} · السعر الافتراضي ${money(ses.default_price_qar)}</div>
   <div id="att_list" style="max-height:340px;overflow:auto;margin-top:8px">${studs.map(row).join('') || '<div class="mut">لا يوجد طلاب في هذه المادة بعد.</div>'}</div>
   <label style="margin-top:10px">إضافة طالب من خارج المادة</label><input id="att_q" placeholder="الاسم أو الهاتف أو البريد" value="${esc(filter)}">
   <div>${extra.map(p => `<button class="btn ghost sm" data-a="attadd" data-v="${p.id}" style="margin:2px">${esc(nm(p))}</button>`).join('')}</div>
   <div class="acts"><button class="btn" data-a="attsave">حفظ الحضور</button><button class="btn ghost" data-a="close">إلغاء</button></div>`);
  const q = $('#att_q'); q.oninput = () => { keepAtt(); renderAttendance(q.value); const n = $('#att_q'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
}
// قبل إعادة الرسم: احفظ اللي المستخدم غيّره في الشاشة
function keepAtt() {
  document.querySelectorAll('.att').forEach(el => { const u = el.dataset.u;
    S.att.draft = S.att.draft || {};
    S.att.draft[u] = { on: el.querySelector('.a_on').checked, price: el.querySelector('.a_price').value, disc: el.querySelector('.a_disc').value }; });
  for (const [u, d] of Object.entries(S.att.draft || {})) {
    if (d.on) S.att.present[u] = { ...(S.att.present[u] || {}), price_qar: d.price, discount_percent: Number(d.disc), _draft: true };
    else if (S.att.present[u]?._draft) delete S.att.present[u];
  }
}

Object.assign(A, {
  async acctab(v) { S.accTab = v; S.bstu = null; if (v === 'month') S.bm = null; render(); if (v === 'month') await A.bmonth(null) },
  goacc() { S.tab = 'acc'; S.bstu = null; S.accTab = 'balances'; render() },
  grant(uid) {
    const offers = S.offers.filter(o => o.is_active !== false);
    if (!offers.length) return toast('لا توجد عروض فعّالة.');
    const p = S.profs.find(x => x.id === uid);
    formModal('تفعيل: ' + esc(nm(p)), [
      { k: 'offer', l: 'الاشتراك (المادة أو الفصل أو الموضوع)', o: offers.map(o => [o.id, offerTitle(o)]) },
      { k: 'disc', l: 'الخصم', o: DISCOUNTS },
      { k: 'paid', l: 'تم الدفع؟', o: [['0', 'لا، يُسجَّل مستحقًا'], ['1', 'نعم']] },
      { k: 'method', l: 'طريقة الدفع (إذا تم الدفع)', o: METHODS },
      { k: 'amount', l: 'المبلغ المدفوع (فارغ = الصافي بعد الخصم)', t: 'number', min: 0 },
      { k: 'receipt', l: 'الإيصال (اختياري)', t: 'file', a: 'image/*,application/pdf' },
      { k: 'note', l: 'ملاحظة (اختيارية)' }], 'تفعيل', async v => {
      const paid = v.paid === '1';
      const path = paid ? await uploadReceipt(v.receipt, uid) : null;
      const r = await sb.rpc('admin_grant', { p_user: uid, p_offer: v.offer, p_discount: parseInt(v.disc, 10), p_paid: paid,
        p_method: paid ? v.method : null, p_amount: v.amount === '' ? null : Number(v.amount), p_receipt_path: path, p_note: v.note || null });
      if (r.error) throw new Error(lerr(r.error.message));
      await load(); render();
      toast(`تم التفعيل. المستحق ${money(r.data.net)}${r.data.paid ? '، والمدفوع ' + money(r.data.paid) : ''}.`);
    });
  },
  recpay(uid) {
    const b = (S.balances || []).find(x => x.user_id === uid);
    formModal('تسجيل دفعة', [
      { k: 'amount', l: 'المبلغ', t: 'number', r: 1, min: 0, d: b && Number(b.balance) > 0 ? b.balance : '' },
      { k: 'method', l: 'الطريقة', o: METHODS },
      { k: 'receipt', l: 'الإيصال (اختياري)', t: 'file', a: 'image/*,application/pdf' },
      { k: 'note', l: 'ملاحظة (اختيارية)' }], 'تسجيل', async v => {
      const path = await uploadReceipt(v.receipt, uid);
      const r = await sb.rpc('admin_record_payment', { p_user: uid, p_amount: Number(v.amount), p_method: v.method, p_receipt_path: path, p_note: v.note || null });
      if (r.error) throw new Error(lerr(r.error.message));
      await load(); render(); toast('تم تسجيل الدفعة');
    });
  },
  statement(uid) { return openStatement(uid) },
  stmtcsv() { stmtCsv() },
  stmtprint() { stmtPrint() },
  async reverse(id) {
    const why = prompt('سبب العكس:', ''); if (why === null) return;
    if (!why.trim()) return toast('يُرجى كتابة سبب العكس.');
    try { await ok(sb.rpc('admin_reverse_entry', { p_entry: id, p_reason: why.trim() })); await load(); render(); await openStatement(S.stmt.uid); toast('تم عكس القيد') }
    catch (e) { toast(lerr(e.message)) }
  },
  addsession() {
    if (!S.courses.length) return toast('يُرجى إضافة مادة أولًا');
    const mt = (S.meetings || []).filter(m => new Date(m.starts_at) > Date.now() - 7 * 864e5);
    formModal('حصة جديدة', [
      { k: 'course', l: 'المادة', o: S.courses.map(c => [c.id, c.title_en || c.title_ar]) },
      ...(mt.length ? [{ k: 'meeting', l: 'من لقاء موجود (اختياري)', o: [['', 'بلا'], ...mt.map(m => [m.id, (m.title || 'لقاء') + ' · ' + dt(m.starts_at)])] }] : []),
      { k: 'title', l: 'العنوان (فارغ = عنوان اللقاء)' },
      { k: 'starts', l: 'الموعد (بتوقيت قطر)', t: 'datetime-local' },
      { k: 'mode', l: 'النوع', o: [['in_person', 'حضوري'], ['zoom', 'Zoom']] },
      { k: 'loc', l: 'المكان أو الرابط (اختياري)' },
      { k: 'price', l: 'السعر الافتراضي للحصة', t: 'number', min: 0, d: 150 }], 'إضافة', async v => {
      const m = mt.find(x => x.id === v.meeting);
      const title = (v.title || '').trim() || m?.title || '';
      if (!title) throw new Error('يُرجى كتابة عنوان الحصة.');
      const starts = v.starts ? new Date(v.starts + ':00+03:00').toISOString() : m?.starts_at;
      if (!starts) throw new Error('يُرجى تحديد موعد الحصة.');
      await ok(sb.from('class_sessions').insert({ course_id: v.course, title, starts_at: starts, mode: m ? 'zoom' : v.mode,
        location_or_url: (v.loc || '').trim() || m?.meeting_url || null, default_price_qar: Number(v.price) || 0, meeting_id: m?.id || null }));
      await load(); render(); toast('تمت إضافة الحصة');
    });
  },
  attendance(id) { return openAttendance(id) },
  attadd(uid) { keepAtt(); S.att.ids.push(uid); S.att.present[uid] = { price_qar: S.att.ses.default_price_qar, discount_percent: 0, _draft: true }; renderAttendance('') },
  async attsave() {
    keepAtt();
    const rows = [...document.querySelectorAll('.att')].map(el => ({ user_id: el.dataset.u, present: el.querySelector('.a_on').checked,
      price: Number(el.querySelector('.a_price').value), discount: parseInt(el.querySelector('.a_disc').value, 10) }));
    if (rows.some(r => r.present && !(r.price >= 0))) return toast('يُرجى إدخال سعر صحيح لكل طالب حاضر.');
    try {
      await ok(sb.rpc('admin_set_attendance', { p_session: S.att.sid, p_rows: rows }));
      closeModal(); await load(); render();
      toast(`تم حفظ الحضور (${arCount(rows.filter(r => r.present).length, 'طالب حاضر', 'طالبان حاضران', 'طلاب حاضرين', 'طالبًا حاضرًا')}).`);
    } catch (e) { toast(lerr(e.message)) }
  },
});
