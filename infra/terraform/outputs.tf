output "ingress_ip" {
  description = "Public IPv4 of the ingress load balancer; point the domain A records here"
  value       = yandex_vpc_address.ingress.external_ipv4_address[0].address
}
output "registry" {
  description = "Container Registry URL that CI pushes images to"
  value       = "cr.yandexcloud.kz/${yandex_container_registry.main.id}"
}
output "cluster_id" {
  description = "Managed Kubernetes cluster id"
  value       = yandex_kubernetes_cluster.main.id
}
output "pg_host" {
  description = "Read-write host name of the Managed PostgreSQL cluster"
  value       = "c-${yandex_mdb_postgresql_cluster.main.id}.rw.mdb.yandexcloud.kz"
}
output "dns_nameservers_note" {
  description = "Manual step: delegate the domain to Yandex Cloud DNS at the registrar"
  value       = "Point the domain's NS records at the registrar to the Yandex Cloud DNS servers for this zone."
}
output "ci_service_account_id" {
  description = "Service account that GitHub Actions assumes through OIDC"
  value       = yandex_iam_service_account.ci.id
}
output "lockbox_secret_id" {
  description = "Lockbox secret with the prod application settings"
  value       = yandex_lockbox_secret.app.id
}
output "lockbox_dev_secret_id" {
  description = "Lockbox secret with the dev application settings"
  value       = yandex_lockbox_secret.dev.id
}
