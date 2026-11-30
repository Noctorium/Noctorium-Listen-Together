/** @type {import('next').NextConfig} */
export default {
  // Loaded only for a local run with no Neon database (see src/lib/db.ts), so it is left out of the bundle.
  serverExternalPackages: ["@electric-sql/pglite"],
  async headers() {
    return [
      {
        // The web player and the apps' own pages are on other addresses. They say who they are with a token, never
        // with a cookie, which a browser does not send to "*".
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: "*" },
          { key: "Access-Control-Allow-Methods", value: "GET,POST,DELETE,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, Authorization" },
          { key: "Access-Control-Max-Age", value: "86400" },
        ],
      },
      {
        source: "/:path*",
        headers: [
          // Nobody frames a room to have its listeners press things they cannot see.
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // YouTube's player needs this page's origin to play, and nothing needs the room's code.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ]
  },
}
