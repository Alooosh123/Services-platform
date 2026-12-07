#!/usr/bin/env bash
set -euo pipefail
[[ ${GITHUB_ACTIONS:-} == true && ${NODE_ENV:-} == test ]]
[[ "$DATABASE_URL" == 'postgresql://postgres:ci-only-postgres-password@localhost:5432/services_platform_smoke?schema=public' ]]
export PGHOST=localhost PGUSER=postgres PGDATABASE=services_platform_smoke PGPASSWORD=ci-only-postgres-password
previous=$(git rev-parse HEAD^1)
current=$(git rev-parse HEAD)
work=$(mktemp -d)
container=''
cleanup() {
  if [[ -n "$container" ]]; then
    docker logs --tail 50 "$container" || true
    docker rm -f "$container" >/dev/null || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
for revision in "$current" "$previous"; do
  git archive "$revision" | docker build --label "org.opencontainers.image.revision=$revision" \
    -t "rollback-drill:$revision" -f docker/Dockerfile.backend -
done

start_and_check() {
  local revision=$1
  container=$(docker run -d --network host -e PORT=4182 -e NODE_ENV -e API_PREFIX \
    -e DATABASE_URL -e DIRECT_URL -e REDIS_URL -e JWT_SECRET -e JWT_REFRESH_SECRET \
    -e ENCRYPTION_KEY -e WEBHOOK_HMAC_SECRET -e CORS_ORIGIN "rollback-drill:$revision")
  [[ "$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$container")" == "$revision" ]]
  for attempt in {1..45}; do
    [[ "$(docker inspect -f '{{.State.Running}}' "$container")" == true ]] || return 1
    if curl -fsS --max-time 3 http://127.0.0.1:4182/api/health/ready -o "$work/ready.json" &&
      node -e 'if(require(process.argv[1]).ready !== true) process.exit(1)' "$work/ready.json"; then
      node scripts/check-staging-cors.mjs http://127.0.0.1:4182
      echo "Ready: $revision"
      return 0
    fi
    sleep 2
  done
  return 1
}

start_and_check "$current"
marker=$(openssl rand -hex 16)
psql -X -v ON_ERROR_STOP=1 -c "CREATE TABLE ci_rollback_marker AS SELECT '$marker' AS token"
start=$SECONDS
docker stop -t 10 "$container"
docker rm "$container"
container=''
start_and_check "$previous"
[[ "$(psql -XAt -c 'SELECT token FROM ci_rollback_marker')" == "$marker" ]]
node_modules/.bin/ts-node --project scripts/tsconfig.json scripts/rollback.ts
echo "Verified switch from $current to $previous in $((SECONDS-start))s with marker retained" >> "$GITHUB_STEP_SUMMARY"
