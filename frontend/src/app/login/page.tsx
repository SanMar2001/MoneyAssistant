import type { Metadata } from "next";

import { LanguageSelector } from "@/components/language-selector";
import { BalanceDiagram, Mark } from "@/components/line-art";
import { ThemeSelector } from "@/components/theme-selector";
import { getMessages } from "@/lib/i18n/server";

import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getMessages()).meta.signInTitle };
}

export default async function LoginPage() {
  const t = await getMessages();

  return (
    <main className="mx-auto grid min-h-dvh w-full max-w-6xl content-start gap-8 px-4 py-4 sm:px-6 lg:grid-cols-2 lg:content-stretch lg:gap-16 lg:py-6">
      <div className="panel flex flex-col justify-between gap-6">
        <Mark className="size-9" />
        <div className="hidden justify-center sm:flex">
          <BalanceDiagram expense="40.00" income="100.00" />
        </div>
        <div className="text-3xl font-medium tracking-[-0.035em] sm:text-4xl">
          <h1>MoneyAssistant</h1>
          <p className="text-muted">{t.login.tagline}</p>
        </div>
      </div>
      <div className="flex w-full max-w-sm flex-col justify-center gap-10 justify-self-center">
        <LoginForm />
        <div className="flex flex-wrap gap-4">
          <ThemeSelector />
          <LanguageSelector />
        </div>
      </div>
    </main>
  );
}
