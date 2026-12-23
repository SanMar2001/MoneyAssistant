import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

import { LocaleProvider } from "@/lib/i18n/client";
import { getLocale, getMessages } from "@/lib/i18n/server";
import { THEME_COOKIE } from "@/lib/theme";

import "./globals.css";

// Self-hosted (OFL, see fonts/OFL.txt): no CDN and no download at build time.
const hanken = localFont({
  src: "./fonts/hanken-grotesk-latin.woff2",
  variable: "--font-hanken",
  weight: "100 900",
});

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "MoneyAssistant",
    description: (await getMessages()).meta.description,
  };
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Read on the server so the first paint already has the chosen theme and language.
  const theme = (await cookies()).get(THEME_COOKIE)?.value;
  const locale = await getLocale();

  return (
    <html
      className={hanken.variable}
      data-theme={theme === "light" || theme === "dark" ? theme : undefined}
      lang={locale}
    >
      <body className="min-h-screen font-sans antialiased">
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
