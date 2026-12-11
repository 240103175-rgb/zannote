variable "cloud_id" {
  type = string
}
variable "folder_id" {
  type = string
}
variable "zone" {
  type    = string
  default = "kz1-a" # the only zone in the Kazakhstan region
}
variable "domain" {
  type    = string
  default = "zannote.kz"
}
variable "github_repo" {
  type        = string
  description = "owner/repo allowed to assume the CI service account via OIDC"
}
variable "k8s_version" {
  type    = string
  default = "1.31"
}
variable "apps_nodes" {
  type    = object({ min = number, max = number, cores = number, memory = number })
  default = { min = 2, max = 8, cores = 4, memory = 8 }
}
variable "loadgen_nodes_max" {
  type        = number
  default     = 0
  description = "Set to 6-10 only during load-test windows (preemptible), then back to 0."
}
