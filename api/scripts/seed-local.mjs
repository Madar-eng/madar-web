// بيانات وهمية للتجربة على wrangler dev بس (localhost). مفيش أسماء حقيقية.
const base = process.argv[2] || 'http://localhost:8787';
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(base)) throw new Error('localhost بس');
const rpc = async (n, a) => { const r = await fetch(base + '/api/rpc/' + n, { method: 'POST', headers: { origin: base, 'content-type': 'application/json' }, body: JSON.stringify(a) });
  const j = await r.json(); if (j.error) throw new Error(n + ': ' + j.error); return j.data; };
const id = () => crypto.randomUUID();
await rpc('staging_set_clock', { start_on: '2026-11-28', today: '2026-12-27' });
const S = []; for (const n of ['طالب تجربة 1', 'طالب تجربة 2', 'طالب تجربة 3', 'طالب تجربة 4']) S.push((await rpc('student_create', { id: id(), full_name: n, phone: '5550000' + S.length, university: S.length === 3 ? 'Doha University' : 'Qatar University' })).id);
const A = id(), B = id();
await rpc('group_create', { id: A, title: 'Trial Group A', delivery: 'live', default_rate_per_hour: 150, weekly_slots: [{ day: 'sun', time: '12:30' }] });
await rpc('group_create', { id: B, title: 'Trial Group B', delivery: 'live', default_rate_per_hour: 250 });
for (const [g, s, m] of [[A, 0, 'live'], [A, 1, 'video'], [A, 2, 'live'], [B, 3, 'live']]) await rpc('member_upsert', { group_id: g, student_id: S[s], attend_mode: m });
await rpc('billing_save_session', { p_session: id(), p_group: A, p_date: '2026-12-01', p_hours: 2, p_rows: [{ student_id: S[0], mode: 'live' }, { student_id: S[1], mode: 'video' }, { student_id: S[2], mode: 'live' }] });
await rpc('billing_save_session', { p_session: id(), p_group: A, p_date: '2026-12-08', p_hours: 1, p_rows: [{ student_id: S[0], mode: 'absent', charge: true }, { student_id: S[1], mode: 'video' }, { student_id: S[2], mode: 'live' }] });
await rpc('billing_save_session', { p_session: id(), p_group: B, p_date: '2026-12-09', p_hours: 1.5, p_rows: [{ student_id: S[3], mode: 'live' }] });
await rpc('billing_record_payment', { p_id: id(), p_student: S[0], p_amount: 100, p_method: 'cash', p_paid_on: '2026-12-10' });
await rpc('billing_adjust', { p_id: id(), p_student: S[2], p_amount: -50, p_note: 'خصم تجربة' });
console.log('ok', JSON.stringify((await rpc('billing_month', {})).totals));
