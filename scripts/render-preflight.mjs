// Render injects separate environments for the API and each Next.js build.
// Never log parsed URLs or parser errors: they may contain credentials.
export function checkConfig(mode, env) {
  const errors = [];
  function check(key, valid) {
    if (!valid) errors.push(key);
  }
  function parse(value) {
    try { return new URL(value); } catch { return null; }
  }

  if (mode === 'web') {
    const api = env.NEXT_PUBLIC_API_URL?.trim();
    const url = parse(api);
    check('NEXT_PUBLIC_API_URL', url?.protocol === 'https:' &&
      !url.hostname.includes('*') && api.replace(/\/+$/, '') === url.origin + '/api');
  } else if (mode === 'backend') {
    for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
      const url = parse(env[key]);
      check(key, url && ['postgres:', 'postgresql:'].includes(url.protocol) &&
        url.hostname && url.pathname.length > 1 &&
        url.searchParams.getAll('sslmode').length === 1 &&
        url.searchParams.get('sslmode') === 'require');
    }
    const redis = parse(env.REDIS_URL);
    check('REDIS_URL', redis?.protocol === 'rediss:' && redis.hostname && redis.password);
    check('ENCRYPTION_KEY', /^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY ?? ''));
    const origins = (env.CORS_ORIGIN ?? '').split(',').map(s => s.trim());
    check('CORS_ORIGIN', new Set(origins).size >= 3 && origins.every(origin => {
      const url = parse(origin);
      return url?.protocol === 'https:' && !origin.includes('*') && url.origin === origin;
    }));
  } else {
    throw new Error('Expected web or backend');
  }
  return errors;
}

if (import.meta.main) {
  const errors = checkConfig(process.argv[2], process.env);
  if (errors.length) {
    console.error('Invalid Render configuration:', errors.join(', '));
    process.exitCode = 1;
  }
}
