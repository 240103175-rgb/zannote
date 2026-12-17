# Platform evidence — run 50097572783 at 2026-12-17T16:11:56Z
Collected by `scripts/ci/evidence/collect.py` (read-only except the opt-in drills).

## 1. DEV environment

### DNS (1.1.1.1)
```
zannote.kz: 5.35.104.80
api.zannote.kz: 5.35.104.80
dev.zannote.kz: 5.35.104.80
obs.zannote.kz: 5.35.104.80
```

### HTTPS
```
https://dev.zannote.kz/  HTTP 200  954 ms
https://dev.zannote.kz/api/readyz  HTTP 200  1218 ms
https://zannote.kz/  HTTP 200  1240 ms
https://api.zannote.kz/readyz  HTTP 200  951 ms
https://obs.zannote.kz/login  HTTP 200  949 ms
```

### dev.zannote.kz certificate
```
issuer=C=US, O=Let's Encrypt, CN=YR1
notAfter=Mar 15 07:16:42 2027 GMT
```

### Namespaces
```
NAME               STATUS   AGE
argo-rollouts      Active   3d21h
argocd             Active   3d21h
cert-manager       Active   3d21h
default            Active   3d22h
external-secrets   Active   3d22h
ingress-nginx      Active   3d21h
kube-node-lease    Active   3d22h
kube-public        Active   3d22h
kube-system        Active   3d22h
observability      Active   3d21h
zannote-dev        Active   3d18h
zannote-prod       Active   3d18h
```

### Workloads in zannote-dev
```
NAME                                      READY   STATUS    RESTARTS   AGE    IP               NODE                        NOMINATED NODE   READINESS GATES
pod/zannote-dev-api-67d5cd6468-2lqj7      1/1     Running   0          2d8h   10.112.128.112   dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-dev-web-5f84485b85-jhb2b      1/1     Running   0          2d8h   10.112.128.109   dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-dev-worker-7fb689c487-8cgp9   1/1     Running   0          2d8h   10.112.128.111   dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-dev-worker-7fb689c487-bdqq2   1/1     Running   0          66s    10.112.128.66    dir9e8am17srl9139jsd-aril   <none>           <none>

NAME                                 READY   UP-TO-DATE   AVAILABLE   AGE    CONTAINERS   IMAGES                                                   SELECTOR
deployment.apps/zannote-dev-api      1/1     1            1           2d9h   api          cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/api:3404fce       app=api,release=zannote-dev
deployment.apps/zannote-dev-web      1/1     1            1           2d9h   web          cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/web-dev:3404fce   app=web,release=zannote-dev
deployment.apps/zannote-dev-worker   2/2     2            2           2d9h   worker       cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/api:3404fce       app=worker,release=zannote-dev

NAME                                                     REFERENCE                       TARGETS         MINPODS   MAXPODS   REPLICAS   AGE
horizontalpodautoscaler.autoscaling/zannote-dev-api      Deployment/zannote-dev-api      cpu: 12%/70%    1         4         1          2d9h
horizontalpodautoscaler.autoscaling/zannote-dev-web      Deployment/zannote-dev-web      cpu: 2%/70%     1         3         1          2d9h
horizontalpodautoscaler.autoscaling/zannote-dev-worker   Deployment/zannote-dev-worker   cpu: 150%/70%   1         2         2          2d9h

NAME                                            MIN AVAILABLE   MAX UNAVAILABLE   ALLOWED DISRUPTIONS   AGE
poddisruptionbudget.policy/zannote-dev-api      1               N/A               0                     2d9h
poddisruptionbudget.policy/zannote-dev-web      1               N/A               0                     2d9h
poddisruptionbudget.policy/zannote-dev-worker   1               N/A               1                     2d9h
```

