import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["pdfkit", "exceljs"],
  // шрифты с кириллицей для PDF-экспорта
  outputFileTracingIncludes: {
    "/api/admin/export": ["./assets/fonts/**"],
  },
  async headers() {
    const base = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
    ];
    return [
      // Mini App открывается и во фрейме Telegram Web — разрешаем только домены Telegram
      { source: "/", headers: [...base, { key: "Content-Security-Policy", value: "frame-ancestors https://web.telegram.org https://*.telegram.org" }] },
      { source: "/admin", headers: [...base, { key: "Content-Security-Policy", value: "frame-ancestors 'none'" }] },
      { source: "/api/:path*", headers: base },
      // модели зала тяжёлые и меняются редко
      { source: "/models/:path*", headers: [...base, { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" }] },
    ];
  },
};

export default nextConfig;
