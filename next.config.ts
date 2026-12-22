import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

/** Отпечаток содержимого public/models: меняется файл — меняется адрес, и телефон не покажет старый зал с новым кодом. */
const models = createHash("sha256");
for (const name of readdirSync("public/models").sort()) models.update(name).update(readFileSync(`public/models/${name}`));

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_MODELS: models.digest("hex").slice(0, 10) },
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
      // адрес модели содержит отпечаток содержимого, поэтому хранить её можно сколько угодно
      { source: "/models/:path*", headers: [...base, { key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
