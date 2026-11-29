# Dependency remediation candidate

The candidate was produced on the PR branch. Next.js 14 is upgraded to patched Next.js 16.4.6 with React 19.3.1 to align with the current vinext target. Backend runtime, Docker image and CI move to patched Node 24.22.1. bcrypt 6 removes the legacy @mapbox/node-pre-gyp/tar dependency path; body-parser, multer, PostCSS, glob, webpack and other transitive dependencies receive targeted overrides. bcrypt 6 removes the vulnerable legacy tar download chain rather than pinning tar when it is no longer required. These are compatibility changes, not routine patch bumps.

| Severity | Remaining |
|---|---:|
| Critical | 0 |
| High | 0 |
| Moderate | 14 |
| Low | 0 |
| Total | 14 |

The high/critical audit threshold is clear in this candidate; full PR CI must still pass.

Validation steps in this workflow: npm ci, critical package version verification, Prisma generation, database/shared builds, Backend unit/security tests, Backend build, all workspace builds, vinext checks and PowerShell syntax checks.

No production resources, database data, secrets or deployments were changed.
