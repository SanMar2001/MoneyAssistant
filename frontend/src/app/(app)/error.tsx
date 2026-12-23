"use client";

import { useEffect } from "react";

import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { useMessages } from "@/lib/i18n/client";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useMessages().error;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Page title={t.title}>
      <ErrorState
        description={t.description}
        title={t.alertTitle}
      />
      <div>
        <Button onClick={reset}>{t.retry}</Button>
      </div>
    </Page>
  );
}
