import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import type { NextConfig } from "next";

/**
 * Отпечаток каждого файла из public/models: меняется файл — меняется его адрес, и телефон не покажет старый зал с новым кодом.
 * Остальные файлы остаются в кэше телефона: после обновления докачивается только изменённое.
 */
const models = Object.fromEntries(readdirSync("public/models").map((name) => [name, createHash("sha256").update(readFileSync(`public/models/${name}`)).digest("hex").slice(0, 10)]));

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_MODELS: JSON.stringify(models) },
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
