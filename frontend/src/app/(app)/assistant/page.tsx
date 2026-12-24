import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ApiError, listAccounts, listCategories } from "@/lib/api/client";
import type { Account, Category } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import { getMessages } from "@/lib/i18n/server";

import { AssistantChat } from "./assistant-chat";

export default async function AssistantPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();

  // Names for the proposal card. A failure must not replace the chat: this page
  // is refreshed mid-conversation, and an error screen would discard it. The
  // card refuses to confirm what it cannot name.
  let accounts: Account[] = [];
  let categories: Category[] = [];
  try {
    [accounts, categories] = await Promise.all([
      listAccounts(token),
      listCategories(token),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) {
      throw error;
    }
    if (error.kind === "unauthorized") {
      redirect("/api/session/expired");
    }
  }

  return (
    <Page description={t.chat.description} fill title={t.chat.title}>
      <AssistantChat accounts={accounts} categories={categories} />
    </Page>
  );
}
