import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { checkConfig } from './render-preflight.mjs';

const db = 'postgresql://user:secret@db.test/store?sslmode=require';
const config = {
  DATABASE_URL: db, DIRECT_URL: db, REDIS_URL: 'rediss://:secret@cache.test',
  ENCRYPTION_KEY: 'ab'.repeat(32),
  CORS_ORIGIN: 'https://shop.test, https://admin.test, https://saas.test',
};

test('separate Render services need only their own configuration', () => {
  assert.deepEqual(checkConfig('backend', config), []);
  assert.deepEqual(checkConfig('web', { NEXT_PUBLIC_API_URL: 'https://api.test/api/' }), []);
});

test('rejects missing or malformed public API endpoints', () => {
  for (const value of [undefined, 'http://api.test/api', 'https://api.test',
    'https://api.test/api/api', 'https://user:secret@api.test/api', 'https://api.test/api?q=1']) {
    assert.deepEqual(checkConfig('web', { NEXT_PUBLIC_API_URL: value }), ['NEXT_PUBLIC_API_URL']);
  }
});

test('checks database TLS, Redis authentication, key and distinct web origins', () => {
  for (const [key, value] of [
    ['DATABASE_URL', db.replace('require', 'disable')],
    ['DIRECT_URL', db + '&sslmode=disable'], ['DIRECT_URL', undefined],
    ['REDIS_URL', 'rediss://cache.test'], ['REDIS_URL', 'redis://:secret@cache.test'],
    ['ENCRYPTION_KEY', 'z'.repeat(64)],
    ['CORS_ORIGIN', config.CORS_ORIGIN.replace('saas', 'shop')],
    ['CORS_ORIGIN', config.CORS_ORIGIN + '/'], ['CORS_ORIGIN', config.CORS_ORIGIN + ',*'],
  ]) {
    assert.deepEqual(checkConfig('backend', { ...config, [key]: value }), [key]);
  }
});

test('CLI fails before migration without exposing credentials', () => {
  const result = spawnSync(process.execPath, ['scripts/render-preflight.mjs', 'backend'],
    { env: { ...config, DIRECT_URL: 'secret-invalid', REDIS_URL: '' }, encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.equal(result.stderr.trim(), 'Invalid Render configuration: DIRECT_URL, REDIS_URL');
  assert.equal(result.stdout, '');
});
