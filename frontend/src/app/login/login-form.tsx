"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import type { Messages } from "@/lib/i18n";
import { useMessages } from "@/lib/i18n/client";

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

type ErrorKey =
  | keyof Messages["login"]["errors"]
  | "network"
  | "forbidden_origin"
  | "upstream_timeout"
  | "upstream_unavailable";

function errorKey(status: number): ErrorKey {
  if (status === 401) {
    return "credentials";
  }
  if (status === 403) {
    return "forbidden_origin";
  }
  if (status === 400) {
    return "invalidRequest";
  }
  if (status === 504) {
    return "upstream_timeout";
  }
  if (status === 502) {
    return "upstream_unavailable";
  }
  return "fallback";
}

export function LoginForm() {
  const router = useRouter();
  const t = useMessages();
  const errors = { ...t.common.errors, ...t.login.errors };
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<ErrorKey | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("emailInvalid");
      return;
    }
    if (!password) {
      setError("passwordRequired");
      return;
    }

    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      if (response.ok) {
        router.replace("/");
        return;
      }
      setError(errorKey(response.status));
    } catch {
      setError("network");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <TextField
        autoComplete="username"
        id="email"
        label={t.login.email}
        name="email"
        onChange={(event) => setEmail(event.target.value)}
        type="email"
        value={email}
      />

      <TextField
        autoComplete="current-password"
        id="password"
        label={t.login.password}
        name="password"
        onChange={(event) => setPassword(event.target.value)}
        type="password"
        value={password}
      />

      {error ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {errors[error]}
        </p>
      ) : null}

      <Button disabled={pending} type="submit">
        {pending ? t.login.submitting : t.login.submit}
      </Button>
    </form>
  );
}
