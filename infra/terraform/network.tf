resource "yandex_vpc_network" "main" {
  name = "zannote"
}

resource "yandex_vpc_subnet" "kz1a" {
  name           = "zannote-kz1-a"
  zone           = var.zone
  network_id     = yandex_vpc_network.main.id
  v4_cidr_blocks = ["10.10.0.0/16"]
}

# Static public IP for the ingress load balancer, with DDoS protection at L3/L4.
resource "yandex_vpc_address" "ingress" {
  name = "zannote-ingress"
  external_ipv4_address {
    zone_id                  = var.zone
    ddos_protection_provider = var.ddos_protection ? "qrator" : null
  }
}

resource "yandex_vpc_security_group" "k8s_public" {
  name       = "zannote-k8s-public"
  network_id = yandex_vpc_network.main.id
  ingress {
    description    = "HTTP (redirected to HTTPS by ingress-nginx)"
    protocol       = "TCP"
    port           = 80
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description    = "HTTPS"
    protocol       = "TCP"
    port           = 443
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    # A LoadBalancer Service is a NodePort underneath: the network load balancer forwards client
    # traffic to the node's NodePort, not to 80/443. Without this rule the ingress IP times out.
    # Required by Yandex Cloud for services published to the internet (Managed Kubernetes guide
    # "Configuring security groups"). Only ingress-nginx is a LoadBalancer; the rest is ClusterIP.
    description    = "NodePort range for the network load balancer (ingress-nginx)"
    protocol       = "TCP"
    from_port      = 30000
    to_port        = 32767
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
  ingress {
    description       = "NLB health checks"
    protocol          = "TCP"
    predefined_target = "loadbalancer_healthchecks"
  }
  ingress {
    description       = "intra-cluster"
    protocol          = "ANY"
    predefined_target = "self_security_group"
  }
  ingress {
    description    = "pod and service CIDRs"
    protocol       = "ANY"
    v4_cidr_blocks = ["10.96.0.0/16", "10.112.0.0/16", "10.10.0.0/16"]
  }
  egress {
    protocol       = "ANY"
    v4_cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "yandex_vpc_security_group" "data" {
  name       = "zannote-data"
  network_id = yandex_vpc_network.main.id
  ingress {
    description    = "Postgres via Odyssey pooler, only from the cluster subnet"
    protocol       = "TCP"
    port           = 6432
    v4_cidr_blocks = ["10.10.0.0/16"]
  }
  ingress {
    description    = "Valkey (TLS), only from the cluster subnet"
    protocol       = "TCP"
    port           = 6380
    v4_cidr_blocks = ["10.10.0.0/16"]
  }
}
