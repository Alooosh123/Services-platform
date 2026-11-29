# Dependency remediation candidate

The candidate was produced on the PR branch. Next.js 14 is upgraded to patched Next.js 16.4.6 with React 19.3.1 and Lucide 0.577.0. Backend runtime, Docker image and CI use patched Node 24.22.1. bcrypt 6 removes the legacy @mapbox/node-pre-gyp/tar dependency path; body-parser, multer, PostCSS, glob, webpack and other transitive dependencies receive targeted overrides. These are compatibility changes, not routine patch bumps.

## Final npm audit

| Severity | Remaining |
|---|---:|
| Critical | 0 |
| High | 0 |
| Moderate | 14 |
| Low | 0 |
| Total | 14 |

The high/critical audit threshold is clear. The remaining advisories are moderate and are primarily in older NestJS tooling/runtime dependencies and legacy transitive packages; no major NestJS framework migration was forced in this remediation pass.

## Verification evidence

The dependency-remediation workflow completed successfully on 2026-11-29:
- `npm ci` from the updated lockfile.
- Critical dependency version checks, including a single React 19.3.1 runtime and no bcrypt legacy `@mapbox/node-pre-gyp` chain.
- Prisma Client generation.
- Shared and database package builds.
- Backend unit/security tests and Backend build.
- Full workspace builds for the three web apps.
- vinext compatibility checks for customer, admin and SaaS.
- PowerShell migration-script syntax checks.
- Security audit with 0 critical and 0 high findings.

The separate Staging validation run (workflow_dispatch, run 46309945759) also completed successfully on this commit:
- Backend unit tests and all workspace builds.
- Production Backend container image build.
- Backend health/readiness checks against ephemeral PostgreSQL and Redis.
- npm high/critical audit gate.
- vinext compatibility and PowerShell syntax checks.

## Remaining deployment distinction

The external Cloudflare Pages check for commit `e48b774` reported a build failure. This is the existing Pages integration, not the vinext compatibility job. The Workers/vinext workflow's production deployment and browser/runtime acceptance have not yet been completed. Do not treat the Pages failure as resolved, and do not deploy or route production traffic as part of this PR.

No production resources, database data, secrets or deployments were changed.
