import type { NextConfig } from "next";

const config: NextConfig = { devIndicators: false, turbopack: { root: __dirname },
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  headers: async () => [{ source: "/:path*", headers: [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "same-origin" },
  ] }],
};
export default config;
