output "ingress_ip" {
  value = yandex_vpc_address.ingress.external_ipv4_address[0].address
}
output "registry" {
  value = "cr.yandexcloud.kz/${yandex_container_registry.main.id}"
}
output "cluster_id" {
  value = yandex_kubernetes_cluster.main.id
}
output "pg_host" {
  value = "c-${yandex_mdb_postgresql_cluster.main.id}.rw.mdb.yandexcloud.kz"
}
output "dns_nameservers_note" {
  value = "Point the domain's NS records at the registrar to the Yandex Cloud DNS servers for this zone."
}
output "ci_service_account_id" {
  value = yandex_iam_service_account.ci.id
}
output "lockbox_secret_id" {
  value = yandex_lockbox_secret.app.id
}
output "lockbox_dev_secret_id" {
  value = yandex_lockbox_secret.dev.id
}
