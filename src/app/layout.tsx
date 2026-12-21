import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "@fontsource-variable/literata/opsz.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Рождественский вечер",
  description: "26 декабря 2026, 16:30. Рассадка и Тайный друг",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#101713",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru" className="h-full antialiased">
      <body className="min-h-full bg-night text-ivory">
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        {children}
      </body>
    </html>
  );
}
