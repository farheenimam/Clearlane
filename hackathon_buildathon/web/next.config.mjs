/** API is proxied so auth cookies stay first-party. */
const api = process.env.API_ORIGIN || "http://127.0.0.1:8000";
export default {
  compress: false,  // gzip buffers the live event stream (SSE) behind the /v1 proxy, so agent progress never reached the browser
  async rewrites() { return [{ source: "/v1/:path*", destination: `${api}/v1/:path*` }]; },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" }, { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Frame-Options", value: "DENY" }] }];
  },
};
