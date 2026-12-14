"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "./button";

export function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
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
      setError("Could not sign out. Try again.");
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        disabled={pending}
        onClick={handleLogout}
        type="button"
        variant="secondary"
      >
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
