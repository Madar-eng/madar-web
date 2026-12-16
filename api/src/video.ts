// OTP من VdoCipher بالعلامة المائية (نفس شكل backend/get-otp.ts). المفتاح VDOCIPHER_API_SECRET بيتحط من أحمد بـ `wrangler secret put` بس.
export async function vdoOtp(secret: string, videoId: string, wm: { text: string; color: string; alpha: number }) {
  if (!/^[0-9a-f]{32}$/i.test(videoId)) return null;
  const clean = (v: string) => v.replace(/['"\\]/g, '');
  const hex = '0x' + String(wm.color).replace('#', '').toUpperCase().slice(0, 6), alpha = wm.alpha.toFixed(2);
  const mark = (text: string, size: number, interval: number, skip: number) =>
    `{'type':'rtext','text':'${clean(text)}','alpha':'${alpha}','color':'${hex}','size':'${size}','interval':'${interval}','skip':'${skip}'}`;
  const annotate = '[' + [mark(wm.text || 'student', 16, 5000, 2000), mark(`${wm.text || 'student'} • {ip}`, 12, 9000, 6000)].join(',') + ']';
  const r = await fetch(`https://dev.vdocipher.com/api/videos/${encodeURIComponent(videoId)}/otp`, {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Apisecret ${secret}` },
    body: JSON.stringify({ ttl: 300, annotate }),
  });
  if (!r.ok) return null;
  const o: any = await r.json().catch(() => null);
  return o?.otp && o?.playbackInfo ? { otp: String(o.otp), playbackInfo: String(o.playbackInfo) } : null;
}
