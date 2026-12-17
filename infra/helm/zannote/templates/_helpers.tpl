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
