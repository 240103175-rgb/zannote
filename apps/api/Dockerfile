# syntax=docker/dockerfile:1.7
# ---- build: resolve deps with uv into a venv ----
FROM ghcr.io/astral-sh/uv:0.5.11-python3.12-bookworm-slim AS build
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv uv sync --frozen --no-dev --no-install-project
COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./
# Managed Valkey/PostgreSQL in Yandex Cloud present certs signed by Yandex's internal root CA,
# which is not in Debian's bundle (prod crash: CERTIFICATE_VERIFY_FAILED on rediss://). Fetch it
# for both regions' endpoints; at least one must succeed. Verification stays on.
RUN python - <<'PY'
import urllib.request
urls = ["https://storage.yandexcloud.kz/cloud-certs/CA.pem", "https://storage.yandexcloud.net/cloud-certs/CA.pem"]
pems = []
for u in urls:
    try:
        body = urllib.request.urlopen(u, timeout=20).read().decode()
        if "BEGIN CERTIFICATE" in body:
            pems.append(body.strip()); print("yandex ca:", u, "ok")
    except Exception as e:  # noqa: BLE001
        print("yandex ca:", u, "skipped:", type(e).__name__)
assert pems, "could not download the Yandex Cloud CA"
open("/app/yandex-cloud-ca.crt", "w").write("\n".join(pems) + "\n")
PY

# ---- runtime: slim, non-root, no build tools ----
FROM python:3.12-slim-bookworm AS runtime
RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app --no-create-home app
WORKDIR /app
COPY --from=build --chown=app:app /app /app
# DejaVu: the native PDF exports need a TTF with Cyrillic and Kazakh letters (#356)
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
RUN cp /app/yandex-cloud-ca.crt /usr/local/share/ca-certificates/yandex-cloud-ca.crt && update-ca-certificates
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
USER 10001
EXPOSE 8000
HEALTHCHECK NONE
# api:    uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips='*'
# worker: arq app.workers.worker.WorkerSettings
# migrate: alembic upgrade head
# --timeout-keep-alive 75 must stay ABOVE ingress-nginx upstream-keepalive-timeout (60 s): with
# uvicorn's default 5 s the proxy reuses connections uvicorn already closed -> sporadic 502s under
# load (found by the local 1K tier, docs/load-testing/REPORT.md "Bottleneck & tuning log").
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips=*", "--workers", "2", "--timeout-keep-alive", "75"]