### Secret names in zannote-dev (names only)
```
NAME                         TYPE                DATA   AGE
secret/zannote-dev-api-tls   kubernetes.io/tls   2      2d7h
secret/zannote-dev-secrets   Opaque              3      2d9h
secret/zannote-dev-web-tls   kubernetes.io/tls   2      2d7h

NAME                                                     STORE            REFRESH INTERVAL   STATUS         READY
externalsecret.external-secrets.io/zannote-dev-secrets   yandex-lockbox   15m                SecretSynced   True
```

### Workloads in zannote-prod
```
NAME                                       READY   STATUS      RESTARTS   AGE     IP               NODE                        NOMINATED NODE   READINESS GATES
pod/zannote-prod-api-655d94f7c4-brdxr      1/1     Running     0          12m     10.112.128.58    dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-api-7cbd89499b-m9gq9      1/1     Running     0          2m20s   10.112.128.65    dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-migrate-0ac0255-gdlkb     0/1     Completed   0          21h     10.112.128.177   dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-migrate-3de7853-dmbnj     0/1     Completed   0          21h     10.112.129.190   dirpqenc00kvlghf2chs-osun   <none>           <none>
pod/zannote-prod-web-8647b94c64-btmnp      1/1     Running     0          2m21s   10.112.128.64    dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-worker-5585b476b9-4csr5   1/1     Running     0          2m21s   10.112.128.63    dir9e8am17srl9139jsd-aril   <none>           <none>

NAME                                  READY   UP-TO-DATE   AVAILABLE   AGE     CONTAINERS   IMAGES                                                    SELECTOR
deployment.apps/zannote-prod-web      1/1     1            1           3d18h   web          cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/web-prod:427d7fc   app=web,release=zannote-prod
deployment.apps/zannote-prod-worker   1/1     1            1           3d18h   worker       cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/api:427d7fc        app=worker,release=zannote-prod

NAME                                   DESIRED   CURRENT   UP-TO-DATE   AVAILABLE   AGE
rollout.argoproj.io/zannote-prod-api   1         2         1            2           3d18h

NAME                                                      REFERENCE                        TARGETS        MINPODS   MAXPODS   REPLICAS   AGE
horizontalpodautoscaler.autoscaling/zannote-prod-api      Rollout/zannote-prod-api         cpu: 2%/65%    1         6         1          3d18h
horizontalpodautoscaler.autoscaling/zannote-prod-web      Deployment/zannote-prod-web      cpu: 1%/65%    1         4         1          3d18h
horizontalpodautoscaler.autoscaling/zannote-prod-worker   Deployment/zannote-prod-worker   cpu: 40%/70%   1         6         1          3d18h

NAME                                             MIN AVAILABLE   MAX UNAVAILABLE   ALLOWED DISRUPTIONS   AGE
poddisruptionbudget.policy/zannote-prod-api      1               N/A               1                     3d18h
poddisruptionbudget.policy/zannote-prod-web      1               N/A               0                     3d18h
poddisruptionbudget.policy/zannote-prod-worker   1               N/A               0                     3d18h
```

### Secret names in zannote-prod (names only)
```
NAME                          TYPE                DATA   AGE
secret/zannote-prod-api-tls   kubernetes.io/tls   2      2d7h
secret/zannote-prod-secrets   Opaque              6      3d18h
secret/zannote-prod-web-tls   kubernetes.io/tls   2      2d7h

NAME                                                      STORE            REFRESH INTERVAL   STATUS         READY
externalsecret.external-secrets.io/zannote-prod-secrets   yandex-lockbox   15m                SecretSynced   True
```

### Argo CD zannote-dev
```
sync=OutOfSync health=Healthy revision=3404fcebf4d6b8f9dd8c095769c4bbc072e92791 image.tag=3404fce
```

### Argo CD zannote-prod
```
sync=Synced health=Suspended revision=202cc0e68f1e7e7b618f10630dd1d510154639ed image.tag=427d7fc
```

