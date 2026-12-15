// تجربة قفل الشهر ببيانات وهمية (مفيش أسماء حقيقية). بتشتغل من صفحة /trial على staging، ومن node على wrangler dev.
// api = { rpc(name, args) -> data أو Error فيه كود الخطأ، wipe(), log(text, cls) }
const S1 = '00000000-0000-4000-8000-0000000000a1', S2 = '00000000-0000-4000-8000-0000000000a2', S3 = '00000000-0000-4000-8000-0000000000a3';
const G1 = '00000000-0000-4000-8000-0000000000b1', G2 = '00000000-0000-4000-8000-0000000000b2';
const sid = n => '00000000-0000-4000-8000-0000000000c' + n;
const pid = n => '00000000-0000-4000-8000-0000000000d' + n;
const N = { [S1]: 'طالب تجريبي أول', [S2]: 'طالب تجريبي ثانٍ', [S3]: 'طالب تجريبي ثالث' };

export async function closeScenario(api) {
  const { rpc, log } = api;
  let fails = 0;
  const ok = (cond, text) => { if (!cond) fails++; log((cond ? '✅ ' : '❌ ') + text, cond ? '' : 'bad'); return cond; };
  const err = async (code, name, args, text) => {
    try { await rpc(name, args); return ok(false, `${text} (المفروض يرفض بـ ${code}، واتقبل)`); }
    catch (e) { return ok(String(e.message).includes(code), `${text}: ${String(e.message).split(' (')[0]}`); }
  };
  const row = (m, s) => m.rows.find(r => r.student_id === s);

  await api.wipe(); log('اتمسحت البيانات.');
  await rpc('staging_set_clock', { start_on: '2027-01-01', today: '2027-01-10' });
  for (const s of [S1, S2, S3]) await rpc('student_create', { id: s, full_name: N[s] });
  await rpc('group_create', { id: G1, title: 'Trial Calc A', delivery: 'live', default_rate_per_hour: 100, weekly_slots: [] });
  await rpc('group_create', { id: G2, title: 'Trial Physics B', delivery: 'live', default_rate_per_hour: 150, weekly_slots: [] });
  for (const [g, s] of [[G1, S1], [G1, S2], [G2, S2], [G2, S3]]) await rpc('member_upsert', { group_id: g, student_id: s, attend_mode: 'live' });

  await err('before_start', 'billing_save_session', { p_session: sid(0), p_group: G1, p_date: '2026-12-20', p_hours: 1, p_rows: [{ student_id: S1, mode: 'live' }] },
    'مفيش حاجة قبل 1 يناير (حصة يوم 20 ديسمبر)');
  await rpc('billing_save_session', { p_session: sid(1), p_group: G1, p_date: '2027-01-05', p_hours: 2,
    p_rows: [{ student_id: S1, mode: 'live' }, { student_id: S2, mode: 'live', discount: 50 }] });
  await rpc('billing_save_session', { p_session: sid(2), p_group: G2, p_date: '2027-01-08', p_hours: 1.5,
    p_rows: [{ student_id: S2, mode: 'live' }, { student_id: S3, mode: 'absent', charge: true }] });
  await rpc('billing_save_session', { p_session: sid(3), p_group: G2, p_date: '2027-01-09', p_hours: 1,
    p_rows: [{ student_id: S2, mode: 'live' }, { student_id: S3, mode: 'absent' }] });
  await rpc('billing_adjust', { p_id: pid(1), p_student: S1, p_amount: -50, p_note: 'خصم تجريبي', p_on: '2027-01-09' });
  await rpc('billing_record_payment', { p_id: pid(2), p_student: S2, p_amount: 100, p_method: 'cash', p_paid_on: '2027-01-10' });

  let m = await rpc('billing_month', { p_on: '2027-01-01' });
  const per = m.period;
  ok(per.starts_on === '2027-01-01' && per.ends_on === '2027-01-27' && per.label === 'يناير 2027', `شهر يناير: من ${per.starts_on} لـ ${per.ends_on} (${per.label})`);
  ok(!m.can_close, 'يوم 10 يناير: زرار القفل مش ظاهر');
  await err('too_early', 'billing_close_period', { p_period: per.id }, 'القفل قبل 27 يناير بيترفض');

  await rpc('staging_set_clock', { today: '2027-01-27' });
  m = await rpc('billing_month', { p_on: '2027-01-01' });
  ok(m.can_close, 'يوم 27 يناير: القفل متاح');
  const t0 = Date.now();
  m = await rpc('billing_close_period', { p_period: per.id });
  ok(!m.open && m.rows.length === 3, `اتقفل يناير (${Date.now() - t0} ms)، و3 كشوف`);
  ok(m.totals.closing === 750 && m.totals.opening === 0, `المجموع ${m.totals.closing} (المفروض 750)، والباقي من قبل 1 يناير ${m.totals.opening} (المفروض 0)`);
  const want = { [S1]: 150, [S2]: 375, [S3]: 225 };
  for (const s of [S1, S2, S3]) ok(row(m, s)?.closing === want[s], `${N[s]}: ${row(m, s)?.closing} (المفروض ${want[s]})`);
  const H = 'السلام عليكم ورحمة الله وبركاته،\n🤖 *مدار | كشف حساب يناير 2027*\n👤 *', BAR = '━━━━━━━━━━━━', R = '\u200F', PAY = '\n\n💳 التحويل فورًا: *ahmedakl*\n\n_هذه رسالة مولّدة تلقائيًا من موقع مدار._';
  const msg = {
    [S1]: `${H}${N[S1]}*\n${BAR}\n📚 *Trial Calc A*\n${R}2 ساعة × 100 = *200 ريال*\n➖ خصم تجريبي: ${R}\u2066-50\u2069 ريال\n${BAR}\n🧾 إجمالي شهر يناير: ${R}150 ريال\n💰 *الإجمالي المطلوب: ${R}150 ريال*${PAY}`,
    [S2]: `${H}${N[S2]}*\n${BAR}\n📚 *Trial Calc A*\n${R}2 ساعة × 100 (خصم 50%) = *100 ريال*\n📚 *Trial Physics B*\n${R}2.5 ساعة × 150 = *375 ريال*\n${BAR}\n🧾 إجمالي شهر يناير: ${R}475 ريال\n✅ المدفوع: ${R}100 ريال\n💰 *الإجمالي المطلوب: ${R}375 ريال*${PAY}`,
    [S3]: `${H}${N[S3]}*\n${BAR}\n📚 *Trial Physics B* (غياب محسوب)\n${R}1.5 ساعة × 150 = *225 ريال*\n${BAR}\n🧾 إجمالي شهر يناير: ${R}225 ريال\n💰 *الإجمالي المطلوب: ${R}225 ريال*${PAY}`,
  };
  for (const s of [S1, S2, S3]) {
    const got = row(m, s)?.message;
    if (!ok(got === msg[s], `رسالة الواتساب لـ ${N[s]} مطابقة حرف بحرف`)) log('اللي طلع:\n' + got, 'bad');
  }

  await err('period_closed', 'billing_save_session', { p_session: sid(4), p_group: G1, p_date: '2027-01-20', p_hours: 1, p_rows: [{ student_id: S1, mode: 'live' }] },
    'حصة جديدة في يناير بعد القفل بتترفض');
  await rpc('billing_reopen_period', { p_period: per.id, p_reason: 'تجربة إعادة الفتح' });
  m = await rpc('billing_month', { p_on: '2027-01-01' });
  ok(m.open && m.totals.closing === 750, 'إعادة الفتح بسبب شغالة، والأرقام زي ما هي');
  m = await rpc('billing_close_period', { p_period: per.id });
  await rpc('billing_mark_sent', { p_period: per.id, p_student: S1 });
  await err('already_sent', 'billing_reopen_period', { p_period: per.id, p_reason: 'تجربة' }, 'بعد «تم الإرسال» إعادة الفتح بتترفض');

  await rpc('staging_set_clock', { today: '2027-02-03' });
  await rpc('billing_save_session', { p_session: sid(5), p_group: G1, p_date: '2027-01-30', p_hours: 1, p_rows: [{ student_id: S1, mode: 'live' }] });
  await rpc('billing_record_payment', { p_id: pid(3), p_student: S3, p_amount: 225, p_method: 'transfer', p_paid_on: '2027-02-01' });
  m = await rpc('billing_month', { p_on: '2027-01-30' });
  ok(m.period.starts_on === '2027-01-28' && m.period.label === 'فبراير 2027', `الشهر اللي بعده: من ${m.period.starts_on} (${m.period.label})`);
  const feb = { [S1]: [150, 250], [S2]: [375, 375], [S3]: [225, 0] };
  for (const s of [S1, S2, S3]) {
    const r = row(m, s);
    ok(r && r.opening === feb[s][0] && r.closing === feb[s][1], `${N[s]} في فبراير: من قبل ${r?.opening} والمطلوب ${r?.closing} (المفروض ${feb[s][0]} و${feb[s][1]})`);
  }
  await rpc('staging_set_clock', { today: '2027-02-27' });
  const t1 = Date.now();
  m = await rpc('billing_close_period', { p_period: m.period.id });
  ok(m.totals.closing === 625, `قفل فبراير (${Date.now() - t1} ms): المجموع ${m.totals.closing} (المفروض 625)`);

  await api.wipe(); log('اتمسحت البيانات التجريبية، والحسابات رجعت فاضية.');
  log(fails ? `❌ ${fails} فحص فشل` : '✅ تجربة قفل الشهر كلها نجحت', fails ? 'bad' : 'ok');
  return fails;
}

