// مواعيد الصلاة في الدوحة (حساب فلكي تقريبي ±2 دقيقة): الظهر والعصر (المِثل) والمغرب، والعشاء بعد المغرب بساعة ونص (زي تقويم قطر).
const LAT = 25.2854, LNG = 51.531, TZ = 3;
const rad = (d: number) => (d * Math.PI) / 180, deg = (r: number) => (r * 180) / Math.PI;
const fix = (a: number, b: number) => { a = a - b * Math.floor(a / b); return a < 0 ? a + b : a; };

function sun(jd: number) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360), q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * Math.sin(rad(g)) + 0.02 * Math.sin(rad(2 * g)), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(deg(Math.atan2(Math.cos(rad(e)) * Math.sin(rad(L)), Math.cos(rad(L)))) / 15, 24);
  return { decl: deg(Math.asin(Math.sin(rad(e)) * Math.sin(rad(L)))), eqt: q / 15 - RA };
}

// بيرجّع الدقايق من نص الليل بتوقيت الدوحة
export function prayerTimes(date: string): { dhuhr: number; asr: number; maghrib: number; isha: number } {
  const [y, m, d] = date.split('-').map(Number);
  const jd = Date.UTC(y, m - 1, d) / 864e5 + 2440587.5 - LNG / (15 * 24);
  const { decl, eqt } = sun(jd + 0.5);
  let e = eqt; while (e > 12) e -= 24; while (e < -12) e += 24;
  const noon = 12 + TZ - LNG / 15 - e;
  const T = (angle: number) => deg(Math.acos((-Math.sin(rad(angle)) - Math.sin(rad(decl)) * Math.sin(rad(LAT))) / (Math.cos(rad(decl)) * Math.cos(rad(LAT))))) / 15;
  const asrAngle = -deg(Math.atan(1 / (1 + Math.tan(rad(Math.abs(LAT - decl))))));
  const min = (h: number) => Math.round(h * 60);
  const maghrib = min(noon + T(0.833));
  return { dhuhr: min(noon), asr: min(noon + T(asrAngle)), maghrib, isha: maghrib + 90 };
}