### Configuration fingerprints (hashes, not values)
```
dev : db_host#47382c65 db_name#5c8c523f ZN_ENV=dev ZN_LLM_MODE=fake ZN_POLAR_MODE=fake
prod: db_host#47382c65 db_name#714b7a41 ZN_ENV=prod ZN_LLM_MODE=gemini ZN_POLAR_MODE=sandbox
```

DEV uses the same database as PROD: **False**

## 2. Observability stack

### Pods in observability
```
NAME                                                        READY   STATUS             RESTARTS   AGE     IP              NODE                        NOMINATED NODE   READINESS GATES
alertmanager-kube-prometheus-stack-alertmanager-0           2/2     Running            0          3d21h   10.112.129.12   dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-grafana-79689bc84b-s9ftp              3/3     Running            0          3d21h   10.112.129.8    dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-kube-state-metrics-854d8d684c-tzxpt   1/1     Running            0          3d21h   10.112.129.10   dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-operator-6655b7c4c7-7nfqc             1/1     Running            0          3d21h   10.112.129.7    dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-prometheus-node-exporter-t8m9l        1/1     Running            0          3d21h   10.10.0.6       dir9e8am17srl9139jsd-aril   <none>           <none>
kube-prometheus-stack-prometheus-node-exporter-w5ktx        1/1     Running            0          3d21h   10.10.0.8       dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-0                                                      2/2     Running            0          3d21h   10.112.129.33   dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-canary-42p8q                                           1/1     Running            0          3d21h   10.112.128.19   dir9e8am17srl9139jsd-aril   <none>           <none>
loki-canary-6vrtl                                           1/1     Running            0          3d21h   10.112.129.28   dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-chunks-cache-0                                         0/2     Pending            0          3d21h   <none>          <none>                      <none>           <none>
loki-gateway-7b9d5d5c47-lgczk                               1/1     Running            0          3d21h   10.112.129.29   dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-results-cache-0                                        2/2     Running            0          3d21h   10.112.129.30   dirpqenc00kvlghf2chs-osun   <none>           <none>
oncall-responder-674f56dd7b-qnr7j                           0/1     InvalidImageName   0          3d21h   10.112.128.22   dir9e8am17srl9139jsd-aril   <none>           <none>
otel-collector-opentelemetry-collector-86cdbc8fd6-92wn5     1/1     Running            0          3d21h   10.112.128.21   dir9e8am17srl9139jsd-aril   <none>           <none>
otel-collector-opentelemetry-collector-86cdbc8fd6-zcn6r     1/1     Running            0          3d21h   10.112.129.32   dirpqenc00kvlghf2chs-osun   <none>           <none>
pg-exporter-prometheus-postgres-exporter-5c58484c94-v6fqw   1/1     Running            0          3d21h   10.112.129.27   dirpqenc00kvlghf2chs-osun   <none>           <none>
prometheus-kube-prometheus-stack-prometheus-0               2/2     Running            0          3d21h   10.112.129.15   dirpqenc00kvlghf2chs-osun   <none>           <none>
promtail-c8tkm                                              1/1     Running            0          3d21h   10.112.128.20   dir9e8am17srl9139jsd-aril   <none>           <none>
promtail-djm5h                                              1/1     Running            0          3d21h   10.112.129.31   dirpqenc00kvlghf2chs-osun   <none>           <none>
tempo-0                                                     1/1     Running            0          3d21h   10.112.129.34   dirpqenc00kvlghf2chs-osun   <none>           <none>
```

Test traffic at 2026-12-17T16:12:59Z: 30 GET (readyz + /v1/library) with W3C traceparent trace id `99f4ef7fa334173f9bda34d04caf65a0`: 30/30 HTTP 200, client latency p50 773 ms, max 2235 ms.

### Request rate by route, prod (req/s, 5m)
```
{"route": "/healthz"} = 0.0598
{"route": "/readyz"} = 0.0985
{"route": "/metrics"} = 0.1057
{"route": "/v1/site/content"} = 0
{"route": "/v1/library"} = 0.04811
{"route": "/v1/library/{slug}/text"} = 0
```