// تجربة النسخة الاحتياطية: بيانات وهمية ← قفل يناير ← نسخة على R2 ← مسح ← رجوع منها ← لازم كل حاجة ترجع زي ما كانت.
export async function backupScenario(api) {
  const { rpc, log } = api;
  let fails = 0;
  const ok = (cond, text) => { if (!cond) fails++; log((cond ? '✅ ' : '❌ ') + text, cond ? '' : 'bad'); return cond; };
  const snap = async () => JSON.stringify([await rpc('students_list', {}), await rpc('billing_balances', {}), await rpc('closed_periods', {}),
    await rpc('recent_sessions', {}), await rpc('billing_month', { p_on: '2027-01-01' })]);

  await api.wipe(); log('اتمسحت البيانات.');
  await rpc('staging_set_clock', { start_on: '2027-01-01', today: '2027-01-10' });
  for (const s of [S1, S2, S3]) await rpc('student_create', { id: s, full_name: N[s] });
  await rpc('group_create', { id: G1, title: 'Trial Calc A', delivery: 'live', default_rate_per_hour: 100, weekly_slots: [] });
  for (const s of [S1, S2, S3]) await rpc('member_upsert', { group_id: G1, student_id: s, attend_mode: 'live' });
  await rpc('billing_save_session', { p_session: sid(1), p_group: G1, p_date: '2027-01-05', p_hours: 2,
    p_rows: [{ student_id: S1, mode: 'live' }, { student_id: S2, mode: 'live', discount: 50 }, { student_id: S3, mode: 'absent', charge: true }] });
  await rpc('billing_record_payment', { p_id: pid(2), p_student: S2, p_amount: 100, p_method: 'cash', p_paid_on: '2027-01-10' });
  await rpc('staging_set_clock', { today: '2027-01-27' });
  const per = (await rpc('billing_month', { p_on: '2027-01-01' })).period;
  await rpc('billing_close_period', { p_period: per.id });
  await rpc('billing_mark_sent', { p_period: per.id, p_student: S1 });
  const before = await snap();
  log('اتعملت بيانات وهمية واتقفل يناير.');

  const b = await api.backupNow();
  ok(b && b.size > 0, `اتعملت نسخة على R2: ${b.key} (${b.size} بايت)`);
  await api.wipe();
  ok((await rpc('students_list', {})).length === 0, 'بعد المسح: مفيش طلبة');
  const t0 = Date.now();
  const counts = await api.restore(b.key);
  ok(counts.students === 3 && counts.ledger_entries > 0, `الرجوع من النسخة (${Date.now() - t0} ms): ${counts.students} طلبة و${counts.ledger_entries} قيد و${counts.statements} كشف`);
  ok((await snap()) === before, 'كل حاجة رجعت زي ما كانت بالظبط (الطلبة والأرصدة والكشوف والحصص و«تم الإرسال»)');
  try { await rpc('billing_reopen_period', { p_period: per.id, p_reason: 'تجربة' }); ok(false, 'إعادة الفتح بعد «تم الإرسال» لازم تترفض بعد الرجوع'); }
  catch (e) { ok(String(e.message).includes('already_sent'), 'القواعد شغالة بعد الرجوع (إعادة الفتح بعد «تم الإرسال» بتترفض)'); }

  await api.wipe(); log('اتمسحت البيانات التجريبية، والحسابات رجعت فاضية. (النسخة نفسها فاضلة على R2، وهتتكتب فوقها نسخة الليلة.)');
  log(fails ? `❌ ${fails} فحص فشل` : '✅ تجربة النسخة الاحتياطية كلها نجحت', fails ? 'bad' : 'ok');
  return fails;
}
