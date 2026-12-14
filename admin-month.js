// حسابات المجموعات (014)، الجزء التاني: المستحقات والدفعات، وصفحة الطالب، وقفل الشهر ورسائل واتساب.
// الرسالة والمبالغ من الباك إند زي ما هي. الموقع عمره ما بيبعت رسالة: بيفتح واتساب والمسؤول هو اللي بيضغط إرسال.

Object.assign(LEDGER_ERR, {
  too_early: 'لا يمكن قفل الشهر قبل آخر يوم فيه.', close_previous_first: 'يُرجى قفل الشهر السابق أولًا.',
  already_sent: 'لا يمكن إعادة فتح الشهر بعد تعليم كشف بأنه أُرسل.', not_last_period: 'يمكن إعادة فتح آخر شهر مقفل فقط.',
  period_not_closed: 'هذا الشهر غير مقفل.', reason_required: 'يُرجى كتابة السبب.', student_not_found: 'الطالب غير موجود.',
  use_session_edit: 'يُعدَّل مبلغ الحصة من الحصة نفسها.', entry_id_used: 'سُجّلت هذه العملية مسبقًا. يُرجى تحديث الصفحة.',
});
const CREDIT_AR = e => e.source === 'adjustment' ? 'تسوية' : e.entry_type === 'payment' && !e.reverses_id ? 'دفعة' : e.source === 'session' ? 'حصة' : 'دفعة';
const bSigned = e => (e.entry_type === 'charge' ? 1 : -1) * Number(e.amount_qar);
const num = n => Number(n).toLocaleString('en');
const waTo = (phone, text) => `https://wa.me/${String(phone).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
const BTAG = { absent: ' (غياب محسوب)', video: ' (فيديو)' };
const csvCell = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t]/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
function saveCsv(name, rows) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + rows.map(r => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------------------------------------------------------------- المستحقات
function accGroupBalances() {
  const f = S.bf || (S.bf = { q: '', g: '', late: false }), t = f.q.trim().toLowerCase();
  const all = S.bBal || [], owe = all.filter(x => Number(x.balance) > 0);
  const list = all.filter(x => (!t || (x.name + ' ' + (x.phone || '') + ' ' + (x.university || '')).toLowerCase().includes(t)) && (!f.g || x.group_ids.includes(f.g)) && (!f.late || x.overdue));
  // البحث بيوصل لأي طالب، حتى اللي حسابه صفر (عشان دفعة مقدمة)
  const rest = t ? S.bStudents.filter(s => !all.some(x => x.student_id === s.id) && (s.full_name + ' ' + (s.phone || '')).toLowerCase().includes(t)).slice(0, 8) : [];
  return `${bNotice()}<h3>المستحقات</h3>
   <div class="stats"><div class="card stat"><div class="mut">المطلوب من ${studAr(owe.length)}</div><div class="num">${money(owe.reduce((a, x) => a + Number(x.balance), 0))}</div></div></div>
   <input id="bbal_q" placeholder="البحث عن طالب" value="${esc(f.q)}">
   <select id="bbal_g" aria-label="المجموعة"><option value="">كل المجموعات</option>${S.bGroups.map(g => `<option value="${g.id}" ${f.g === g.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select>
   <div class="chips"><button class="${f.late ? 'on' : ''}" data-a="bblate">متأخر أكثر من 30 يومًا (${all.filter(x => x.overdue).length})</button></div>
   ${list.map(x => `<div class="card row"><div><b>${esc(x.name)}</b><div class="mut">${x.phone ? `<bdi dir="ltr">${esc(x.phone)}</bdi>` : 'بلا هاتف'}${x.oldest_unpaid_on && Number(x.balance) > 0 ? ` · <span class="${x.overdue ? 'err' : ''}">منذ ${dayOf(x.oldest_unpaid_on)}</span>` : ''}</div></div>
     <div style="text-align:end;flex:none"><b class="${Number(x.balance) > 0 ? 'err' : 'approved'}">${Number(x.balance) < 0 ? 'له ' : ''}${money(Math.abs(x.balance))}</b>
      <div class="acts" style="margin:6px 0 0"><button class="btn sm" data-a="bpay" data-v="${x.student_id}">دفعة</button><button class="btn ghost sm" data-a="bstu" data-v="${x.student_id}">الكشف</button></div></div></div>`).join('')}
   ${rest.map(s => `<div class="card row"><div><b>${esc(s.full_name)}</b><div class="mut">الرصيد صفر</div></div><button class="btn ghost sm" data-a="bstu" data-v="${s.id}">الكشف</button></div>`).join('')}
   ${!list.length && !rest.length ? '<div class="card mut">لا توجد نتائج.</div>' : ''}
   ${S.balances.length ? `<h3>اشتراكات التطبيق</h3><div class="mut">منفصلة عن حسابات المجموعات.</div>${accBalances().replace('<h3>المستحقات</h3>', '')}` : ''}`;
}

// ---------------------------------------------------------------- صفحة الطالب
async function bStudentLoad(id) { const d = await ok(sb.rpc('billing_student', { p_student: id })); S.bstu = d; }
function accStudentPage() {
  const s = S.bstu, acc = s.user_id && S.profs.find(p => p.id === s.user_id);
  const same = !s.user_id && s.phone ? S.profs.find(p => !p.is_admin && p.phone === s.phone && !S.bStudents.some(x => x.user_id === p.id)) : null;
  return `<div class="row" style="align-items:center"><h3 style="margin:6px 0">${esc(s.full_name)}</h3><button class="btn ghost sm" data-a="bstuback">رجوع</button></div>
   <div class="card"><div class="row"><div><div class="mut">${Number(s.balance) < 0 ? 'رصيد له' : 'المطلوب'}</div><div class="num" style="font-size:1.7rem;font-weight:700">${money(Math.abs(s.balance))}</div></div>
     <div class="mut" style="text-align:end">${s.phone ? `<bdi dir="ltr">${esc(s.phone)}</bdi>` : 'بلا هاتف'}<br><bdi>${esc(s.university || 'بلا جامعة')}</bdi></div></div>
     ${s.notes ? `<div class="mut">${esc(s.notes)}</div>` : ''}
     <div class="acts"><button class="btn sm" data-a="bpay" data-v="${s.id}">تسجيل دفعة</button><button class="btn ghost sm" data-a="badj" data-v="${s.id}">تسوية أو خصم</button><button class="btn ghost sm" data-a="bsted" data-v="${s.id}">تعديل البيانات</button></div></div>
   <div class="card"><b>حساب التطبيق والموقع</b>
     ${s.user_id ? `<div class="mut">مرتبط: ${esc(nm(acc))} · <bdi>${esc(acc?.email || '')}</bdi>. يرى كشوفه المقفلة على الموقع.</div><div class="acts"><button class="btn ghost sm" data-a="bunlink">إلغاء الربط</button></div>`
      : `<div class="mut">غير مرتبط، فلا تظهر له كشوف على الموقع.${same ? ` يوجد حساب بالهاتف نفسه: <b>${esc(nm(same))}</b> (<bdi>${esc(same.email || '')}</bdi>).` : ''}</div>
        <div class="acts">${same ? `<button class="btn sm" data-a="blink" data-v="${same.id}">ربط بهذا الحساب</button>` : ''}<button class="btn ghost sm" data-a="blinkpick">اختيار حساب</button></div>`}</div>
   ${s.groups.length ? `<div class="mut">المجموعات: ${s.groups.map(g => `<bdi>${esc(g.title)}</bdi>${g.left_on ? ' (خرج)' : ''}`).join('، ')}</div>` : ''}
   <h3>الكشوف المقفلة</h3>
   ${s.statements.map(x => `<div class="card row"><div><b>${esc(x.label)}</b><div class="mut">حصص ${num(x.charges)} · مدفوع ${num(x.payments)} · ${x.sent_at ? 'أُرسل' : 'لم يُرسل'}</div></div><b>${money(x.closing_balance)}</b></div>`).join('') || '<div class="card mut">لا توجد كشوف بعد.</div>'}
   <div class="row" style="align-items:center"><h3>كل العمليات</h3>${s.entries.length ? '<button class="btn ghost sm" data-a="bstucsv">تصدير</button>' : ''}</div>
   ${[...s.entries].reverse().map(e => `<div class="card row" ${e.reversed || e.reverses_id ? 'style="opacity:.6"' : ''}><div><b>${CREDIT_AR(e)}</b>${e.reverses_id ? ' <span class="pill pending">عكس</span>' : e.reversed ? ' <span class="pill rejected">ملغاة</span>' : ''}
     <div class="mut">${dayOf(e.occurred_on)}${e.group_title ? ` · <bdi>${esc(e.group_title)}</bdi>` : ''}${e.method ? ' · ' + (METHOD_AR[e.method] || '') : ''}${e.note ? ' · ' + esc(e.note) : ''}</div></div>
     <div style="text-align:end;flex:none"><b class="${bSigned(e) > 0 ? '' : 'approved'}"><bdi dir="ltr">${bSigned(e) > 0 ? '+' : '−'}${num(e.amount_qar)}</bdi></b><div class="mut">الرصيد <bdi dir="ltr">${num(e.balance_after)}</bdi></div>
      ${e.receipt_path ? `<button class="btn ghost sm" data-a="breceipt" data-v="${esc(e.receipt_path)}">الإيصال</button>` : ''}
      ${!e.reverses_id && !e.reversed && e.source !== 'session' ? `<button class="btn ghost sm" data-a="brev" data-v="${e.id}">إلغاء</button>` : ''}</div></div>`).join('') || '<div class="card mut">لا توجد عمليات.</div>'}`;
}

// ---------------------------------------------------------------- قفل الشهر
async function bMonthLoad(on) {
  const [m, p] = await Promise.all([ok(sb.rpc('billing_month', { p_on: on || null })), ok(sb.from('billing_periods').select('*').not('closed_at', 'is', null).order('starts_on', { ascending: false }).limit(12))]);
  S.bm = m; S.bmClosed = p || [];
}
function accMonth() {
  const m = S.bm; if (!m) return '<div class="card mut">جارٍ التحميل…</div>';
  const p = m.period, closed = !!p.closed_at, sent = m.rows.filter(r => r.sent_at).length, everSent = m.rows.some(r => r.first_sent_at || r.sent_at), noPhone = m.rows.filter(r => !r.phone).length;
  const rows = closed && S.bmTodo ? m.rows.filter(r => !r.sent_at) : m.rows, st = S.bStatus;
  const tabs = [...(S.bmClosed.some(x => x.starts_on === st.next_starts_on) ? [] : [{ starts_on: st.next_starts_on, label: 'الشهر الحالي' }]), ...S.bmClosed];
  return `${bNotice()}<h3>قفل الشهر</h3>
   <div class="chips">${tabs.map(x => `<button class="${p.starts_on === x.starts_on ? 'on' : ''}" data-a="bmonth" data-v="${x.starts_on}">${esc(x.label)}</button>`).join('')}</div>
   <div class="card"><div class="row"><div><b>${esc(p.label)}</b> <span class="pill ${closed ? 'approved' : 'pending'}">${closed ? 'مقفل' : 'مفتوح'}</span><div class="mut">من ${dayOf(p.starts_on)} إلى ${dayOf(p.ends_on)} · ${studAr(m.rows.length)}</div></div></div>
     <div class="mut" style="margin-top:6px">من قبل <bdi dir="ltr">${num(m.totals.opening)}</bdi> + الحصص ${num(m.totals.charges)}${Number(m.totals.adjustments) ? ` + التسويات <bdi dir="ltr">${num(m.totals.adjustments)}</bdi>` : ''} − المدفوع ${num(m.totals.payments)}</div>
     <div style="font-size:1.6rem;font-weight:700">${money(m.totals.closing)}</div>
     ${closed ? `<div class="mut">أُرسل ${sent} من ${m.rows.length}</div>` : m.can_close ? '' : `<div class="mut">يمكن القفل يوم ${dayOf(p.ends_on)}.</div>`}
     ${noPhone ? `<div class="pending mut">${studAr(noPhone)} بلا رقم هاتف.</div>` : ''}
     <div class="acts">${m.can_close ? '<button class="btn" data-a="bclose">قفل الشهر</button>' : ''}${m.rows.length ? '<button class="btn ghost" data-a="bmcsv">تصدير إلى Excel</button>' : ''}
     ${closed && !everSent && S.bmClosed[0]?.id === p.id ? '<button class="btn ghost" data-a="breopen">إعادة فتح</button>' : ''}</div></div>
   ${closed ? `<div class="chips"><button class="${S.bmTodo ? 'on' : ''}" data-a="bmtodo">لم تُرسل (${m.rows.length - sent})</button></div>` : '<div class="mut">راجع الكشوف أولًا. تظهر أزرار الإرسال بعد القفل.</div>'}
   ${rows.map(r => `<div class="card"><div class="row"><div><b>${esc(r.name)}</b>${r.sent_at ? ' <span class="pill approved">أُرسل</span>' : ''}</div><b class="${Number(r.closing) > 0 ? '' : 'approved'}">${Number(r.closing) < 0 ? 'له ' : ''}${money(Math.abs(r.closing))}</b></div>
     <div class="mut">${r.lines.map(l => `<div><bdi>${esc(l.group)}</bdi>${BTAG[l.tag] || ''}: ${num(l.hours)} × ${num(l.rate)}${l.discount ? ` (خصم ${l.discount}%)` : ''} = ${num(l.amount)}</div>`).join('')}
      ${r.adjustment_lines.map(l => `<div>${esc(l.note || 'تسوية')}: <bdi dir="ltr">${num(l.amount)}</bdi></div>`).join('')}
      <div>من قبل <bdi dir="ltr">${num(r.opening)}</bdi> · المدفوع ${num(r.payments)}</div></div>
     <div class="acts">${closed ? `${r.phone ? `<a class="btn sm ok" target="_blank" rel="noopener" style="text-decoration:none" href="${esc(waTo(r.phone, r.message))}">واتساب</a>` : '<span class="pending mut">بلا هاتف</span>'}
       <button class="btn ghost sm" data-a="bcopy" data-v="${r.student_id}">نسخ الرسالة</button>
       <button class="btn ghost sm" data-a="bsent" data-v="${r.student_id}">${r.sent_at ? 'إلغاء علامة الإرسال' : 'تم الإرسال'}</button>` : `<button class="btn ghost sm" data-a="bpreview" data-v="${r.student_id}">معاينة الرسالة</button>`}
       <button class="btn ghost sm" data-a="bstu" data-v="${r.student_id}">الكشف</button></div></div>`).join('') || `<div class="card mut">${closed && S.bmTodo ? 'أُرسلت كل الكشوف.' : 'لا توجد حركات في هذا الشهر.'}</div>`}`;
}

// بعد أي عملية: حدّث القوايم والشاشة المفتوحة
async function bAfter() {
  await loadBilling();
  if (S.bstu) await bStudentLoad(S.bstu.id);
  if (S.accTab === 'month' && S.bm) await bMonthLoad(S.bm.period.starts_on);
  render();
}
const bTry = async f => { try { await f(); } catch (e) { toast(lerr(e.message)); } };
const bStudName = id => S.bStudents.find(s => s.id === id)?.full_name || '';

Object.assign(A, {
  bblate() { S.bf.late = !S.bf.late; render(); },
  bstu(id) { return bTry(async () => { await bStudentLoad(id); render(); window.scrollTo(0, 0); }); },
  bstuback() { S.bstu = null; render(); },
  bpay(id) {
    const bal = Number((S.bBal || []).find(x => x.student_id === id)?.balance || 0), eid = crypto.randomUUID(); let path;
    formModal('دفعة: ' + esc(bStudName(id)), [
      { k: 'amount', l: 'المبلغ', t: 'number', r: 1, min: 0.5, d: bal > 0 ? bal : '' }, { k: 'method', l: 'الطريقة', o: METHODS, d: 'fawran' },
      { k: 'on', l: 'تاريخ الدفع', t: 'date', r: 1, d: bToday(), min: S.bStatus.start_on },
      { k: 'receipt', l: 'الإيصال (اختياري)', t: 'file', a: 'image/*,application/pdf' }, { k: 'note', l: 'ملاحظة (اختيارية)' }], 'تسجيل', async v => {
      try {
        if (path === undefined) path = await uploadReceipt(v.receipt, id);
        await ok(sb.rpc('billing_record_payment', { p_id: eid, p_student: id, p_amount: Number(v.amount), p_method: v.method, p_paid_on: v.on, p_receipt_path: path, p_note: v.note || null }));
      } catch (e) { throw new Error(bNet(e)); }
      await bAfter(); toast('تم تسجيل الدفعة: ' + money(v.amount));
    });
    const a = $('#mf [name=amount]'); if (a) a.step = '0.5';
  },
  badj(id) {
    const eid = crypto.randomUUID();
    formModal('تسوية: ' + esc(bStudName(id)), [{ k: 'kind', l: 'النوع', o: [['-1', 'خصم (يقلّل المطلوب)'], ['1', 'إضافة (تزيد المطلوب)']] },
      { k: 'amount', l: 'المبلغ', t: 'number', r: 1, min: 0.5 }, { k: 'note', l: 'السبب (يظهر في كشف الطالب)', r: 1 }], 'تسجيل', async v => {
      try { await ok(sb.rpc('billing_adjust', { p_id: eid, p_student: id, p_amount: Number(v.kind) * Number(v.amount), p_note: v.note })); } catch (e) { throw new Error(bNet(e)); }
      await bAfter(); toast('تم تسجيل التسوية');
    });
    const a = $('#mf [name=amount]'); if (a) a.step = '0.5';
  },
  brev(id) {
    const why = prompt('سبب الإلغاء:', ''); if (why === null) return; if (!why.trim()) return toast('يُرجى كتابة السبب.');
    return bTry(async () => { await ok(sb.rpc('admin_reverse_entry', { p_entry: id, p_reason: why.trim() })); await bAfter(); toast('أُلغيت العملية بقيد عكسي'); });
  },
  async breceipt(path) {
    const w = window.open('about:blank', '_blank'), { data, error } = await sb.storage.from('receipts').createSignedUrl(path, 300);
    if (error || !data) { if (w) w.close(); return toast('تعذّر فتح الإيصال'); } if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl;
  },
  blink(uid) {
    const p = S.profs.find(x => x.id === uid);
    if (!p || !confirm(`ربط «${S.bstu.full_name}» بحساب ${nm(p)} (${p.email || ''})؟\nسيرى صاحب هذا الحساب كشوف هذا الطالب على الموقع.`)) return;
    return bTry(async () => { await ok(sb.from('students').update({ user_id: uid }).eq('id', S.bstu.id)); closeModal(); await bAfter(); toast('تم الربط'); });
  },
  bunlink() { if (!confirm('إلغاء الربط؟ لن يرى الحساب كشوف هذا الطالب.')) return; return bTry(async () => { await ok(sb.from('students').update({ user_id: null }).eq('id', S.bstu.id)); await bAfter(); toast('أُلغي الربط'); }); },
  blinkpick(q = '') {
    const t = String(q).trim().toLowerCase(), used = new Set(S.bStudents.map(s => s.user_id).filter(Boolean));
    const hits = t.length > 1 ? S.profs.filter(p => !p.is_admin && !used.has(p.id) && (nm(p) + ' ' + (p.email || '') + ' ' + (p.phone || '')).toLowerCase().includes(t)).slice(0, 8) : [];
    openModal(`<h3 style="margin-top:0">اختيار حساب</h3><label for="blk_q">الاسم أو البريد أو الهاتف</label><input id="blk_q" value="${esc(q)}" autocomplete="off">
      ${hits.map(p => `<button class="btn ghost" style="display:block;width:100%;text-align:start;margin-bottom:6px" data-a="blink" data-v="${p.id}">${esc(nm(p))}<div class="mut"><bdi>${esc(p.email || '')}</bdi> · <bdi dir="ltr">${esc(p.phone || '')}</bdi></div></button>`).join('')}
      <div class="acts"><button class="btn ghost" data-a="close">إغلاق</button></div>`);
  },
  bstucsv() {
    const s = S.bstu;
    saveCsv(`statement-${s.id.slice(0, 8)}.csv`, [['التاريخ', 'النوع', 'المجموعة', 'الطريقة', 'المبلغ', 'الرصيد', 'ملاحظة'],
      ...s.entries.map(e => [e.occurred_on, CREDIT_AR(e) + (e.reverses_id ? ' (عكس)' : ''), e.group_title || '', METHOD_AR[e.method] || '', bSigned(e), Number(e.balance_after), e.note || ''])]);
  },
  bmonth(on) { return bTry(async () => { await bMonthLoad(on); render(); }); },
  bmtodo() { S.bmTodo = !S.bmTodo; render(); },
  bclose() {
    const m = S.bm; if (S.bmBusy) return;
    if (!confirm(`قفل ${m.period.label}؟\n${studAr(m.rows.length)}، والمطلوب ${money(m.totals.closing)}.\nبعد القفل لا تتغيّر الكشوف، وأي تعديل يُسجَّل في الشهر التالي.`)) return;
    S.bmBusy = true;
    return bTry(async () => { await ok(sb.rpc('billing_close_period', { p_period: m.period.id })); S.bmTodo = false; await bAfter(); window.scrollTo(0, 0); toast('قُفل الشهر. يمكن إرسال الكشوف الآن.'); }).finally(() => { S.bmBusy = false; });
  },
  breopen() {
    const id = S.bm.period.id;
    formModal('إعادة فتح الشهر', [{ k: 'reason', l: 'السبب (تُحذف الكشوف الحالية وتُنشأ من جديد عند القفل)', r: 1 }], 'إعادة فتح', async v => {
      const r = await sb.rpc('billing_reopen_period', { p_period: id, p_reason: v.reason }); if (r.error) throw new Error(lerr(r.error.message));
      await bAfter(); toast('أُعيد فتح الشهر');
    });
  },
  bsent(id) {
    const r = S.bm.rows.find(x => x.student_id === id), on = !r.sent_at;
    if (on && !S.bm.rows.some(x => x.first_sent_at || x.sent_at) && !confirm('بعد تعليم أول كشف بأنه أُرسل، لا يمكن إعادة فتح الشهر، حتى بعد إلغاء العلامة. هل تريد المتابعة؟')) return;
    return bTry(async () => { await ok(sb.rpc('billing_mark_sent', { p_period: S.bm.period.id, p_student: id, p_sent: on })); r.sent_at = on ? new Date().toISOString() : null; if (on) r.first_sent_at ||= r.sent_at; render(); });
  },
  async bcopy(id) { const r = S.bm.rows.find(x => x.student_id === id); try { await navigator.clipboard.writeText(r.message); toast('نُسخت الرسالة'); } catch (e) { A.bpreview(id); } },
  bpreview(id) {
    const r = S.bm.rows.find(x => x.student_id === id);
    openModal(`<h3 style="margin-top:0">رسالة ${esc(r.name)}</h3><div dir="rtl" style="white-space:pre-wrap;user-select:all;border:1px solid var(--line);border-radius:9px;padding:12px">${esc(r.message)}</div><div class="acts"><button class="btn ghost" data-a="close">إغلاق</button></div>`);
  },
  // زي شيت الإكسل: الاسم، ومبلغ كل مجموعة، والقديم، والإجمالي، والمدفوع، والباقي
  bmcsv() {
    const m = S.bm, gs = [...new Set(m.rows.flatMap(r => r.lines.map(l => l.group)))].sort();
    const row = r => [r.name, ...gs.map(g => r.lines.filter(l => l.group === g).reduce((a, l) => a + Number(l.amount), 0) || ''), Number(r.adjustments), Number(r.opening),
      Number(r.opening) + Number(r.charges) + Number(r.adjustments), Number(r.payments), Number(r.closing)];
    const t = m.totals;
    saveCsv(`madar-${m.period.ends_on.slice(0, 7)}.csv`, [['الاسم', ...gs, 'تسويات', 'من قبل', 'الإجمالي', 'المدفوع', 'الباقي'], ...m.rows.map(row),
      ['المجموع', ...gs.map(g => m.rows.reduce((a, r) => a + r.lines.filter(l => l.group === g).reduce((b, l) => b + Number(l.amount), 0), 0)), Number(t.adjustments), Number(t.opening),
        Number(t.opening) + Number(t.charges) + Number(t.adjustments), Number(t.payments), Number(t.closing)]]);
  },
});
const bNet = e => /fetch|network|load failed/i.test(e.message || '') ? 'لم يتأكد التسجيل. اضغط «تسجيل» مرة أخرى، ولن يتكرر.' : lerr(e.message);

document.addEventListener('input', e => {
  const id = e.target.id, v = e.target.value, pos = e.target.selectionStart;
  if (id === 'bbal_q') { S.bf.q = v; render(); } else if (id === 'blk_q') A.blinkpick(v); else return;
  const n = $('#' + id); n.focus(); n.setSelectionRange(pos, pos);
});
document.addEventListener('change', e => { if (e.target.id === 'bbal_g') { S.bf.g = e.target.value; render(); } });