### 5xx ratio, prod (5m)
```
<no data>
```

### Latency p50/p95/p99, prod (s, 5m)
```
{"q": "p50"} = 0.005955
{"q": "p95"} = 0.02221
{"q": "p99"} = 0.0798
```

### CPU used / requested by pod, prod
```
{"pod": "zannote-prod-api-655d94f7c4-brdxr"} = 0.02819
{"pod": "zannote-prod-api-7cbd89499b-m9gq9"} = 0.1161
{"pod": "zannote-prod-web-8647b94c64-btmnp"} = 0.03927
{"pod": "zannote-prod-worker-5585b476b9-4csr5"} = 0.3186
```

### Memory working set / limit by pod, prod
```
{"pod": "zannote-prod-api-655d94f7c4-brdxr"} = 0.3598
{"pod": "zannote-prod-api-7cbd89499b-m9gq9"} = 0.3549
{"pod": "zannote-prod-web-8647b94c64-btmnp"} = 0.1407
{"pod": "zannote-prod-worker-5585b476b9-4csr5"} = 0.08827
```

### Pods not Ready (all app namespaces)
```
{"namespace": "zannote-dev"} = 0
{"namespace": "zannote-prod"} = 2
```

### HPA current replicas
```
{"horizontalpodautoscaler": "zannote-prod-web"} = 1
{"horizontalpodautoscaler": "zannote-prod-api"} = 1
{"horizontalpodautoscaler": "zannote-prod-worker"} = 1
{"horizontalpodautoscaler": "zannote-dev-worker"} = 2
{"horizontalpodautoscaler": "zannote-dev-api"} = 1
{"horizontalpodautoscaler": "zannote-dev-web"} = 1
```

### Postgres connections by state
```
{"state": "active"} = 1
{"state": "disabled"} = 0
{"state": "fastpath function call"} = 0
{"state": "idle"} = 1
{"state": "idle in transaction"} = 0
{"state": "idle in transaction (aborted)"} = 0
```

### External calls by integration/outcome (1h)
```
<no data>
```

### Circuit breakers open
```
<no data>
```

### Scrape targets up
```
{"job": "kubelet"} = 6
{"job": "node-exporter"} = 2
{"job": "kube-proxy"} = 0
{"job": "apiserver"} = 1
{"job": "kube-prometheus-stack-prometheus"} = 2
{"job": "coredns"} = 2
{"job": "kube-prometheus-stack-grafana"} = 1
{"job": "ingress-nginx-controller-metrics"} = 2
{"job": "kube-state-metrics"} = 1
{"job": "kube-prometheus-stack-operator"} = 1
{"job": "kube-prometheus-stack-alertmanager"} = 2
{"job": "pg-exporter-prometheus-postgres-exporter"} = 1
{"job": "zannote-dev-api"} = 1
{"job": "zannote-prod-api"} = 2
```

### Tempo trace 99f4ef7fa334173f9bda34d04caf65a0
```
{"error": "Error from server (NotFound): the server could not find the requested resource\n"}
```

### Loki: app log lines with trace_id 99f4ef7fa334173f9bda34d04caf65a0 (fields filtered)
```
matched: 0
```

## 5. Log → trace correlation (real traffic, last 30 min)

Loki lines with a trace_id in zannote-prod (30 min): 0
No log line's trace was found in Tempo (tail sampling keeps errors, > 2 s, and 20 % of the rest).

All Loki lines in zannote-prod (30 min): [{"metric": {}, "value": [1797524035.882, "1194"]}]
One api log line is not JSON.

