# TLS proof: SSL Labs A+ (15.12.2026)

Scan: GitHub Actions workflow `tls-grade` (SSL Labs public API v3), run
[49497690589](https://github.com/240103175-rgb/zannote/actions/runs/49497690589).
Live reports: [zannote.kz](https://www.ssllabs.com/ssltest/analyze.html?d=zannote.kz) ·
[api.zannote.kz](https://www.ssllabs.com/ssltest/analyze.html?d=api.zannote.kz)

| Host | Endpoint | Grade | Grade ignoring trust | Protocols | HSTS | Forward secrecy | Chain issues |
|---|---|---|---|---|---|---|---|
| zannote.kz | 5.35.104.80 | **A+** | A+ | TLS 1.2, TLS 1.3 | max-age=63072000 (2 years) | 4 (all suites) | 0 |
| api.zannote.kz | 5.35.104.80 | **A+** | A+ | TLS 1.2, TLS 1.3 | max-age=63072000 (2 years) | 4 (all suites) | 0 |

What produces the grade (all in git):
- Certificates: cert-manager + Let's Encrypt HTTP-01 (`infra/platform/cluster-issuers.yaml`), renewed automatically.
- Protocols and ciphers: TLS 1.2/1.3 only, ECDHE AEAD suites, server preference
  (`infra/platform/ingress-nginx.values.yaml`).
- HSTS with `includeSubDomains; preload`, CAA record limiting issuance to Let's Encrypt
  (`infra/terraform/secrets_dns_ci.tf`).

How we got there (15.12): the ingress IP was silent until the NodePort range was opened to the
network load balancer (#173, applied with terraform), and certificates stayed pending until
cert-manager's HTTP-01 self-check used public resolvers. The in-cluster resolver answered SERVFAIL
for the newly delegated zone (#198).

Screenshot of the zannote.kz report, assessed 16.12.2026 05:10 UTC (10:10 UTC+5):

![SSL Labs report for zannote.kz: A+](tls-proof.png)
