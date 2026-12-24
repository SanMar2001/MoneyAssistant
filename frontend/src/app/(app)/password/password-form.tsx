"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/button";
import { TextField } from "@/components/text-field";
import { callApi } from "@/lib/api/browser";
import { errorText } from "@/lib/i18n";
import { useMessages } from "@/lib/i18n/client";
import { isValidNewPassword } from "@/lib/password";

// Codes that belong to one field; any other error is shown for the whole form.
const FIELD_CODES = {
  current: ["currentRequired", "wrong_current_password"],
  next: ["invalid_password"],
  confirmation: ["mismatch"],
};

function localError(current: string, next: string, confirmation: string) {
  if (!current) {
    return "currentRequired";
  }
  if (!isValidNewPassword(next)) {
    return "invalid_password";
  }
  return next === confirmation ? null : "mismatch";
}

export function PasswordForm() {
  const router = useRouter();
  const { common, password: t } = useMessages();
  const errors = { ...common.errors, ...t.errors };
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);

  function fieldError(field: keyof typeof FIELD_CODES) {
    return error !== null && FIELD_CODES[field].includes(error)
      ? errorText(errors, error)
      : undefined;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    const current = String(data.get("current"));
    const next = String(data.get("next"));

    setSaved(false);
    const invalid = localError(current, next, String(data.get("confirmation")));
    setError(invalid);
    if (invalid) {
      return;
    }

    setPending(true);
    const result = await callApi("/api/password", "POST", {
      current_password: current,
      new_password: next,
    });
    setPending(false);
    if (result.ok) {
      form.reset();
      setSaved(true);
      return;
    }
    if (result.status === 401) {
      router.replace("/api/session/expired");
      return;
    }
    setError(result.code || "fallback");
  }

  const formError =
    error !== null && !Object.values(FIELD_CODES).flat().includes(error);

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={handleSubmit}>
      <TextField
        autoComplete="current-password"
        error={fieldError("current")}
        id="current-password"
        label={t.current}
        name="current"
        type="password"
      />
      <TextField
        autoComplete="new-password"
        error={fieldError("next")}
        hint={t.hint}
        id="new-password"
        label={t.next}
        name="next"
        type="password"
      />
      <TextField
        autoComplete="new-password"
        error={fieldError("confirmation")}
        id="confirm-password"
        label={t.confirmation}
        name="confirmation"
        type="password"
      />
      {formError ? (
        <p className="text-sm font-medium text-danger" role="alert">
          {errorText(errors, error)}
        </p>
      ) : null}
      {saved ? (
        <p className="text-sm font-medium" role="status">
          {t.saved}
        </p>
      ) : null}
      <div>
        <Button disabled={pending} type="submit">
          {pending ? common.saving : t.submit}
        </Button>
      </div>
    </form>
  );
}
