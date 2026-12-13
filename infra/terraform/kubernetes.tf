resource "yandex_iam_service_account" "k8s_cluster" {
  name = "zannote-k8s-cluster"
}

resource "yandex_iam_service_account" "k8s_nodes" {
  name = "zannote-k8s-nodes"
}

resource "yandex_resourcemanager_folder_iam_member" "cluster_roles" {
  for_each  = toset(["k8s.clusters.agent", "vpc.publicAdmin", "load-balancer.admin", "logging.writer"])
  folder_id = var.folder_id
  role      = each.value
  member    = "serviceAccount:${yandex_iam_service_account.k8s_cluster.id}"
}

resource "yandex_resourcemanager_folder_iam_member" "nodes_pull" {
  folder_id = var.folder_id
  role      = "container-registry.images.puller"
  member    = "serviceAccount:${yandex_iam_service_account.k8s_nodes.id}"
}

resource "yandex_kms_symmetric_key" "k8s_secrets" {
  name              = "zannote-k8s-secrets"
  default_algorithm = "AES_256"
  rotation_period   = "8760h"
}

resource "yandex_kubernetes_cluster" "main" {
  name            = "zannote"
  network_id      = yandex_vpc_network.main.id
  release_channel = "STABLE"
  master {
    version   = var.k8s_version
    public_ip = true
    zonal {
      zone      = var.zone
      subnet_id = yandex_vpc_subnet.kz1a.id
    }
    security_group_ids = [yandex_vpc_security_group.k8s_public.id]
    maintenance_policy {
      auto_upgrade = true
      maintenance_window {
        day        = "sunday"
        start_time = "21:00" # 03:00 Almaty
        duration   = "3h"
      }
    }
    master_logging {
      enabled                    = true
      audit_enabled              = true
      cluster_autoscaler_enabled = true
      events_enabled             = true
    }
  }
  service_account_id      = yandex_iam_service_account.k8s_cluster.id
  node_service_account_id = yandex_iam_service_account.k8s_nodes.id
  kms_provider {
    key_id = yandex_kms_symmetric_key.k8s_secrets.id
  }
  cluster_ipv4_range = "10.112.0.0/16"
  service_ipv4_range = "10.96.0.0/16"
  depends_on         = [yandex_resourcemanager_folder_iam_member.cluster_roles, yandex_resourcemanager_folder_iam_member.nodes_pull]
}

# Node pools:
# - system: observability, ingress, Argo; steady and non-preemptible
# - apps: api/web/worker; the cluster autoscaler grows it when HPA adds pods
# - loadgen: k6 / browser load generators; preemptible (cheap), 0 nodes outside test windows
locals {
  pool_system  = { min = var.system_nodes.count, max = var.system_nodes.count, cores = var.system_nodes.cores, memory = var.system_nodes.memory, preemptible = false, labels = { pool = "system" } }
  pool_apps    = { min = var.apps_nodes.min, max = var.apps_nodes.max, cores = var.apps_nodes.cores, memory = var.apps_nodes.memory, preemptible = false, labels = { pool = "apps" } }
  pool_loadgen = { min = 0, max = var.loadgen_nodes_max, cores = 8, memory = 16, preemptible = true, labels = { pool = "loadgen" } }
  node_groups  = { system = local.pool_system, apps = local.pool_apps, loadgen = local.pool_loadgen }
}

resource "yandex_kubernetes_node_group" "pools" {
  for_each    = { for k, v in local.node_groups : k => v if v.max > 0 }
  cluster_id  = yandex_kubernetes_cluster.main.id
  name        = "zannote-${each.key}"
  version     = var.k8s_version
  node_labels = each.value.labels
  instance_template {
    platform_id = "standard-v3"
    resources {
      cores         = each.value.cores
      memory        = each.value.memory
      core_fraction = each.key == "loadgen" ? 100 : var.node_core_fraction
    }
    boot_disk {
      type = "network-ssd"
      size = 64
    }
    scheduling_policy {
      preemptible = each.value.preemptible
    }
    network_interface {
      subnet_ids         = [yandex_vpc_subnet.kz1a.id]
      security_group_ids = [yandex_vpc_security_group.k8s_public.id]
      nat                = true
    }
    container_runtime {
      type = "containerd"
    }
  }
  scale_policy {
    auto_scale {
      min     = each.value.min
      max     = each.value.max
      initial = each.value.min
    }
  }
  allocation_policy {
    location {
      zone = var.zone
    }
  }
  node_taints = each.key == "loadgen" ? ["dedicated=loadgen:NoSchedule"] : []
}

resource "yandex_container_registry" "main" {
  name = "zannote"
}

resource "yandex_container_registry_iam_binding" "ci_push" {
  registry_id = yandex_container_registry.main.id
  role        = "container-registry.images.pusher"
  members     = ["serviceAccount:${yandex_iam_service_account.ci.id}"]
}
