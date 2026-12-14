"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

function errorMessage(status: number): string {
  if (status === 401) {
    return "Invalid email or password.";
  }
  if (status === 403) {
    return "This request was blocked for security reasons. Reload the page and try again.";
  }
  if (status === 400) {
    return "Enter a valid email and password.";
  }
  if (status === 504) {
    return "The server took too long to respond. Try again.";
  }
  if (status === 502) {
    return "The server is unavailable. Try again shortly.";
  }
  return "Could not sign in. Try again.";
}

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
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
      setError(errorMessage(response.status));
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      <TextField
        autoComplete="username"
        id="email"
        label="Email"
        name="email"
        onChange={(event) => setEmail(event.target.value)}
        type="email"
        value={email}
      />

      <TextField
        autoComplete="current-password"
        id="password"
        label="Password"
        name="password"
        onChange={(event) => setPassword(event.target.value)}
        type="password"
        value={password}
      />

      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      <Button disabled={pending} type="submit">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
