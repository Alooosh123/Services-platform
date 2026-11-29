# Dependency remediation candidate

The candidate updates the existing web apps to Next.js 16.4.6 with React 19.3.1 for the current vinext target, uses patched Node 24.22.1 for CI and the Backend container, moves the existing NestJS 10 backend packages together to the compatible NestJS 11.2.12 line with matching Config/JWT/Passport/Swagger/Throttler packages, and moves the adapter to Express 5. The Backend explicitly selects the extended query parser to preserve the previous Express 4 query parsing behavior. bcrypt 6 removes the legacy @mapbox/node-pre-gyp/tar chain; uuid 11.1.1, ajv 8.20.0, qs 6.17.1, body-parser, multer, PostCSS, glob, webpack and other transitive dependencies are updated through reviewed manifests and scoped overrides. These are compatibility changes requiring full regression validation.

| Severity | Remaining |
|---|---:|
| Critical | 0 |
| High | 0 |
| Moderate | 0 |
| Low | 0 |
| Total | 0 |

The high/critical audit threshold is clear in this candidate; full PR CI must still pass.

Validation steps in this workflow: npm ci, critical package version verification, Prisma generation, database/shared builds, Backend unit/security tests, Backend build, all workspace builds, vinext checks and PowerShell syntax checks.

No production resources, database data, secrets or deployments were changed.
