# Platform evidence — run 50107841271 at 2026-12-17T16:59:26Z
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
https://dev.zannote.kz/  HTTP 200  650 ms
https://dev.zannote.kz/api/readyz  HTTP 200  670 ms
https://zannote.kz/  HTTP 200  682 ms
https://api.zannote.kz/readyz  HTTP 200  673 ms
https://obs.zannote.kz/login  HTTP 200  679 ms
```

### dev.zannote.kz certificate
```
issuer=C=US, O=Let's Encrypt, CN=YR1
notAfter=Mar 15 07:16:42 2027 GMT
```

### Namespaces
```
NAME               STATUS   AGE
argo-rollouts      Active   3d22h
argocd             Active   3d22h
cert-manager       Active   3d22h
default            Active   3d23h
external-secrets   Active   3d22h
ingress-nginx      Active   3d22h
kube-node-lease    Active   3d23h
kube-public        Active   3d23h
kube-system        Active   3d23h
observability      Active   3d22h
zannote-dev        Active   3d19h
zannote-prod       Active   3d19h
```

### Workloads in zannote-dev
```
NAME                                      READY   STATUS    RESTARTS   AGE    IP               NODE                        NOMINATED NODE   READINESS GATES
pod/zannote-dev-api-67d5cd6468-t78tp      1/1     Running   0          28m    10.112.128.78    dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-dev-web-5f84485b85-jhb2b      1/1     Running   0          2d8h   10.112.128.109   dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-dev-worker-7fb689c487-pkxd5   1/1     Running   0          29m    10.112.128.77    dir9e8am17srl9139jsd-aril   <none>           <none>

NAME                                 READY   UP-TO-DATE   AVAILABLE   AGE    CONTAINERS   IMAGES                                                   SELECTOR
deployment.apps/zannote-dev-api      1/1     1            1           2d9h   api          cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/api:3404fce       app=api,release=zannote-dev
deployment.apps/zannote-dev-web      1/1     1            1           2d9h   web          cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/web-dev:3404fce   app=web,release=zannote-dev
deployment.apps/zannote-dev-worker   1/1     1            1           2d9h   worker       cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/api:3404fce       app=worker,release=zannote-dev

NAME                                                     REFERENCE                       TARGETS         MINPODS   MAXPODS   REPLICAS   AGE
horizontalpodautoscaler.autoscaling/zannote-dev-api      Deployment/zannote-dev-api      cpu: 10%/70%    1         4         1          2d9h
horizontalpodautoscaler.autoscaling/zannote-dev-web      Deployment/zannote-dev-web      cpu: 2%/70%     1         3         1          2d9h
horizontalpodautoscaler.autoscaling/zannote-dev-worker   Deployment/zannote-dev-worker   cpu: 149%/70%   1         2         2          2d9h

NAME                                            MIN AVAILABLE   MAX UNAVAILABLE   ALLOWED DISRUPTIONS   AGE
poddisruptionbudget.policy/zannote-dev-api      1               N/A               0                     2d9h
poddisruptionbudget.policy/zannote-dev-web      1               N/A               0                     2d9h
poddisruptionbudget.policy/zannote-dev-worker   1               N/A               0                     2d9h
```

### Secret names in zannote-dev (names only)
```
NAME                         TYPE                DATA   AGE
secret/zannote-dev-api-tls   kubernetes.io/tls   2      2d8h
secret/zannote-dev-secrets   Opaque              3      2d9h
secret/zannote-dev-web-tls   kubernetes.io/tls   2      2d8h

NAME                                                     STORE            REFRESH INTERVAL   STATUS         READY
externalsecret.external-secrets.io/zannote-dev-secrets   yandex-lockbox   15m                SecretSynced   True
```

### Workloads in zannote-prod
```
NAME                                       READY   STATUS      RESTARTS   AGE    IP               NODE                        NOMINATED NODE   READINESS GATES
pod/zannote-prod-api-6f679548b4-jmzw9      1/1     Running     0          8m2s   10.112.128.94    dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-migrate-0ac0255-gdlkb     0/1     Completed   0          22h    10.112.128.177   dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-migrate-3de7853-dmbnj     0/1     Completed   0          22h    10.112.129.190   dirpqenc00kvlghf2chs-osun   <none>           <none>
pod/zannote-prod-web-78b44b77f4-qrtcm      1/1     Running     0          8m2s   10.112.128.92    dir9e8am17srl9139jsd-aril   <none>           <none>
pod/zannote-prod-worker-6794b776b9-429gd   1/1     Running     0          8m2s   10.112.128.93    dir9e8am17srl9139jsd-aril   <none>           <none>

