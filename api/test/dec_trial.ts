// شرط 29 ديسمبر: تجربة ديسمبر على النسخة الجديدة = 36,000 ريال والـ 62 طالب مطابقين.
// بيقرا backend/staging_dec2026_trial.sql (فيه أسماء حقيقية: على الجهاز بس، مش في الريبو) ويشغّله على SQLite محلية.
// الاستخدام: node test/dec_trial.ts ~/madar/backend/staging_dec2026_trial.sql
import { readFileSync } from 'node:fs';
import { nodeDb } from './nodedb.ts';
import { migrate, call } from '../src/rpc.ts';
import { parseTrial, checkMonth } from './trial_calls.ts';

const file = process.argv[2];
if (!file) { console.error('ERROR: حدد ملف التجربة'); process.exit(2); }
const sql = readFileSync(file, 'utf8');
const db = nodeDb();
migrate(db);
const rpc = (name: string, a: any) => call(db, 'dec-trial', name, a, { staging: true });
let parsed!: ReturnType<typeof parseTrial>;
try { parsed = parseTrial(sql); } catch (e) { console.error('ERROR: ' + (e as Error).message); process.exit(1); }
for (const [name, a] of parsed.calls) rpc(name, a);
const month: any = rpc('billing_month', { p_on: '2026-12-12' });
const res = checkMonth(month, parsed.want);
if (!res.ok) { console.error(`❌ ديسمبر = ${res.total}، ومش مطابقين ${res.bad} من ${res.students}`); process.exit(1); }
const want = new Map(parsed.want);
// اختياري: مقارنة كل كشف ورسالته بنسخة Supabase (PARITY_OUT من run_local_billing.sh)
if (process.argv[3]) {
  const pg = JSON.parse(readFileSync(process.argv[3], 'utf8'));
  const norm = (x: any) => JSON.stringify(x, (k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v));
  let diff = 0;
  for (const p of pg) {
    const r = month.rows.find((x: any) => x.student_id === p.student_id);
    const same = r && r.closing === Number(p.closing)   // نص الرسالة اتغيّر على Cloudflare (شكل الجدول، 16 ديسمبر)، فبنقارن الأرقام والسطور بس
      && norm(r.lines.map((l: any) => ({ ...l, hours: l.hours }))) === norm(p.lines.map((l: any) => ({ group: l.group, tag: l.tag, hours: Number(l.hours), rate: Number(l.rate), discount: l.discount, amount: Number(l.amount) })))
      && norm(r.adjustment_lines) === norm(p.adjustment_lines.map((l: any) => ({ note: l.note, amount: Number(l.amount) })));
    if (!same) diff++;
  }
  if (diff || pg.length !== month.rows.length) { console.error(`❌ ${diff} كشف مختلف عن Supabase (من ${pg.length})`); process.exit(1); }
  console.log(`✅ الـ ${pg.length} كشف مطابقين لنسخة Supabase (الأرقام وكل السطور)`);
}
console.log(`✅ ديسمبر على النسخة الجديدة = ${month.totals.closing} (حصص ${month.totals.charges} + تسويات ${month.totals.adjustments})، والـ ${want.size} طالب مطابقين`);
