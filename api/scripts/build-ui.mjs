// بيجهّز public/: صفحة الحسابات + نفس ملفات الشاشات من madar-web (من غير نسخ يدوي).
// الستايل والأدوات المشتركة بيتاخدوا من admin.html نفسه، عشان الشكل يفضل واحد.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
const web = new URL('../../', import.meta.url), ui = new URL('../ui/', import.meta.url), out = new URL('../public/', import.meta.url);
rmSync(out, { recursive: true, force: true }); mkdirSync(out);
const admin = readFileSync(new URL('admin.html', web), 'utf8');
const style = admin.slice(admin.indexOf('<style>'), admin.indexOf('</style>') + 8);
const a = admin.indexOf('const $=s=>'), b = admin.indexOf('async function boot(){');
if (style.length < 100 || a < 0 || b < a) throw new Error('admin.html اتغيّر: راجع build-ui.mjs');
writeFileSync(new URL('billing.html', out), readFileSync(new URL('billing.html', ui), 'utf8').replace('<!--ADMIN_STYLE-->', style));
writeFileSync(new URL('billing-core.js', out), '// متولّد من admin.html (scripts/build-ui.mjs)\n' + admin.slice(a, b) + readFileSync(new URL('billing-core-tail.js', ui), 'utf8'));
for (const f of ['sb-shim.js', 'billing-cf.js', 'billing-content.js', 'billing-quiz.js', 'billing-support.js', 'billing-learn.js', 'billing-security.js', 'billing-signup.js', 'learn.html', 'learn.js', 'learn-more.js', 'trial.html', 'trial.js', 'scenario-close.js', 'seed-demo.js']) copyFileSync(new URL(f, ui), new URL(f, out));
// عارض الـ PDF في صفحة الطالب (عشان العلامة المائية تترسم على الصفحة نفسها)
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) copyFileSync(new URL('../node_modules/pdfjs-dist/build/' + f, import.meta.url), new URL(f, out));
for (const f of ['admin-ledger.js', 'admin-billing.js', 'admin-month.js']) copyFileSync(new URL(f, web), new URL(f, out));
writeFileSync(new URL('index.html', out), '<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/billing">');
console.log('public/ جاهز');
