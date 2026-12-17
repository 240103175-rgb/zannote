{{- define "zn.labels" -}}
app.kubernetes.io/part-of: zannote
app.kubernetes.io/managed-by: {{ .Release.Service }}
zannote.kz/env: {{ .Values.env }}
{{- end }}

{{- define "zn.image" -}}
{{ .root.Values.image.registry }}/{{ .name }}:{{ .root.Values.image.tag | toString }}
{{- end }}

{{- define "zn.envFrom" -}}
envFrom:
  - configMapRef: { name: {{ .Release.Name }}-config }
  - secretRef: { name: {{ .Release.Name }}-secrets }
env:
  # OpenTelemetry resource identity (semantic conventions), read by Resource.create in the app
  - { name: K8S_POD_NAME, valueFrom: { fieldRef: { fieldPath: metadata.name } } }
  - { name: K8S_POD_UID, valueFrom: { fieldRef: { fieldPath: metadata.uid } } }
  - { name: K8S_NAMESPACE, valueFrom: { fieldRef: { fieldPath: metadata.namespace } } }
  - name: OTEL_RESOURCE_ATTRIBUTES
    value: "service.version={{ .Values.image.tag | toString }},service.instance.id=$(K8S_POD_NAME),k8s.pod.name=$(K8S_POD_NAME),k8s.pod.uid=$(K8S_POD_UID),k8s.namespace.name=$(K8S_NAMESPACE)"
{{- end }}

{{/* liveness = process alive; readiness = deps reachable; startup = slow first boot */}}
{{- define "zn.apiProbes" -}}
startupProbe:
  httpGet: { path: /healthz, port: http }
  periodSeconds: 3
  failureThreshold: 30
livenessProbe:
  httpGet: { path: /healthz, port: http }
  periodSeconds: 10
  failureThreshold: 3
readinessProbe:
  httpGet: { path: /readyz, port: http }
  periodSeconds: 5
  timeoutSeconds: 5
  failureThreshold: 2
{{- end }}
