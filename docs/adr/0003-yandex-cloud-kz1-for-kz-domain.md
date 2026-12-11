# ADR-0003: Host on Yandex Cloud, Kazakhstan region (kz1)
Status: accepted · 2026-12-11

**Context.** KazNIC rules for `.kz` require sites (including subdomains and DNS) to resolve to
IP addresses announced in Kazakhstan; non-compliant domains can be suspended. Hetzner and the
Cloudflare proxy do not satisfy this. The course allows "Yandex Cloud Container Registry +
Managed Kubernetes" as an approved EKS equivalent.

**Decision.** Yandex Cloud kz1 (Karaganda DC): Managed Kubernetes, Container Registry,
Managed PostgreSQL (pgvector, Odyssey pooler), Managed Valkey, Object Storage, KMS, Lockbox,
Cloud DNS; public ingress IP with DDoS protection; ModSecurity + OWASP CRS in ingress-nginx
as the WAF instead of a non-KZ proxy. GitHub Actions authenticates via workload identity
federation (OIDC), so there are no static keys.

**Consequences.** Data residency becomes a product feature (confidential contracts stay in KZ).
Single availability zone (kz1-a): we accept zonal risk and mitigate with daily backups, PITR
and a documented restore drill.
