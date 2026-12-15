// Minimal Gemini relay for ZanNote (Cloudflare Worker).
// Why: Google answers "User location is not supported" to Yandex Cloud kz1 egress, so the api
// calls Gemini through this Worker (ZN_GEMINI_BASE_URL=https://<worker>/v1beta).
// It stores no key and logs nothing: the caller's x-goog-api-key is passed through unchanged.
// Only the three model methods ZanNote uses are allowed; everything else is 404.
const UPSTREAM = "https://generativelanguage.googleapis.com";
const ALLOWED = /^\/v1beta\/models\/[A-Za-z0-9.\-]+:(generateContent|embedContent|batchEmbedContents)$/;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "POST" || !ALLOWED.test(url.pathname)) {
      return new Response("not found", { status: 404 });
    }
    const key = request.headers.get("x-goog-api-key");
    if (!key) return new Response("missing key", { status: 401 });
    // Fresh headers: do not forward client IPs or anything else.
    const upstream = await fetch(UPSTREAM + url.pathname, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: request.body,
    });
    return new Response(upstream.body, {
      status: upstream.status,
      headers: { "content-type": upstream.headers.get("content-type") || "application/json" },
    });
  },
};
