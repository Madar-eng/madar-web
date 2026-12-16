// نفس سيناريو tasks/phase1_tests/test_billing.sql (014) على النسخة الجديدة. الأرقام والرسائل لازم تطلع زي Supabase بالظبط.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from './nodedb.ts';
import { suggestRate, Billing } from '../src/billing.ts';
const MSG1 = 'السلام عليكم ورحمة الله وبركاته،\n🤖 *مدار | كشف حساب يناير 2027*\n👤 *أحمد علي*\n━━━━━━━━━━━━\n📚 *Heat B1*\n\u200F1.5 ساعة × 150 = *225 ريال*\n➖ خصم: \u200F\u2066-25\u2069 ريال\n━━━━━━━━━━━━\n🧾 إجمالي شهر يناير: \u200F200 ريال\n✅ المدفوع: \u200F100 ريال\n💰 *الإجمالي المطلوب: \u200F100 ريال*\n\n💳 التحويل فورًا: *ahmedakl*\n\n_هذه رسالة مولّدة تلقائيًا من موقع مدار._';

test('حسابات المجموعات: نفس 014', () => {
  const { db, rpc, fails, today, st, gr, se, bal } = harness();
  const ok = (c: unknown, m: string) => { assert.ok(c, m); console.log('ok  ' + m); };
  const b = new Billing(db, 'x');

  // الفترات
  const pb = (d: string) => { const x = b.periodBounds(d); return x.starts_on + '|' + x.ends_on; };
  ok(pb('2027-01-15') === '2027-01-01|2027-01-27', 'أول فترة 1–27 يناير 2027');
  ok(pb('2027-01-28') === '2027-01-28|2027-02-27', '28 يناير = فترة فبراير');
  ok(pb('2027-03-01') === '2027-02-28|2027-03-27', 'مارس من 28 فبراير');
  ok(pb('2027-12-31') === '2027-12-28|2028-01-27', '31 ديسمبر = يناير 2028');
  ok((() => { try { b.periodBounds('2026-12-31'); return false; } catch (e: any) { return e.code === 'before_start'; } })(), 'قبل 1 يناير = مرفوض');

  // الأسعار (بالدرهم)
  ok(suggestRate('video_only', 11, null) === 10000 && suggestRate('live', 3, null) === 15000 && suggestRate('live', 7, null) === 15000
    && suggestRate('live', 2, null) === 20000 && suggestRate('live', 1, 'جامعة الدوحة') === 25000 && suggestRate('live', 1, 'UDST') === 25000
    && suggestRate('live', 1, ' doha  University ') === 25000 && suggestRate('live', 1, 'Some College Doha') === 30000
    && suggestRate('live', 1, 'Qatar University') === 30000, 'قواعد السعر 100/150/200/250/300');
  ok(suggestRate('live', 1, null) === null, 'فردي من غير جامعة = مفيش تخمين');

  // الطلبة والمجموعات والأعضاء
  rpc('student_create', { id: st(1), full_name: '  أحمد   علي ', phone: '55511111', university: 'Qatar University' });
  rpc('student_create', { id: st(2), full_name: 'Two', university: 'Doha University' });
  rpc('student_create', { id: st(3), full_name: 'Three', phone: '+97450000001' });
  rpc('student_create', { id: st(4), full_name: 'Video' });
  rpc('student_create', { id: st(5), full_name: 'Solo' });
  const s1 = (rpc('students_list') as any[]).find(s => s.id === st(1));
  ok(s1.full_name === 'أحمد علي' && s1.phone === '+97455511111', 'تنضيف الاسم والرقم');
  ok(fails('student_create', { full_name: 'x', phone: '12' }, 'bad_phone'), 'رقم غلط = مرفوض');
  rpc('student_create', { id: st(1), full_name: 'مكرر' });
  ok((rpc('students_list') as any[]).length === 5, 'إضافة الطالب مرتين بنفس الرقم = مرة واحدة');
  rpc('group_create', { id: gr(1), title: 'Heat B1', delivery: 'live', default_rate_per_hour: 150 });
  rpc('group_create', { id: gr(2), title: 'Telegram', delivery: 'video_only', default_rate_per_hour: 100 });
  rpc('group_create', { id: gr(3), title: 'Solo', delivery: 'live', default_rate_per_hour: 250 });
  for (const [g, s, m] of [[1, 1, 'live'], [1, 2, 'live'], [1, 3, 'live'], [1, 4, 'video'], [2, 4, 'video'], [3, 5, 'live']] as const) {
    rpc('member_upsert', { group_id: gr(g), student_id: st(s), attend_mode: m });
  }
  rpc('member_update', { group_id: gr(1), student_id: st(3), values: { rate_per_hour_override: 200 } });

  today('2027-01-10');
  ok((rpc('billing_groups') as any[]).find(x => x.title === 'Heat B1').suggested_rate === 150, 'الاقتراح بيعدّ الحضوري بس (3 + فيديو = 150)');
  ok((rpc('billing_roster', { p_group: gr(1) }) as any).rows.length === 4, 'قايمة الحصة فيها كل الأعضاء');

  // حصة ساعتين: st1 حضوري، st2 غايب، st3 سعر خاص، st4 فيديو
  const rows4 = () => [{ student_id: st(1), mode: 'live' }, { student_id: st(2), mode: 'absent' }, { student_id: st(3), mode: 'live' }, { student_id: st(4), mode: 'video' }];
  ok((rpc('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: rows4() }) as any).total === 900, 'ساعتين: 300 + 0 + 400 + 200 = 900');
  ok(bal(1) === 300 && bal(2) === 0 && bal(3) === 400 && bal(4) === 200, 'رصيد كل طالب، والغايب صفر');
  // خصم بأي نسبة (يدوي): 25% على 300 = 225، و101 أو 12.5 مرفوضين
  ok((rpc('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: rows4().map(r => r.student_id === st(1) ? { ...r, discount: 25 } : r) }) as any).total === 825 && bal(1) === 225, 'خصم 25%');
  ok(fails('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: [{ student_id: st(1), mode: 'live', discount: 101 }] }, 'bad_discount')
    && fails('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: [{ student_id: st(1), mode: 'live', discount: 12.5 }] }, 'bad_discount'), 'خصم غلط مرفوض');
  rpc('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: rows4() });
  rpc('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: rows4() });
  ok(db.all('select count(*) n from ledger_entries where session_id = ? and reverses_id is null and id not in (select reverses_id from ledger_entries where reverses_id is not null)', se(1))[0].n === 3, 'الحفظ مرتين = نفس القيود');
  ok(fails('billing_save_session', { p_session: se(2), p_group: gr(1), p_date: '2027-01-05', p_hours: 1, p_rows: [] }, 'same_day_exists'), 'حصة تانية نفس اليوم = تنبيه');
  ok(fails('billing_save_session', { p_session: se(2), p_group: gr(1), p_date: '2026-12-30', p_hours: 1, p_rows: [] }, 'before_start')
    && fails('billing_save_session', { p_session: se(2), p_group: gr(1), p_date: '2027-01-11', p_hours: 1, p_rows: [] }, 'future_date')
    && fails('billing_save_session', { p_session: se(2), p_group: gr(1), p_date: '2027-01-06', p_hours: 0.7, p_rows: [] }, 'bad_hours')
    && fails('billing_save_session', { p_session: se(2), p_group: gr(2), p_date: '2027-01-06', p_hours: 1, p_rows: [{ student_id: st(4), mode: 'live' }] }, 'no_live_here')
    && fails('billing_save_session', { p_session: se(2), p_group: gr(1), p_date: '2027-01-06', p_hours: 1, p_rows: [{ student_id: st(5), mode: 'live' }] }, 'not_a_member'),
    'تواريخ ومدد وأعضاء غلط = مرفوضين');
  ok(!db.all('select 1 from class_sessions where id = ?', se(2)).length, 'الحصة المرفوضة ما اتكتبتش (rollback)');

  // الغايب المحسوب + تغيير سعر المجموعة ما يلمسش القديم
  rpc('group_update', { id: gr(1), values: { default_rate_per_hour: 180 } });
  const r2 = rows4(); Object.assign(r2[1], { charge: true, rate: 150 });
  rpc('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 2, p_rows: r2 });
  ok(bal(2) === 300 && bal(1) === 300, 'غايب متعلّم عليه = يتحسب، والسعر الجديد ما غيّرش حصة قديمة');
  rpc('group_update', { id: gr(1), values: { default_rate_per_hour: 150 } });
  rpc('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 1.5, p_rows: rows4() });
  ok(bal(1) === 225 && bal(2) === 0 && bal(3) === 300 && bal(4) === 150, 'تعديل لساعة ونص = كل الأرصدة اتعدّلت');
  rpc('billing_save_session', { p_session: se(2), p_group: gr(1), p_date: '2027-01-06', p_hours: 1, p_recorded_only: true,
    p_rows: [{ student_id: st(4), mode: 'video' }, { student_id: st(1), mode: 'video' }] });
  ok(bal(4) === 250 && bal(1) === 325, 'حصة متسجّلة: فيديو بس بـ 100');
  rpc('billing_cancel_session', { p_session: se(2), p_reason: 'غلط' });
  ok(bal(4) === 150 && bal(1) === 225, 'إلغاء الحصة بيرجّع الأرصدة');

  // دفعات وتسويات
  rpc('billing_record_payment', { p_id: se(91), p_student: st(1), p_amount: 100, p_method: 'cash' });
  rpc('billing_record_payment', { p_id: se(91), p_student: st(1), p_amount: 100, p_method: 'cash' });
  ok(bal(1) === 125, 'الدفعة مرتين بنفس الرقم = مرة واحدة');
  rpc('billing_adjust', { p_id: se(92), p_student: st(1), p_amount: -25, p_note: 'خصم' });
  ok(bal(1) === 100, 'خصم بمبلغ');
  const nid = () => crypto.randomUUID();
  ok(fails('billing_record_payment', { p_id: nid(), p_student: st(1), p_amount: 10.3, p_method: 'cash' }, 'bad_amount')
    && fails('billing_record_payment', { p_id: nid(), p_student: st(1), p_amount: 10, p_method: 'cash', p_paid_on: '2026-12-20' }, 'before_start')
    && fails('billing_record_payment', { p_id: nid(), p_student: st(1), p_amount: 10, p_method: null }, 'method_required')
    && fails('billing_adjust', { p_id: nid(), p_student: st(1), p_amount: 10, p_note: '' }, 'reason_required'), 'دفعات وتسويات غلط = مرفوضة');
  const sessEntry = db.all('select ledger_entry_id e from session_attendance where session_id = ? and student_id = ?', se(1), st(1))[0].e;
  ok(fails('admin_reverse_entry', { p_entry: sessEntry, p_reason: 'x' }, 'use_session_edit'), 'قيد الحصة ما يتعكسش لوحده');
  ok((() => { try { db.run('update ledger_entries set amount = 1'); return false; } catch (e: any) { return /ledger_immutable/.test(e.message); } })()
    && (() => { try { db.run('delete from ledger_entries'); return false; } catch (e: any) { return /ledger_immutable/.test(e.message); } })(), 'الدفتر مفيهوش تعديل ولا مسح');

  // القفل
  const p1 = (rpc('billing_month', { p_on: '2027-01-05' }) as any).period.id;
  ok(!(rpc('billing_status') as any).due && fails('billing_close_period', { p_period: p1 }, 'too_early'), 'قبل يوم 27: مفيش تذكير ولا قفل');
  today('2027-01-27');
  ok((rpc('billing_status') as any).due, 'يوم 27: التذكير شغال');
  const closed: any = rpc('billing_close_period', { p_period: p1 });
  ok(closed.totals.closing === 550 && closed.totals.payments === 100 && closed.totals.adjustments === -25, 'إجماليات الشهر');
  if (process.env.SHOW_MSG) console.log(closed.rows.find((r: any) => r.student_id === st(1)).message);
  ok(closed.rows.find((r: any) => r.student_id === st(1)).message
    === MSG1, 'نص رسالة الواتساب');
  ok(fails('billing_save_session', { p_session: se(1), p_group: gr(1), p_date: '2027-01-05', p_hours: 1, p_rows: [] }, 'period_closed')
    && fails('billing_cancel_session', { p_session: se(1), p_reason: 'x' }, 'period_closed'), 'بعد القفل: مفيش تعديل للحصص');
  rpc('billing_record_payment', { p_id: se(93), p_student: st(3), p_amount: 50, p_method: 'fawran' });
  ok(db.all('select p.starts_on s from ledger_entries e join billing_periods p on p.id = e.period_id where e.id = ?', se(93))[0].s === '2027-01-28', 'دفعة بعد القفل = الشهر اللي بعده');
  ok(fails('billing_reopen_period', { p_period: p1, p_reason: ' ' }, 'reason_required'), 'إعادة الفتح محتاجة سبب');
  rpc('billing_reopen_period', { p_period: p1, p_reason: 'حصة مسا يوم 27' });
  const pr = db.all('select * from billing_periods where id = ?', p1)[0];
  ok(pr.reopen_reason === 'حصة مسا يوم 27' && pr.reopened_at && !pr.closed_at
    && db.all("select 1 from audit_log where action = 'billing_reopen_period' and data like '%حصة مسا يوم 27%'").length === 1, 'إعادة الفتح: السبب في الفترة وفي audit_log');
  rpc('billing_close_period', { p_period: p1 });
  rpc('billing_mark_sent', { p_period: p1, p_student: st(1) });
  ok(fails('billing_reopen_period', { p_period: p1, p_reason: 'x' }, 'already_sent'), 'فتح الشهر: ينفع قبل الإرسال بس');
  rpc('billing_mark_sent', { p_period: p1, p_student: st(1), p_sent: false });
  const t1 = db.all('select * from statements where period_id = ? and student_id = ?', p1, st(1))[0];
  ok(t1.sent_at == null && t1.first_sent_at && fails('billing_reopen_period', { p_period: p1, p_reason: 'x' }, 'already_sent'), 'شيل علامة الإرسال ما بيفتحش الشهر');

  // الشهر التاني: الترحيل + عكس دفعة من شهر مقفول
  today('2027-02-27');
  rpc('billing_save_session', { p_session: se(3), p_group: gr(1), p_date: '2027-01-28', p_hours: 1, p_rows: rows4() });
  rpc('admin_reverse_entry', { p_entry: se(91), p_reason: 'الدفعة اتسجلت غلط' });
  ok(fails('admin_reverse_entry', { p_entry: se(91), p_reason: 'تاني' }, 'already_reversed'), 'العكس مرة واحدة بس');
  const feb: any = rpc('billing_close_period', { p_period: (rpc('billing_month') as any).period.id });
  const f1 = feb.rows.find((r: any) => r.student_id === st(1));
  ok(f1.opening === 100 && f1.charges === 150 && f1.adjustments === 100 && f1.closing === 350, 'الترحيل، وعكس قيد قديم = تسوية');
  const bad = db.all(`select t.student_id from statements t join billing_periods tp on tp.id = t.period_id
    where t.closing_balance <> (select sum(case when entry_type = 'charge' then amount else -amount end) from ledger_entries e join billing_periods p on p.id = e.period_id
      where e.student_id = t.student_id and p.starts_on <= tp.starts_on)`);
  ok(bad.length === 0, 'كل كشف = مجموع قيوده');
  const jan = db.all('select payments, closing_balance from statements where student_id = ? and period_id = ?', st(1), p1)[0];
  ok(jan.payments === 10000 && jan.closing_balance === 10000, 'كشف يناير ما اتغيّرش');

  // الأعضاء
  ok(fails('member_delete', { group_id: gr(1), student_id: st(1) }, 'has_sessions'), 'عضو ليه حصص ما يتشالش (بيتسجّل خروج بس)');
  ok((rpc('member_has_sessions', { group_id: gr(3), student_id: st(5) }) === false), 'عضو من غير حصص');
  rpc('member_delete', { group_id: gr(3), student_id: st(5) });
  ok(!db.all('select 1 from group_members where group_id = ? and student_id = ?', gr(3), st(5)).length, 'يتشال لو مالوش حصص');
  ok(db.all('select count(*) n from audit_log')[0].n > 20, 'كل كتابة متسجّلة في audit_log');
  ok((() => { try { db.run('delete from audit_log'); return false; } catch (e: any) { return /audit_immutable/.test(e.message); } })(), 'audit_log ما يتمسحش');
});

test('الإنتاج: مفيش تغيير لتاريخ النهارده', () => {
  const { fails } = harness({ staging: false });
  assert.ok(fails('staging_set_clock', { today: '2027-01-27' }, 'not_found'));
});
