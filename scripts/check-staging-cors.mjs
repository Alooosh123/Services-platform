import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export async function checkCors(api, origins) {
  assert.equal(new Set(origins).size, 3);
  assert.equal(origins.length, 3);
  for (const origin of origins) {
    const url = new URL(origin);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.origin, origin);
  }
  const denied = new URL(origins[0]);
  denied.hostname += '.invalid';
  assert(!origins.includes(denied.origin));
  for (const origin of [...origins, denied.origin]) {
    for (const method of ['OPTIONS', 'GET']) {
      const headers = { Origin: origin };
      if (method === 'OPTIONS') {
        headers['Access-Control-Request-Method'] = 'POST';
        headers['Access-Control-Request-Headers'] = 'authorization,content-type';
      }
      const response = await fetch(new URL('/api/health/live', api), {
        method, headers, redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      await response.body?.cancel();
      const label = method + ' ' + origin + ' HTTP ' + response.status;
      const get = key => response.headers.get('access-control-allow-' + key);
      if (origin === denied.origin) {
        assert(response.ok || [401, 403].includes(response.status), label);
        assert.equal(get('origin'), null, label);
        continue;
      }
      assert(response.ok, label);
      assert.equal(get('origin'), origin, label);
      assert.equal(get('credentials'), 'true', label);
      if (method === 'OPTIONS') {
        const tokens = key => (get(key) ?? '').split(',').map(v => v.trim());
        assert(tokens('methods').includes('POST'), label + ' missing POST');
        const allowed = tokens('headers').map(v => v.toLowerCase());
        for (const key of ['authorization', 'content-type']) {
          assert(allowed.includes(key), label + ' missing ' + key);
        }
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await checkCors(process.argv[2] ?? 'http://127.0.0.1:4000',
    (process.env.CORS_ORIGIN ?? '').split(',').map(v => v.trim()));
  console.log('PASS CORS for three applications and untrusted origin');
}