NAME                                  READY   UP-TO-DATE   AVAILABLE   AGE     CONTAINERS   IMAGES                                                    SELECTOR
deployment.apps/zannote-prod-web      1/1     1            1           3d18h   web          cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/web-prod:ab71352   app=web,release=zannote-prod
deployment.apps/zannote-prod-worker   1/1     1            1           3d18h   worker       cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/api:ab71352        app=worker,release=zannote-prod

NAME                                   DESIRED   CURRENT   UP-TO-DATE   AVAILABLE   AGE
rollout.argoproj.io/zannote-prod-api   1         1         1            1           3d18h

NAME                                                      REFERENCE                        TARGETS        MINPODS   MAXPODS   REPLICAS   AGE
horizontalpodautoscaler.autoscaling/zannote-prod-api      Rollout/zannote-prod-api         cpu: 2%/65%    1         6         1          3d18h
horizontalpodautoscaler.autoscaling/zannote-prod-web      Deployment/zannote-prod-web      cpu: 2%/65%    1         4         1          3d18h
horizontalpodautoscaler.autoscaling/zannote-prod-worker   Deployment/zannote-prod-worker   cpu: 41%/70%   1         6         1          3d18h

NAME                                             MIN AVAILABLE   MAX UNAVAILABLE   ALLOWED DISRUPTIONS   AGE
poddisruptionbudget.policy/zannote-prod-api      1               N/A               0                     3d18h
poddisruptionbudget.policy/zannote-prod-web      1               N/A               0                     3d18h
poddisruptionbudget.policy/zannote-prod-worker   1               N/A               0                     3d18h
```

### Secret names in zannote-prod (names only)
```
NAME                          TYPE                DATA   AGE
secret/zannote-prod-api-tls   kubernetes.io/tls   2      2d8h
secret/zannote-prod-secrets   Opaque              6      3d18h
secret/zannote-prod-web-tls   kubernetes.io/tls   2      2d8h

