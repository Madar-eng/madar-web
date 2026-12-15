// توكن Access: مقبول بس لو موقّع من الفريق، وللتطبيق ده، ولإيميل أحمد، ولسه صالح.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verifyAccess } from '../src/access.ts';

test('Cloudflare Access', async () => {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const other = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', alg: 'RS256' };
  globalThis.fetch = (async (u: string) => { assert.equal(u, 'https://team.cloudflareaccess.com/cdn-cgi/access/certs'); return new Response(JSON.stringify({ keys: [jwk] })); }) as any;
  const env = { ACCESS_TEAM: 'team.cloudflareaccess.com', ACCESS_AUD: 'aud1', ADMIN_EMAIL: 'Admin@Example.com' };
  const b64 = (x: unknown) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
  const tok = async (claims: any, key = kp.privateKey, kid = 'k1') => {
    const h = b64({ alg: 'RS256', kid }), p = b64(claims);
    const sig = Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(h + '.' + p))).toString('base64url');
    return h + '.' + p + '.' + sig;
  };
  const now = Math.floor(Date.now() / 1000);
  const good = { aud: ['aud1'], iss: 'https://team.cloudflareaccess.com', email: 'admin@example.com', exp: now + 600, nbf: now - 10 };
  const req = (t?: string) => new Request('https://billing.example/', { headers: t ? { 'cf-access-jwt-assertion': t } : {} });
  assert.equal(await verifyAccess(req(await tok(good)), env), 'admin@example.com', 'توكن سليم');
  assert.equal(await verifyAccess(req(), env), null, 'من غير توكن');
  assert.equal(await verifyAccess(req(await tok({ ...good, email: 'other@example.com' })), env), null, 'إيميل تاني');
  assert.equal(await verifyAccess(req(await tok({ ...good, aud: ['aud2'] })), env), null, 'تطبيق تاني');
  assert.equal(await verifyAccess(req(await tok({ ...good, iss: 'https://evil.cloudflareaccess.com' })), env), null, 'فريق تاني');
  assert.equal(await verifyAccess(req(await tok({ ...good, exp: now - 1 })), env), null, 'منتهي');
  assert.equal(await verifyAccess(req(await tok(good, other.privateKey)), env), null, 'توقيع مزوّر');
  const [h, , s] = (await tok(good)).split('.');
  assert.equal(await verifyAccess(req(h + '.' + b64({ ...good, email: 'admin@example.com', exp: now + 9999 }) + '.' + s), env), null, 'محتوى متعدّل');
  assert.equal(await verifyAccess(req(b64({ alg: 'none', kid: 'k1' }) + '.' + b64(good) + '.'), env), null, 'alg none');
  assert.equal(await verifyAccess(req(await tok(good)), { ...env, ADMIN_EMAIL: '' }), null, 'من غير إعداد = مقفول');
});
