# --- Secrets: Lockbox, synced into the cluster by External Secrets Operator -------------------
# Infra-generated values are written here; third-party API keys are added as new versions by a
# human with `yc lockbox secret add-version` (never through git).
resource "yandex_lockbox_secret" "app" {
  name                = "zannote-app"
  deletion_protection = true
  kms_key_id          = yandex_kms_symmetric_key.k8s_secrets.id
}

resource "yandex_lockbox_secret_version" "infra" {
  secret_id = yandex_lockbox_secret.app.id
  entries {
    key        = "ZN_DATABASE_URL"
    text_value = "postgresql+asyncpg://zannote:${random_password.db.result}@c-${yandex_mdb_postgresql_cluster.main.id}.rw.mdb.yandexcloud.kz:6432/zannote"
  }
  entries {
    key        = "ZN_REDIS_URL"
    text_value = "rediss://:${random_password.valkey.result}@c-${yandex_mdb_redis_cluster.main.id}.rw.mdb.yandexcloud.kz:6380/0"
  }
}

resource "yandex_iam_service_account" "eso" {
  name = "zannote-external-secrets"
}

resource "yandex_lockbox_secret_iam_binding" "eso_read" {
  secret_id = yandex_lockbox_secret.app.id
  role      = "lockbox.payloadViewer"
  members   = ["serviceAccount:${yandex_iam_service_account.eso.id}"]
}

# The secret is encrypted with our KMS key, so reading its payload also needs decrypt on that key
# (without it: ClusterSecretStore is Ready but ExternalSecrets fail "could not get secret data").
resource "yandex_kms_symmetric_key_iam_member" "eso_decrypt" {
  symmetric_key_id = yandex_kms_symmetric_key.k8s_secrets.id
  role             = "kms.keys.decrypter"
  member           = "serviceAccount:${yandex_iam_service_account.eso.id}"
}

# --- DNS: public zone; every record points at the KZ-announced ingress IP --------------------
resource "yandex_dns_zone" "public" {
  name   = "zannote-kz"
  zone   = "${var.domain}."
  public = true
}

locals {
  hosts = ["@", "app", "api", "dev", "obs"]
}

resource "yandex_dns_recordset" "hosts" {
  for_each = toset(local.hosts)
  zone_id  = yandex_dns_zone.public.id
  name     = each.value == "@" ? "${var.domain}." : "${each.value}.${var.domain}."
  type     = "A"
  ttl      = 300
  data     = [yandex_vpc_address.ingress.external_ipv4_address[0].address]
}

resource "yandex_dns_recordset" "caa" {
  zone_id = yandex_dns_zone.public.id
  name    = "${var.domain}."
  type    = "CAA"
  ttl     = 3600
  data    = ["0 issue \"letsencrypt.org\""]
}

# Transactional email (Resend/Postmark) — SPF + DMARC; DKIM value comes from the provider.
resource "yandex_dns_recordset" "spf" {
  zone_id = yandex_dns_zone.public.id
  name    = "${var.domain}."
  type    = "TXT"
  ttl     = 3600
  data    = ["v=spf1 include:amazonses.com ~all"]
}

resource "yandex_dns_recordset" "dmarc" {
  zone_id = yandex_dns_zone.public.id
  name    = "_dmarc.${var.domain}."
  type    = "TXT"
  ttl     = 3600
  data    = ["v=DMARC1; p=quarantine; rua=mailto:dmarc@${var.domain}; adkim=s; aspf=s"]
}

# --- CI: GitHub Actions OIDC -> Workload Identity Federation (no static keys) ----------------
resource "yandex_iam_service_account" "ci" {
  name = "zannote-github-ci"
}

resource "yandex_resourcemanager_folder_iam_member" "ci_roles" {
  for_each  = toset(["k8s.cluster-api.editor", "k8s.viewer"])
  folder_id = var.folder_id
  role      = each.value
  member    = "serviceAccount:${yandex_iam_service_account.ci.id}"
}

resource "yandex_iam_workload_identity_oidc_federation" "github" {
  name      = "github-actions"
  folder_id = var.folder_id
  issuer    = "https://token.actions.githubusercontent.com"
  audiences = ["https://github.com/${split("/", var.github_repo)[0]}"]
  jwks_url  = "https://token.actions.githubusercontent.com/.well-known/jwks"
  disabled  = false
}

locals {
  github_oidc_repo = var.github_oidc_repo != "" ? var.github_oidc_repo : var.github_repo
}

resource "yandex_iam_workload_identity_federated_credential" "github_main" {
  service_account_id  = yandex_iam_service_account.ci.id
  federation_id       = yandex_iam_workload_identity_oidc_federation.github.id
  external_subject_id = "repo:${local.github_oidc_repo}:environment:production"
}

resource "yandex_iam_workload_identity_federated_credential" "github_dev" {
  service_account_id  = yandex_iam_service_account.ci.id
  federation_id       = yandex_iam_workload_identity_oidc_federation.github.id
  external_subject_id = "repo:${local.github_oidc_repo}:environment:dev"
}

# --- dev.zannote.kz: its own secret (own database zannote_dev, own Valkey db index) ------------
# Test environment: fake LLM and payments (values-dev.yaml), so no third-party keys are needed.
resource "random_password" "dev_session" {
  length  = 64
  special = false
}

resource "yandex_lockbox_secret" "dev" {
  name       = "zannote-dev"
  kms_key_id = yandex_kms_symmetric_key.k8s_secrets.id
}

resource "yandex_lockbox_secret_version" "dev" {
  secret_id = yandex_lockbox_secret.dev.id
  entries {
    key        = "ZN_DATABASE_URL"
    text_value = "postgresql+asyncpg://zannote:${random_password.db.result}@c-${yandex_mdb_postgresql_cluster.main.id}.rw.mdb.yandexcloud.kz:6432/${yandex_mdb_postgresql_database.app_dev.name}"
  }
  entries {
    key        = "ZN_REDIS_URL"
    text_value = "rediss://:${random_password.valkey.result}@c-${yandex_mdb_redis_cluster.main.id}.rw.mdb.yandexcloud.kz:6380/1"
  }
  entries {
    key        = "ZN_SESSION_SECRET"
    text_value = random_password.dev_session.result
  }
}

resource "yandex_lockbox_secret_iam_binding" "eso_read_dev" {
  secret_id = yandex_lockbox_secret.dev.id
  role      = "lockbox.payloadViewer"
  members   = ["serviceAccount:${yandex_iam_service_account.eso.id}"]
}