NAME                                                      STORE            REFRESH INTERVAL   STATUS         READY
externalsecret.external-secrets.io/zannote-prod-secrets   yandex-lockbox   15m                SecretSynced   True
```

### Argo CD zannote-dev
```
sync=OutOfSync health=Progressing revision=3404fcebf4d6b8f9dd8c095769c4bbc072e92791 image.tag=3404fce
```

### Argo CD zannote-prod
```
sync=Synced health=Healthy revision=15352ca5a69bf3261597afbfcdf3731c92e0de58 image.tag=ab71352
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
NAME                                                        READY   STATUS    RESTARTS   AGE     IP               NODE                        NOMINATED NODE   READINESS GATES
alertmanager-kube-prometheus-stack-alertmanager-0           2/2     Running   0          3d22h   10.112.129.12    dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-grafana-79689bc84b-s9ftp              3/3     Running   0          3d22h   10.112.129.8     dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-kube-state-metrics-854d8d684c-tzxpt   1/1     Running   0          3d22h   10.112.129.10    dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-operator-6655b7c4c7-7nfqc             1/1     Running   0          3d22h   10.112.129.7     dirpqenc00kvlghf2chs-osun   <none>           <none>
kube-prometheus-stack-prometheus-node-exporter-t8m9l        1/1     Running   0          3d22h   10.10.0.6        dir9e8am17srl9139jsd-aril   <none>           <none>
kube-prometheus-stack-prometheus-node-exporter-w5ktx        1/1     Running   0          3d22h   10.10.0.8        dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-0                                                      2/2     Running   0          3d22h   10.112.129.33    dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-canary-42p8q                                           1/1     Running   0          3d22h   10.112.128.19    dir9e8am17srl9139jsd-aril   <none>           <none>
loki-canary-6vrtl                                           1/1     Running   0          3d22h   10.112.129.28    dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-chunks-cache-0                                         0/2     Pending   0          3d22h   <none>           <none>                      <none>           <none>
loki-gateway-7b9d5d5c47-lgczk                               1/1     Running   0          3d22h   10.112.129.29    dirpqenc00kvlghf2chs-osun   <none>           <none>
loki-results-cache-0                                        2/2     Running   0          3d22h   10.112.129.30    dirpqenc00kvlghf2chs-osun   <none>           <none>
oncall-responder-7df798fd86-pg9wp                           1/1     Running   0          2m4s    10.112.129.245   dirpqenc00kvlghf2chs-osun   <none>           <none>
otel-collector-opentelemetry-collector-86cdbc8fd6-92wn5     1/1     Running   0          3d22h   10.112.128.21    dir9e8am17srl9139jsd-aril   <none>           <none>
otel-collector-opentelemetry-collector-86cdbc8fd6-zcn6r     1/1     Running   0          3d22h   10.112.129.32    dirpqenc00kvlghf2chs-osun   <none>           <none>
pg-exporter-prometheus-postgres-exporter-5c58484c94-v6fqw   1/1     Running   0          3d22h   10.112.129.27    dirpqenc00kvlghf2chs-osun   <none>           <none>
prometheus-kube-prometheus-stack-prometheus-0               2/2     Running   0          3d22h   10.112.129.15    dirpqenc00kvlghf2chs-osun   <none>           <none>
promtail-c8tkm                                              1/1     Running   0          3d22h   10.112.128.20    dir9e8am17srl9139jsd-aril   <none>           <none>
promtail-djm5h                                              1/1     Running   0          3d22h   10.112.129.31    dirpqenc00kvlghf2chs-osun   <none>           <none>
tempo-0                                                     1/1     Running   0          3d22h   10.112.129.34    dirpqenc00kvlghf2chs-osun   <none>           <none>
```

Test traffic at 2026-12-17T17:00:26Z: 30 GET (readyz + /v1/library) with W3C traceparent trace id `cebfeaed3f69971007744f8434eacc90`: 30/30 HTTP 200, client latency p50 681 ms, max 964 ms.

### Request rate by route, prod (req/s, 5m)
```
{"route": "/metrics"} = 0.09701
{"route": "/healthz"} = 0.06837
{"route": "/readyz"} = 0.1847
{"route": "/v1/library"} = 0.03509
{"route": "/v1/site/content"} = 0
```

### 5xx ratio, prod (5m)
```
<no data>
```

### Latency p50/p95/p99, prod (s, 5m)
```
{"q": "p50"} = 0.005502
{"q": "p95"} = 0.01757
{"q": "p99"} = 0.02491
```

### CPU used / requested by pod, prod
```
{"pod": "zannote-prod-web-78b44b77f4-qrtcm"} = 0.011
{"pod": "zannote-prod-worker-6794b776b9-429gd"} = 0.4081
{"pod": "zannote-prod-api-6f679548b4-jmzw9"} = 0.03076
```

### Memory working set / limit by pod, prod
```
{"pod": "zannote-prod-web-78b44b77f4-qrtcm"} = 0.1824
{"pod": "zannote-prod-worker-6794b776b9-429gd"} = 0.09949
{"pod": "zannote-prod-api-6f679548b4-jmzw9"} = 0.3548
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
{"job": "zannote-prod-api"} = 1
```

### Tempo trace cebfeaed3f69971007744f8434eacc90
```
{"error": "Error from server (NotFound): the server could not find the requested resource\n"}
```

### Loki: app log lines with trace_id cebfeaed3f69971007744f8434eacc90 (fields filtered)
```
matched: 0
```

## 5. Log → trace correlation (real traffic, last 30 min)

Loki lines with a trace_id in zannote-prod (30 min): 65

### Log line (fields filtered) → trace 3b56fba7b8574d58ee39db7fbe813ac2
```
{"event": "http_request", "level": "info", "trace_id": "3b56fba7b8574d58ee39db7fbe813ac2", "route": "/v1/library", "method": "GET", "status": 200, "duration_ms": 21.8, "timestamp": "2026-12-17T16:49:04.286058Z"}
```

### Tempo trace 3b56fba7b8574d58ee39db7fbe813ac2: 7 spans
```
GET /v1/library  23 ms
GET /v1/library http send  0 ms
GET /v1/library http send  0 ms
GET /v1/library http send  0 ms
connect  2 ms
SELECT  15 ms
SELECT  1 ms
```

All Loki lines in zannote-prod (30 min): [{"metric": {}, "value": [1797526891.787, "1277"]}]
Field names of one api log line: ['duration_ms', 'event', 'level', 'method', 'route', 'span_id', 'status', 'timestamp', 'trace_id']

### Tempo search: 5 most recent traces (1 h)
```
[
{
"traceID": "6530fd332df03dfb3b6c09f9a901af",
"root": "zannote-api",
"name": "connect",
"ms": 2
},
{
"traceID": "ec03c3bfff77ba061c1860de1012d3",
"root": "zannote-api",
"name": "connect",
"ms": 15
},
{
"traceID": "5379dedaa33218d4cae817dd658a9c",
"root": "zannote-api",
"name": "connect",
"ms": 2
},
{
"traceID": "c52ccfbf0ee3db0a008c992ae38c11",
"root": "zannote-api",
"name": "PING",
"ms": null
},
{
"traceID": "d098d4c1163d564af8764361edf185",
"root": "zannote-api",
"name": "PING",
"ms": null
}
]
```

## 4. Alert path diagnostics (read-only)

### oncall-responder: image, status, events
```
image=cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/oncall:latest ready=1
          <none>
