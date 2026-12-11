# Terraform — Yandex Cloud, Kazakhstan region (kz1)

100 % of cloud infra (VPC, security groups, Managed Kubernetes + node pools, Container Registry,
Managed PostgreSQL + Odyssey pooler, Managed Valkey, Object Storage, KMS, Lockbox, DNS zone and
records, CI workload identity) is in this folder. Zero ClickOps — the only manual steps are
creating the cloud/billing account and pointing the domain's NS records at the registrar.

Why kz1: KazNIC rules require `.kz` sites (and their subdomains) to resolve to IPs announced in
Kazakhstan. See ADR-0003.

```bash
yc config profile create zannote --endpoint api.yandexcloud.kz:443   # one-time, local only
yc storage bucket create zannote-tfstate                             # state bucket (bootstrap)
cp terraform.tfvars.example terraform.tfvars                         # git-ignored
terraform init && terraform plan
```
In CI: `.github/workflows/infra.yml` posts `terraform plan` on every PR touching `infra/` and
applies on merge to `main` (environment `production`, manual approval).

> Check before first apply: resource arguments for the Valkey version string and the workload
> identity resources depend on the provider version — run `terraform validate` and adjust.
