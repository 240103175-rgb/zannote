# Evidence of external skill use (17.12.2026, issue #425)

Each entry is a real run of an installed skill (`scripts/install-skills.sh`, pinned in
`.claude/skills.lock.yaml`), with its output and its limits. Skills with no entry here or in
`docs/agents/SKILLS_INVENTORY.md` were installed but not used, and are not claimed.

## `supply-chain-risk-auditor` (trailofbits/skills @ c8b8821)
- Ran the skill's own collector and renderer on `apps/api` (37 direct PyPI dependencies, `uv.lock`)
  and `apps/web` (17 direct npm dependencies, `package-lock.json`).
  Reports: [`supply-chain-api.md`](supply-chain-api.md), [`supply-chain-web.md`](supply-chain-web.md).
- **Coverage limit:** this run did not establish advisory status for any dependency.
  - The session network blocks `api.osv.dev`, `api.deps.dev` and `api.npmjs.org`.
  - The reports say "not established" for those rows.
  - That is not a clean verdict.
  - Known CVEs are still gated in CI by Trivy (`ci.yml`, fs and image scans, fail on CRITICAL/HIGH).
- **Measured finding:** `@types/node`, `@types/react` and `@types/react-dom` each have a single
  human publisher. They are build-time only and do not ship to users. Action: none. They are
  pinned in the lockfile, and `npm ci` installs exactly those versions.
- **Next step:** rerun the collector on a host that can reach OSV (for example a CI job) to get
  the advisory columns.

## `terraform-style-guide` (hashicorp/agent-skills @ 5e30fa5)

Applied the skill's code-review checklist to `infra/terraform/`.

| Checklist item | Result | Action |
|---|---|---|
| Formatted with `terraform fmt` | passes (`terraform fmt -check -recursive`) | — |
| Every variable has `type` and `description` | **7 variables had no description** (`cloud_id`, `folder_id`, `zone`, `domain`, `k8s_version`, `apps_nodes`, `valkey`) | Descriptions added in this PR. Plan impact: none (descriptions are not part of state) |
| Every output has a description | **8 outputs had none** | Descriptions added. Plan impact: none |
| Singular resource names | `pools`, `hosts`, `ci_roles`, `cluster_roles`, `k8s_nodes`, `k8s_secrets`, `backups` are plural | **Not renamed.** Renaming changes the resource address. Without `moved` blocks, Terraform would destroy and recreate the node groups, DNS records and IAM bindings of the live prod cluster. Left as a known deviation |
| `.terraform.lock.hcl` committed | **missing** | Not generated here: `terraform init` needs the provider registry, and the local Terraform (1.9.8) is older than `required_version >= 1.10`. The owner should run `terraform init` on the Mac and commit the lock file |
| `terraform validate` | not run | Same reason as above |
| Version constraints pinned | yes (`yandex ~> 0.140`, `random ~> 3.6`, `>= 1.10`) | — |
| No hardcoded secrets | yes; secrets live in Lockbox (`gitleaks` over the full history: 0 leaks) | — |
