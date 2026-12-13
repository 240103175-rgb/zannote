# Small footprint for the 38 400 ₸ Yandex Cloud grant (until the defense + load-test windows).
#   terraform plan -var-file=terraform.tfvars -var-file=profiles/grant.tfvars
# Same architecture as prod (K8s + HPA, managed PostgreSQL + pooler, Valkey, registry, DNS, TLS),
# fewer and smaller machines. What is given up, and why that is acceptable for the course:
#   - one PostgreSQL host (no replica): backups + restore drill still prove recovery;
#   - 50 % guaranteed vCPU on system/apps nodes: fine at idle, HPA adds apps nodes under load;
#   - no paid L3/L4 DDoS IP: L7 WAF (ModSecurity CRS) + per-IP rate limits stay on.
# Before a big load tier: raise apps_nodes.max and loadgen_nodes_max, run, then set them back.
system_nodes       = { count = 1, cores = 4, memory = 8 }
apps_nodes         = { min = 1, max = 3, cores = 2, memory = 4 }
node_core_fraction = 50
postgres           = { preset = "s3-c2-m8", disk_size = 20, hosts = 1 }
valkey             = { preset = "hm3-c2-m8", disk_size = 16 }
ddos_protection    = false
loadgen_nodes_max  = 0
