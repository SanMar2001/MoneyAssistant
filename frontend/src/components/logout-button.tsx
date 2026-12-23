"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Messages } from "@/lib/i18n";
import { useMessages } from "@/lib/i18n/client";

import { Button } from "./button";

type ErrorKey = keyof Pick<
  Messages["shell"],
  "signOutFailed" | "signOutNetwork"
>;

export function LogoutButton() {
  const router = useRouter();
  const t = useMessages().shell;
  const [error, setError] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);

  async function handleLogout() {
    if (pending) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/session", { method: "DELETE" });
      if (response.ok) {
        router.replace("/login");
        return;
      }
      setError("signOutFailed");
    } catch {
      setError("signOutNetwork");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2 lg:items-start">
      <Button
        disabled={pending}
        onClick={handleLogout}
        className="-mr-3 lg:mr-0"
        type="button"
        variant="ghost"
      >
        {pending ? t.signingOut : t.signOut}
      </Button>
      {error ? (
        <p className="text-sm text-danger" role="alert">
          {t[error]}
        </p>
      ) : null}
    </div>
  );
}
