// بيكتب ملف نداءات تجربة ديسمبر لصفحة /trial على staging. الملف فيه أسماء حقيقية: يفضل على الجهاز، ويتمسح بعد التجربة.
// الاستخدام: node scripts/trial-json.ts ~/madar/backend/staging_dec2026_trial.sql <ملف الناتج>
import { readFileSync, writeFileSync } from 'node:fs';
import { parseTrial } from '../test/trial_calls.ts';
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('ERROR: حدد ملف التجربة وملف الناتج'); process.exit(2); }
const { calls, want } = parseTrial(readFileSync(src, 'utf8'));
writeFileSync(out, JSON.stringify({ calls, want }));
console.log(`✅ ${calls.length} نداء و${want.length} طالب في ${out}`);