### Tempo search: 5 most recent traces (1 h)
```
[
{
"traceID": "a589312aacc261f94a383681128b62",
"root": "zannote-api",
"name": "PING",
"ms": null
},
{
"traceID": "c61f057efd3d52fdd37f236d9dac94",
"root": "zannote-api",
"name": "PING",
"ms": null
},
{
"traceID": "8d905f361af6de14242846668d736",
"root": "zannote-api",
"name": "SELECT",
"ms": 1
},
{
"traceID": "d05e9a10f3378faf6e909d20c08fac",
"root": "zannote-api",
"name": "SELECT",
"ms": 1
},
{
"traceID": "116e1aa13504d5d63a3a24df78aeeeb",
"root": "zannote-api",
"name": "connect",
"ms": 8
}
]
```

### Real request trace 1d2efa7c81663881dc68c229a342b428 (None): 7 spans
```
connect  2 ms
SELECT  18 ms
SELECT  1 ms
GET /v1/library http send  0 ms
GET /v1/library http send  0 ms
GET /v1/library http send  0 ms
GET /v1/library  28 ms
```
Loki lines carrying this trace id (1 h): 0

## 4. Alert path diagnostics (read-only)

### oncall-responder: image, status, events
```
image=cr.yandexcloud.kz/REGISTRY_ID/oncall:latest ready=
ld=3
    Readiness:  http-get http://:http/healthz delay=0s timeout=1s period=10s successThreshold=1 failureThreshold=3
    Environment Variables from:
      oncall-responder  Secret  Optional: false
    Environment:
      PROM_URL:     http://kube-prometheus-stack-prometheus.observability:9090
      LOKI_URL:     http://loki-gateway.observability
      TEMPO_URL:    http://tempo.observability:3100
      GRAFANA_URL:  https://obs.zannote.kz
      GH_REPO:      ORG/zannote
    Mounts:         <none>
Conditions:
  Type                        Status
  PodReadyToStartContainers   True 
  Initialized                 True 
  Ready                       False 
  ContainersReady             False 
  PodScheduled                True 
Volumes:                      <none>
QoS Class:                    Burstable
Node-Selectors:               <none>
Tolerations:                  node.kubernetes.io/not-ready:NoExecute op=Exists for 300s
                              node.kubernetes.io/unreachable:NoExecute op=Exists for 300s
Events:
  Type     Reason         Age                        From     Message
  ----     ------         ----                       ----     -------
  Warning  InspectFailed  4m46s (x25949 over 3d21h)  kubelet  spec.containers{responder}: Failed to apply default image tag "cr.yandexcloud.kz/REGISTRY_ID/oncall:latest": couldn't parse image name "cr.yandexcloud.kz/REGISTRY_ID/oncall:latest": invalid reference format: repository name (REGISTRY_ID/oncall) must be lowercase
```

### Secrets used by the alert path (key names only)
```
oncall-responder: Error from server (NotFound): secrets "oncall-responder" not found
oncall-webhook: keys=['token']
oncall-telegram: keys=['token']
grafana-admin: keys=['password', 'user']
```

Telegram token for Alertmanager is the bootstrap placeholder: **True**

### Alertmanager notifications by integration (total / failed, since start)
```
discord: 0
email: 0
msteams: 0
opsgenie: 0
pagerduty: 0
pushover: 0
slack: 0
sns: 0
telegram: 319
victorops: 0
webex: 0
webhook: 37240
wechat: 0
--- failed
discord: 0
email: 0
msteams: 0
opsgenie: 0
pagerduty: 0
pushover: 0
slack: 0
sns: 0
telegram: 319
victorops: 0
webex: 0
webhook: 37227
wechat: 0
```

### Firing alerts now
```
["KubePodNotReady", "KubeProxyDown", "AlertmanagerFailedToSendAlerts", "TargetDown", "KubeContainerWaiting", "KubePodNotReady", "KubeControllerManagerDown", "KubeDeploymentReplicasMismatch", "KubeCPUOvercommit", "KubeDeploymentRolloutStuck", "Watchdog", "KubeStatefulSetReplicasMismatch", "KubeSchedulerDown", "KubeMemoryOvercommit"]
```
