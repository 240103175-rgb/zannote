variable "cloud_id" {
  description = "Yandex Cloud id"
  type        = string
}
variable "folder_id" {
  description = "Yandex Cloud folder that holds every resource"
  type        = string
}
variable "zone" {
  description = "Availability zone"
  type        = string
  default     = "kz1-a" # the only zone in the Kazakhstan region
}
variable "domain" {
  description = "Public domain served by the ingress"
  type        = string
  default     = "zannote.kz"
}
variable "github_repo" {
  type        = string
  description = "owner/repo allowed to assume the CI service account via OIDC"
}
variable "github_oidc_repo" {
  type        = string
  default     = ""
  description = <<-EOT
    Repo part of the GitHub OIDC `sub` claim. GitHub now issues immutable ids
    ("owner@<owner_id>/repo@<repo_id>", both public); copy it from the deploy log line
    "github oidc claims". Empty = legacy "owner/repo" (var.github_repo).
  EOT
}
variable "k8s_version" {
  description = "Managed Kubernetes version (STABLE channel)"
  type        = string
  # kz1 STABLE channel offered 1.32-1.35 on 13.12.2026 (yc managed-kubernetes list-versions).
  default = "1.33"
}
variable "apps_nodes" {
  description = "Autoscaled apps node group: min and max nodes, vCPU and memory (GB) per node"
  type        = object({ min = number, max = number, cores = number, memory = number })
  default     = { min = 2, max = 8, cores = 4, memory = 8 }
}
variable "loadgen_nodes_max" {
  type        = number
  default     = 0
  description = "Set to 6-10 only during load-test windows (preemptible), then back to 0."
}

# --- Sizing knobs. Defaults = production sizing; profiles/grant.tfvars = the small footprint
# that fits the 38 400 ₸ Yandex Cloud grant (see docs/infra/finops.md).
variable "system_nodes" {
  type        = object({ count = number, cores = number, memory = number })
  default     = { count = 2, cores = 4, memory = 8 }
  description = "Fixed-size pool for ingress, cert-manager, Argo CD and the observability stack."
}
variable "node_core_fraction" {
  type        = number
  default     = 100
  description = "Guaranteed vCPU share for system/apps nodes (standard-v3: 20, 50 or 100). 50 roughly halves vCPU cost."
}
variable "postgres" {
  type        = object({ preset = string, disk_size = number, hosts = number })
  default     = { preset = "s3-c4-m16", disk_size = 64, hosts = 2 }
  description = "Managed PostgreSQL. hosts = 2 adds a replica (failover + read capacity)."
}
variable "valkey" {
  description = "Managed Valkey preset and disk size (GB)"
  type        = object({ preset = string, disk_size = number })
  default     = { preset = "hm3-c2-m8", disk_size = 16 }
}
variable "ddos_protection" {
  type        = bool
  default     = true
  description = "L3/L4 DDoS protection on the ingress IP (paid). L7 WAF (ModSecurity CRS in ingress-nginx) stays on either way."
}
