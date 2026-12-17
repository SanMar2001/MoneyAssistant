"use client";

import { useEffect } from "react";

import { Button } from "@/components/button";
import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Page title="Something went wrong">
      <ErrorState
        description="An unexpected error occurred. Try again or reload the page."
        title="Could not load this page"
      />
      <div>
        <Button onClick={reset}>Try again</Button>
      </div>
    </Page>
  );
}
