resource "random_password" "db" {
  length  = 32
  special = false
}

# Managed PostgreSQL 16 with pgvector and the built-in Odyssey connection pooler
# (transaction mode) — the RDS Proxy / PgBouncer equivalent required for 10K-100K load.
resource "yandex_mdb_postgresql_cluster" "main" {
  name                = "zannote-pg"
  environment         = "PRODUCTION"
  network_id          = yandex_vpc_network.main.id
  security_group_ids  = [yandex_vpc_security_group.data.id]
  deletion_protection = true
  config {
    version = 16
    resources {
      resource_preset_id = var.postgres.preset
      disk_type_id       = "network-ssd"
      disk_size          = var.postgres.disk_size
    }
    pooler_config {
      pooling_mode = "TRANSACTION"
    }
    backup_window_start {
      hours   = 20 # 02:00 Almaty
      minutes = 0
    }
    backup_retain_period_days = 14
    performance_diagnostics {
      enabled                      = true
      sessions_sampling_interval   = 60
      statements_sampling_interval = 600
    }
    postgresql_config = { max_connections = 400, log_min_duration_statement = 500 } # pg_stat_statements is preloaded by Managed PostgreSQL itself (enum has no such value)
    # (the extension block below installs it).
  }
  dynamic "host" {
    for_each = range(var.postgres.hosts) # >1 = replicas: failover + read capacity
    content {
      zone      = var.zone
      subnet_id = yandex_vpc_subnet.kz1a.id
    }
  }
}

resource "yandex_mdb_postgresql_user" "app" {
  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = "zannote"
  password   = random_password.db.result
  conn_limit = 350
}

resource "yandex_mdb_postgresql_database" "app" {
  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = "zannote"
  owner      = yandex_mdb_postgresql_user.app.name
  extension {
    name = "vector"
  }
  extension {
    name = "pg_stat_statements"
  }
}

resource "yandex_mdb_postgresql_database" "app_dev" {
  cluster_id = yandex_mdb_postgresql_cluster.main.id
  name       = "zannote_dev"
  owner      = yandex_mdb_postgresql_user.app.name
  extension {
    name = "vector"
  }
}

resource "random_password" "valkey" {
  length  = 32
  special = false
}

# Managed Valkey (Redis-compatible): cache, rate limits, arq job queue.
resource "yandex_mdb_redis_cluster" "main" {
  name               = "zannote-valkey"
  environment        = "PRODUCTION"
  network_id         = yandex_vpc_network.main.id
  security_group_ids = [yandex_vpc_security_group.data.id]
  tls_enabled        = true
  config {
    password = random_password.valkey.result
    version  = "7.2-valkey"
  }
  resources {
    resource_preset_id = var.valkey.preset
    disk_size          = var.valkey.disk_size
  }
  host {
    zone      = var.zone
    subnet_id = yandex_vpc_subnet.kz1a.id
  }
}

# Object storage: Postgres logical dumps for the restore drill, orchestrator state backups.
resource "yandex_storage_bucket" "backups" {
  bucket    = "zannote-backups"
  folder_id = var.folder_id # required when applied with a user IAM token
  lifecycle_rule {
    id      = "expire-old"
    enabled = true
    expiration {
      days = 30
    }
  }
  server_side_encryption_configuration {
    rule {
      apply_server_side_encryption_by_default {
        kms_master_key_id = yandex_kms_symmetric_key.k8s_secrets.id
        sse_algorithm     = "aws:kms"
      }
    }
  }
}
