import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { checkCors } from './check-staging-cors.mjs';

const origins = ['https://customer.test', 'https://admin.test', 'https://saas.test'];
for (const mode of ['valid', 'reflect', 'missing authorization', 'wildcard', 'missing credentials', 'no POST']) {
  test(mode, async t => {
    const server = createServer((req, res) => {
      const origin = req.headers.origin;
      if (origins.includes(origin) || mode === 'reflect') {
        res.setHeader('Access-Control-Allow-Origin', mode === 'wildcard' ? '*' : origin);
        if (mode !== 'missing credentials') res.setHeader('Access-Control-Allow-Credentials', 'true');
        if (req.method === 'OPTIONS') {
          res.setHeader('Access-Control-Allow-Methods', mode === 'no POST' ? 'GET' : 'GET, POST');
          res.setHeader('Access-Control-Allow-Headers', mode === 'missing authorization' ? 'Content-Type' : 'Content-Type, Authorization');
          res.statusCode = 204;
        }
      }
      res.end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    const result = checkCors('http://127.0.0.1:' + server.address().port, origins);
    if (mode === 'valid') await result;
    else await assert.rejects(result, { code: 'ERR_ASSERTION' });
  });
}
