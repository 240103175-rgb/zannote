# Staging — подготовлено, не включено (#400)

Владелец выбрал вариант «Только подготовить»: конфигурация и инструкция есть, **ничего не развёрнуто,
ничего платного не включено**. Этот документ — точные шаги, если staging понадобится.

## Что такое staging у нас

| | dev.zannote.kz | staging.zannote.kz (план) | zannote.kz (prod) |
|---|---|---|---|
| Код | любая ветка (deploy-dev) | main **до** выкладки на prod | main после merge |
| Поведение | `ZN_ENV: dev`, вход для тестов включён | `ZN_ENV: prod` — как на проде, тестовый вход запрещён при старте | `ZN_ENV: prod` |
| Gemini | fake | fake (live — только с согласия владельца: бесплатная квота) | live через relay |
| Polar | fake | fake (sandbox — только с токеном sandbox в Lockbox staging) | sandbox |
| База | `zannote_dev` в том же кластере PostgreSQL | `zannote_staging` в том же кластере | `zannote` |
| Стоимость | 0 ₸ сверху | **0 ₸ сверху**: тот же кластер k8s, тот же кластер PostgreSQL, тот же Valkey | — |

Staging не создаёт новых платных ресурсов: новая база внутри существующего кластера PostgreSQL,
новый namespace в существующем кластере Kubernetes, один секрет Lockbox (бесплатно в наших объёмах).
Нагрузка — одна маленькая копия api/worker/web (запросы CPU 50m), как dev.

## Файлы

- `infra/helm/zannote/values-staging.yaml` — значения Helm. CI рендерит и проверяет их вместе с dev и prod
  (job `k8s-manifests`), поэтому файл не устареет незаметно.
- Ниже — Argo CD Application и шаги terraform. Они **не** добавлены в `infra/argocd/apps.yaml` и в terraform
  намеренно: добавление = развёртывание.

## Как включить (делает владелец, по шагам)

1. **Terraform (на Mac владельца, где лежит state).** По образцу блока dev в `infra/terraform/secrets_dns_ci.tf`
   добавить: базу `yandex_mdb_postgresql_database.app_staging` (`zannote_staging`), секрет Lockbox
   `zannote-staging` (URL базы, Valkey с отдельным индексом, свой `session_secret`), доступ ESO на чтение,
   DNS-запись `staging` и federated credential для GitHub environment `staging`.
   Выполнить `terraform plan`. **Если в плане есть destroy или replace — остановиться и прислать вывод.**
   Затем `terraform apply`.
2. Вписать id секрета (`terraform output`) в `lockboxSecretId` в `values-staging.yaml` (это id, не секрет).
3. Создать GitHub environment `staging` (Settings → Environments), с обязательным ревьюером — владельцем.
4. Добавить Argo CD Application (по образцу `zannote-dev`):

   ```yaml
   apiVersion: argoproj.io/v1alpha1
   kind: Application
   metadata: { name: zannote-staging, namespace: argocd }
   spec:
     project: default
     source:
       repoURL: https://github.com/240103175-rgb/zannote
       targetRevision: main
       path: infra/helm/zannote
       helm: { valueFiles: [values.yaml, values-staging.yaml] }
     destination: { server: https://kubernetes.default.svc, namespace: zannote-staging }
     syncPolicy: { syncOptions: [CreateNamespace=true] }   # без automated: выкладка только по команде
   ```

   и разрешить CI-роли патчить её (`infra/platform/ci-rbac.yaml`).
5. Workflow `deploy-staging` — копия `deploy-dev.yml` с заменами: `environment: staging`,
   `NS: zannote-staging`, образ `web-staging` с `NEXT_PUBLIC_API_URL=https://staging.zannote.kz/api`,
   `NEXT_PUBLIC_SITE_URL=https://staging.zannote.kz` и **без** `NEXT_PUBLIC_DEV_LOGIN`.
   Шаг e2e против staging запускать с одноразовыми аккаунтами (регистрация → проверка → удаление аккаунта),
   как prod-smoke.

## Порядок выкладки с staging

1. PR зелёный (unit, integration, e2e на локальном стенде) → merge в main.
2. `deploy-staging` на этот SHA → smoke + e2e на staging.
3. Только после зелёного staging — выкладка на prod (`deploy-prod`), канарейка с автооткатом как сейчас.

## Что сейчас вместо staging

Пока staging не включён, уровень «staging» в проверках **не проводится** — так и записано в
`docs/qa/PRODUCTION_READINESS.md`. Проверки идут на локальном полном стенде (тот же код, Postgres, Redis,
fake-LLM), затем на проде одноразовыми аккаунтами, которые удаляются в конце.