Conditions:
  Type                        Status
  PodReadyToStartContainers   True 
  Initialized                 True 
  Ready                       True 
  ContainersReady             True 
  PodScheduled                True 
Volumes:                      <none>
QoS Class:                    Burstable
Node-Selectors:               <none>
Tolerations:                  node.kubernetes.io/not-ready:NoExecute op=Exists for 300s
                              node.kubernetes.io/unreachable:NoExecute op=Exists for 300s
Events:
  Type     Reason     Age                    From               Message
  ----     ------     ----                   ----               -------
  Normal   Scheduled  3m36s                  default-scheduler  Successfully assigned observability/oncall-responder-7df798fd86-pg9wp to dirpqenc00kvlghf2chs-osun
  Normal   Pulled     3m36s                  kubelet            spec.containers{responder}: Container image "cr.yandexcloud.kz/crk6cemi0k0hepj4faj7/oncall:latest" already present on machine
  Normal   Created    3m36s                  kubelet            spec.containers{responder}: Created container: responder
  Normal   Started    3m35s                  kubelet            spec.containers{responder}: Started container responder
  Warning  Unhealthy  3m34s (x2 over 3m35s)  kubelet            spec.containers{responder}: Readiness probe failed: Get "http://10.112.129.245:8080/healthz": dial tcp 10.112.129.245:8080: connect: connection refused
```

### Secrets used by the alert path (key names only)
```
oncall-responder: keys=['ONCALL_TG_CHAT', 'ONCALL_WEBHOOK_TOKEN']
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
telegram: 322
victorops: 0
webex: 0
webhook: 37322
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
telegram: 322
victorops: 0
webex: 0
webhook: 37299
wechat: 0
```

### Firing alerts now
```
["KubePodNotReady", "KubeProxyDown", "TargetDown", "KubeControllerManagerDown", "KubeCPUOvercommit", "Watchdog", "KubeStatefulSetReplicasMismatch", "KubeSchedulerDown", "KubeMemoryOvercommit"]
```

## 3. Alert path drill (synthetic alert, not an incident)
Injected at 2026-12-17T17:01:46Z: HTTP 200

### Alertmanager notification counters (before → after)
```
before: ['webhook: sent=37322 failed=37299', 'telegram: sent=322 failed=322']
after : ['webhook: sent=37324 failed=37299', 'telegram: sent=323 failed=322']
first counter change after: 30 s (Prometheus scrape interval adds up to 30 s)
```

### Alertmanager: active drill alert
```
[{"name": "GameDayDrillSyntheticPage", "state": "active", "receivers": ["oncall-ai", "telegram-direct"]}]
```

Responder logged `page handled` for the drill alert: NOT seen

### AI on-call responder log (last 10 min, health checks dropped, tokens redacted)
```
INFO:     Started server process [1]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://0.0.0.0:8080 (Press CTRL+C to quit)
INFO:     10.112.129.12:35234 - "POST /alertmanager HTTP/1.1" 200 OK
INFO:     10.112.129.12:39268 - "POST /alertmanager HTTP/1.1" 200 OK
INFO:     10.112.129.12:35242 - "POST /alertmanager HTTP/1.1" 200 OK
```
