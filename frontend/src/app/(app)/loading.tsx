"use client";

import { LoadingState } from "@/components/states";
import { useMessages } from "@/lib/i18n/client";

export default function Loading() {
  const t = useMessages();

  return (
    <main
      className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:py-12"
      id="main-content"
    >
      <LoadingState title={t.common.loading} />
    </main>
  );
}
