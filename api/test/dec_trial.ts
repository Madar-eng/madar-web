// شرط 29 ديسمبر: تجربة ديسمبر على النسخة الجديدة = 36,000 ريال والـ 62 طالب مطابقين.
// بيقرا backend/staging_dec2026_trial.sql (فيه أسماء حقيقية: على الجهاز بس، مش في الريبو) ويشغّله على SQLite محلية.
// الاستخدام: node test/dec_trial.ts ~/madar/backend/staging_dec2026_trial.sql
import { readFileSync } from 'node:fs';
import { nodeDb } from './nodedb.ts';
import { migrate, call } from '../src/rpc.ts';

const file = process.argv[2];
if (!file) { console.error('ERROR: حدد ملف التجربة'); process.exit(2); }
const sql = readFileSync(file, 'utf8');
const db = nodeDb();
migrate(db);
const rpc = (name: string, a: any) => call(db, 'dec-trial', name, a, { staging: true });
const str = (s: string) => s.replace(/''/g, "'");
let n = { students: 0, groups: 0, members: 0, sessions: 0, adjust: 0 };

const start = /update public\.billing_config set start_on = '([\d-]+)'/.exec(sql)?.[1];
rpc('staging_set_clock', { start_on: start, today: '2026-12-27' });
for (const m of sql.matchAll(/^insert into public\.students \(id, full_name\) values \('([^']+)', '((?:[^']|'')*)'\);$/gm)) {
  rpc('student_create', { id: m[1], full_name: str(m[2]) }); n.students++;
}
for (const m of sql.matchAll(/^insert into public\.class_groups \(id, title, delivery, default_rate_per_hour, weekly_slots\) values \('([^']+)', '((?:[^']|'')*)', '(\w+)', ([\d.]+), '((?:[^']|'')*)'\);$/gm)) {
  rpc('group_create', { id: m[1], title: str(m[2]), delivery: m[3], default_rate_per_hour: Number(m[4]), weekly_slots: JSON.parse(str(m[5])) }); n.groups++;
}
for (const m of sql.matchAll(/^insert into public\.group_members \(group_id, student_id, attend_mode\) values \('([^']+)', '([^']+)', '(\w+)'\);$/gm)) {
  rpc('member_upsert', { group_id: m[1], student_id: m[2], attend_mode: m[3] }); n.members++;
}
for (const m of sql.matchAll(/^select public\.billing_save_session\('([^']+)', '([^']+)', '([\d-]+)', ([\d.]+), '(\[.*\])'\) is not null;$/gm)) {
  rpc('billing_save_session', { p_session: m[1], p_group: m[2], p_date: m[3], p_hours: Number(m[4]), p_rows: JSON.parse(str(m[5])) }); n.sessions++;
}
for (const m of sql.matchAll(/^select public\.billing_adjust\('([^']+)', '([^']+)', (-?[\d.]+), '((?:[^']|'')*)', '([\d-]+)'\) is not null;$/gm)) {
  rpc('billing_adjust', { p_id: m[1], p_student: m[2], p_amount: Number(m[3]), p_note: str(m[4]), p_on: m[5] }); n.adjust++;
}
const want = new Map([...(/insert into want values (.*);/.exec(sql)?.[1] ?? '').matchAll(/\('([^']+)', (-?[\d.]+)\)/g)].map(m => [m[1], Number(m[2])]));
const expected = { students: 62, groups: 30, members: 77, sessions: 65, adjust: 6 };
for (const k of Object.keys(expected) as (keyof typeof n)[]) {
  if (n[k] !== expected[k]) { console.error(`ERROR: ${k} = ${n[k]}، المفروض ${expected[k]}`); process.exit(1); }
}
const month: any = rpc('billing_month', { p_on: '2026-12-12' });
let bad = 0;
for (const [id, amt] of want) if ((month.rows.find((r: any) => r.student_id === id)?.closing ?? 0) !== amt) bad++;
const extra = month.rows.filter((r: any) => !want.has(r.student_id) && r.closing !== 0).length;
if (want.size !== 62 || bad || extra || month.totals.closing !== 36000) {
  console.error(`❌ ديسمبر = ${month.totals.closing}، ومش مطابقين ${bad + extra} من ${want.size}`); process.exit(1);
}
// اختياري: مقارنة كل كشف ورسالته بنسخة Supabase (PARITY_OUT من run_local_billing.sh)
if (process.argv[3]) {
  const pg = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const norm = (x: any) => JSON.stringify(x, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v));
  let diff = 0;
  for (const p of pg) {
    const r = month.rows.find((x: any) => x.student_id === p.student_id);
    const same = r && r.closing === Number(p.closing) && r.message === p.message
      && norm(r.lines.map((l: any) => ({ ...l, hours: l.hours }))) === norm(p.lines.map((l: any) => ({ group: l.group, tag: l.tag, hours: Number(l.hours), rate: Number(l.rate), discount: l.discount, amount: Number(l.amount) })))
      && norm(r.adjustment_lines) === norm(p.adjustment_lines.map((l: any) => ({ note: l.note, amount: Number(l.amount) })));
    if (!same) diff++;
  }
  if (diff || pg.length !== month.rows.length) { console.error(`❌ ${diff} كشف مختلف عن Supabase (من ${pg.length})`); process.exit(1); }
  console.log(`✅ الـ ${pg.length} كشف ورسالة الواتساب مطابقين لنسخة Supabase حرف بحرف`);
}
console.log(`✅ ديسمبر على النسخة الجديدة = ${month.totals.closing} (حصص ${month.totals.charges} + تسويات ${month.totals.adjustments})، والـ ${want.size} طالب مطابقين`);
