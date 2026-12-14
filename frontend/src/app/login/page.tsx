import type { Metadata } from "next";

import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Sign in · MoneyAssistant",
};

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 px-6 py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">MoneyAssistant</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Sign in to see your account.
        </p>
      </div>
      <LoginForm />
    </main>
  );
}
