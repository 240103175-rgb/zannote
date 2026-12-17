# Supply Chain Risk Report — `web`

**Scanned:** `apps/web`  
**Manifests read:** `package.json`, `package-lock.json`  
**Scanned at:** 2026-12-17T14:26:03+00:00  
**Direct dependencies:** 17 (npm 17)

## Summary

- Advisory status was established for 0 of 17 dependencies; the rest could not be checked.
- 460 transitive packages were resolved but **could not be checked**: OSV was unreachable.
- 3 of 17 dependencies carry at least one finding, 0 of which reach production.
- Weakest coverage: **Known advisories**, established for 0 of 17; the Coverage section lists every criterion.

## Production dependencies

7 dependencies are declared as runtime dependencies and ship in the built artifact. Advisory status is given for every one, clean or not.

| Dependency | Version | Advisories | Other findings |
|---|---|---|---|
| `@fontsource-variable/caveat` | 5.3.1 | not established — OSV did not answer for this package | — |
| `@fontsource-variable/literata` | 5.3.1 | not established — OSV did not answer for this package | — |
| `@fontsource-variable/onest` | 5.3.2 | not established — OSV did not answer for this package | — |
| `next` | 15.5.29 | not established — OSV did not answer for this package | — |
| `openapi-fetch` | 0.14.1 | not established — OSV did not answer for this package | — |
| `react` | 19.3.1 | not established — OSV did not answer for this package | — |
| `react-dom` | 19.3.1 | not established — OSV did not answer for this package | — |

## Findings

### Build-time only

Declared as development dependencies. A compromise here reaches build and CI hosts rather than users of the shipped artifact.

| Dependency | Version | Weekly downloads | Findings |
|---|---|---|---|
| `@types/node` | 22.20.8 | — | single human publisher (types) of 1 listed |
| `@types/react` | 19.3.3 | — | single human publisher (types) of 1 listed |
| `@types/react-dom` | 19.3.0 | — | single human publisher (types) of 1 listed |

## Upstream repository and CI hygiene — OpenSSF Scorecard

These criteria describe each dependency's own repository, not the audited
project. Remediation, where any exists, is upstream.

No criterion in this tier was assessable for any dependency.

## Transitive advisories

460 packages beyond the direct set are resolved by `package-lock.json`, but none was checked: OSV was unreachable.

## Informational

Measured, not flagged.

- **Publish provenance**: 12 of 17 publish with build provenance.
  Without: `@types/node`, `@types/react`, `@types/react-dom`, `eslint`, `typescript`
- **Security policy published**: not determinable for any dependency in this project.
- **Download volume**: not determinable for any dependency in this project.

## Coverage

What was and was not measured, per criterion.

| Criterion | Tier | Assessed | Flagged | Not assessable |
|---|---|---|---|---|
| Known advisories | A | 0/17 | 0 | 17 |
| Deprecated or yanked | A | 17/17 | 0 | 0 |
| Repository archived | A | 0/17 | 0 | 17 |
| Maintenance activity | A | 0/17 | 0 | 17 |
| Publisher concentration | B | 5/17 | 3 | 12 |
| Install-time script execution | B | 17/17 | 0 | 0 |
| Dangerous CI workflow | scorecard | 0/17 | 0 | 17 |
| CI token permissions | scorecard | 0/17 | 0 | 17 |
| Checked-in binaries | scorecard | 0/17 | 0 | 17 |
| Changes reviewed by a second person | scorecard | 0/17 | 0 | 17 |
| Publish provenance | info | 17/17 | 0 | 0 |
| Security policy published | info | 0/17 | 0 | 17 |
| Download volume | info | 0/17 | 0 | 17 |

## Not assessable

**Known advisories**

- 17 dependencies — OSV did not answer for this package: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Repository archived**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Checked-in binaries**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Changes reviewed by a second person**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Dangerous CI workflow**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Download volume**

- 17 dependencies — the npm download API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Publisher concentration**

- 12 dependencies — publishes from CI with provenance, so the effective publisher set is whoever can merge to the release branch — not externally observable: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `eslint-config-next` and 6 more

**Security policy published**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**Maintenance activity**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

**CI token permissions**

- 17 dependencies — the GitHub API did not answer: `@eslint/eslintrc`, `@fontsource-variable/caveat`, `@fontsource-variable/literata`, `@fontsource-variable/onest`, `@playwright/test`, `@types/node` and 11 more

## Method and caveats

- OSV was unreachable (request failed: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>); advisory coverage is zero.
- OSV was unreachable for the transitive sweep (request failed: <urlopen error Tunnel connection failed: 403 Forbidden (agent proxy: no rule or network setting allows this host)>); transitive advisory coverage is zero.
- Repository-level criteria (archived, maintenance activity, security policy, and the Scorecard checks) describe the source repository rather than the package. 17 dependencies resolve to 10 distinct repositories, so one repository can appear as several findings. Shared: github.com/DefinitelyTyped/DefinitelyTyped, github.com/fontsource/font-files, github.com/openapi-ts/openapi-typescript, github.com/react/react, github.com/vercel/next.js
- Optional tooling detected: npm. Not installed, so not used: bundler-audit, cargo-audit, osv-scanner, pip-audit.
- Direct dependencies only. Advisories attach to the package that ships the affected code, so an umbrella package can look clean while its components are not — rails 5.0.0 reports 0 advisories where actionpack 5.0.0 reports 10. Transitive dependencies were not examined: OSV was unreachable.
- HTTP sources: 17 fetched, 17 served from cache (oldest 0.0h old), 0 refetched as stale, 0 unavailable offline, 36 errors.
