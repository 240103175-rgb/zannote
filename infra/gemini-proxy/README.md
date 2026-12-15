# Gemini relay (Cloudflare Worker)

Google refuses the Gemini API to Yandex Cloud egress addresses:
`400 FAILED_PRECONDITION — User location is not supported for the API use`
(found by prod-smoke after the key rotation, issue #215). The same key works from a laptop in
Kazakhstan, so the block is by caller address, not by key.

`worker.js` is a ~30-line relay: it forwards only `generateContent`, `embedContent` and
`batchEmbedContents`, passes the caller's `x-goog-api-key` through (it stores no key) and
forwards no client headers or IPs.

## Deploy (dashboard, 5 minutes)
1. dash.cloudflare.com → Workers & Pages → Create → "Hello World" Worker → name `zannote-gemini`.
2. Edit code → replace everything with `worker.js` → Deploy.
3. Settings → Runtime → Placement → **Smart** (runs next to Google, not next to the caller).
4. The URL is `https://zannote-gemini.<account>.workers.dev`; set it in
   `infra/helm/zannote/values-prod.yaml` as `ZN_GEMINI_BASE_URL: https://…workers.dev/v1beta`.

## Check
```bash
curl -s -H "x-goog-api-key: $ZK" -H 'Content-Type: application/json' \
  https://zannote-gemini.<account>.workers.dev/v1beta/models/gemini-embedding-001:embedContent \
  -d '{"content":{"parts":[{"text":"тест"}]}}' | head -c 80
```
