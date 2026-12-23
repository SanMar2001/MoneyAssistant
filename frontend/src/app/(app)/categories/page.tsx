import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listCategories } from "@/lib/api/client";
import type { Category } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";
import type { Messages } from "@/lib/i18n";
import { getMessages } from "@/lib/i18n/server";

import { CategoriesManager } from "./categories-manager";

function loadErrorMessage(error: ApiError, t: Messages): string {
  if (error.kind === "timeout") {
    return t.common.loadTimeout;
  }
  if (error.kind === "network") {
    return t.common.loadNetwork;
  }
  return t.categories.loadFailed;
}

export default async function CategoriesPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }
  const t = await getMessages();

  let categories: Category[];
  try {
    categories = await listCategories(token);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        redirect("/api/session/expired");
      }
      if (error.kind === "forbidden") {
        return (
          <Page title={t.categories.title}>
            <ErrorState
              description={t.categories.forbidden}
              title={t.common.accessDenied}
            />
          </Page>
        );
      }
      return (
        <Page title={t.categories.title}>
          <ErrorState
            description={loadErrorMessage(error, t)}
            title={t.categories.loadFailedTitle}
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description={t.categories.description}
      title={t.categories.title}
    >
      <CategoriesManager categories={categories} />
    </Page>
  );
}
