// التحقق من توكن Cloudflare Access (Cf-Access-Jwt-Assertion): التوقيع (RS256 من certs الفريق)، والـ aud، والـ iss، والصلاحية، والإيميل.
export interface AccessEnv { ACCESS_TEAM: string; ACCESS_AUD: string; ADMIN_EMAIL: string; }
let certs: { at: number; keys: Map<string, CryptoKey> } | null = null;
async function accessKeys(team: string) {
  if (certs && Date.now() - certs.at < 3600e3) return certs.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error('certs');
  const keys = new Map<string, CryptoKey>();
  for (const k of ((await r.json()) as any).keys ?? []) {
    keys.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
  }
  certs = { at: Date.now(), keys };
  return keys;
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export async function verifyAccess(req: Request, env: AccessEnv): Promise<string | null> {
  const tok = req.headers.get('cf-access-jwt-assertion');
  if (!tok || !env.ACCESS_TEAM || !env.ACCESS_AUD || !env.ADMIN_EMAIL) return null;
  const [h, p, s] = tok.split('.');
  if (!h || !p || !s) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64u(h)));
    if (head.alg !== 'RS256') return null;
    const key = (await accessKeys(env.ACCESS_TEAM)).get(head.kid);
    if (!key || !(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(s), new TextEncoder().encode(h + '.' + p)))) return null;
    const c = JSON.parse(new TextDecoder().decode(b64u(p)));
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    const now = Date.now() / 1000;
    if (!aud.includes(env.ACCESS_AUD) || c.iss !== `https://${env.ACCESS_TEAM}` || !(c.exp > now) || (c.nbf && c.nbf > now + 60)) return null;
    const email = String(c.email ?? '').toLowerCase();
    return email && email === env.ADMIN_EMAIL.toLowerCase() ? email : null;
  } catch { return null; }
}

