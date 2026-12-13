terraform {
  required_version = ">= 1.10"
  required_providers {
    yandex = { source = "yandex-cloud/yandex", version = "~> 0.140" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  # Remote state in Yandex Object Storage (S3 API) with native S3 lockfile state locking.
  backend "s3" {
    bucket                      = "zannote-tfstate"
    key                         = "prod/terraform.tfstate"
    region                      = "kz1"
    endpoints                   = { s3 = "https://storage.yandexcloud.kz" }
    use_lockfile                = true
    skip_region_validation      = true
    skip_credentials_validation = true
    skip_requesting_account_id  = true
    skip_s3_checksum            = true
  }
}

provider "yandex" {
  # Kazakhstan region: .kz rules require hosting on IPs announced in KZ.
  endpoint = "api.yandexcloud.kz:443"
  # Bucket API too: the provider defaults to the RU region (storage.yandexcloud.net) -> 403.
  storage_endpoint = "storage.yandexcloud.kz"
  cloud_id         = var.cloud_id
  folder_id        = var.folder_id
  zone             = var.zone
  # Auth: in CI via GitHub OIDC -> workload identity federation (no static keys);
  # locally via `yc` CLI profile (YC_TOKEN). Never commit keys.
}
