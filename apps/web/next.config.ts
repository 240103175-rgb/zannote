import type { NextConfig } from "next";

// Optional same-origin proxy: when API_PROXY_TARGET is set at build time, the browser calls
// `/api/...` on the web origin and Next forwards it to the API. Used for GitHub Codespaces
// (one forwarded URL, no CORS / cross-site cookies). Prod keeps calling api.zannote.kz directly.
const proxyTarget = process.env.API_PROXY_TARGET;

const config: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return proxyTarget ? [{ source: "/api/:path*", destination: `${proxyTarget}/:path*` }] : [];
  },
};

export default config;
