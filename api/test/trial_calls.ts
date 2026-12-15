// بيحوّل ملف تجربة ديسمبر (backend/staging_dec2026_trial.sql، فيه أسماء حقيقية) لقايمة نداءات.
// بيستخدمه dec_trial.ts (محلي) وscripts/trial-json.ts (ملف لصفحة /trial على staging). الناتج ما يتحفظش في الريبو.
export type TrialCall = [string, Record<string, unknown>];
export const TRIAL_EXPECTED = { students: 62, groups: 30, members: 77, sessions: 65, adjust: 6 };

export function parseTrial(sql: string) {
  const str = (s: string) => s.replace(/''/g, "'");
  const calls: TrialCall[] = [];
  const n = { students: 0, groups: 0, members: 0, sessions: 0, adjust: 0 };
  const start = /update public\.billing_config set start_on = '([\d-]+)'/.exec(sql)?.[1];
  calls.push(['staging_set_clock', { start_on: start, today: '2026-12-27' }]);
  for (const m of sql.matchAll(/^insert into public\.students \(id, full_name\) values \('([^']+)', '((?:[^']|'')*)'\);$/gm)) {
    calls.push(['student_create', { id: m[1], full_name: str(m[2]) }]); n.students++;
  }
  for (const m of sql.matchAll(/^insert into public\.class_groups \(id, title, delivery, default_rate_per_hour, weekly_slots\) values \('([^']+)', '((?:[^']|'')*)', '(\w+)', ([\d.]+), '((?:[^']|'')*)'\);$/gm)) {
    calls.push(['group_create', { id: m[1], title: str(m[2]), delivery: m[3], default_rate_per_hour: Number(m[4]), weekly_slots: JSON.parse(str(m[5])) }]); n.groups++;
  }
  for (const m of sql.matchAll(/^insert into public\.group_members \(group_id, student_id, attend_mode\) values \('([^']+)', '([^']+)', '(\w+)'\);$/gm)) {
    calls.push(['member_upsert', { group_id: m[1], student_id: m[2], attend_mode: m[3] }]); n.members++;
  }
  for (const m of sql.matchAll(/^select public\.billing_save_session\('([^']+)', '([^']+)', '([\d-]+)', ([\d.]+), '(\[.*\])'\) is not null;$/gm)) {
    calls.push(['billing_save_session', { p_session: m[1], p_group: m[2], p_date: m[3], p_hours: Number(m[4]), p_rows: JSON.parse(str(m[5])) }]); n.sessions++;
  }
  for (const m of sql.matchAll(/^select public\.billing_adjust\('([^']+)', '([^']+)', (-?[\d.]+), '((?:[^']|'')*)', '([\d-]+)'\) is not null;$/gm)) {
    calls.push(['billing_adjust', { p_id: m[1], p_student: m[2], p_amount: Number(m[3]), p_note: str(m[4]), p_on: m[5] }]); n.adjust++;
  }
  const want: [string, number][] = [...(/insert into want values (.*);/.exec(sql)?.[1] ?? '').matchAll(/\('([^']+)', (-?[\d.]+)\)/g)].map(m => [m[1], Number(m[2])]);
  for (const k of Object.keys(TRIAL_EXPECTED) as (keyof typeof n)[]) {
    if (n[k] !== TRIAL_EXPECTED[k]) throw new Error(`${k} = ${n[k]}، المفروض ${TRIAL_EXPECTED[k]}`);
  }
  if (want.length !== 62) throw new Error(`want = ${want.length}، المفروض 62`);
  return { calls, want };
}

// نفس فحص شرط 29 ديسمبر: المجموع 36000 وكل طالب مطابق، ومفيش حد زيادة عليه فلوس
export function checkMonth(month: any, want: [string, number][]) {
  const w = new Map(want);
  let bad = 0;
  for (const [id, amt] of w) if ((month.rows.find((r: any) => r.student_id === id)?.closing ?? 0) !== amt) bad++;
  bad += month.rows.filter((r: any) => !w.has(r.student_id) && r.closing !== 0).length;
  return { ok: !bad && month.totals.closing === 36000, total: month.totals.closing, bad, students: w.size };
}
