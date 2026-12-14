import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, listCategories } from "@/lib/api/client";
import type { Category } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";

import { CategoriesManager } from "./categories-manager";

function loadErrorMessage(error: ApiError): string {
  if (error.kind === "timeout") {
    return "The server took too long to respond. Try again.";
  }
  if (error.kind === "network") {
    return "Could not reach the backend. Check that it is running and try again.";
  }
  return "Could not load your categories. Try again later.";
}

export default async function CategoriesPage() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }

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
          <Page title="Categories">
            <ErrorState
              description="You do not have permission to view categories (403)."
              title="Access denied"
            />
          </Page>
        );
      }
      return (
        <Page title="Categories">
          <ErrorState
            description={loadErrorMessage(error)}
            title="Could not load your categories"
          />
        </Page>
      );
    }
    throw error;
  }

  return (
    <Page
      description="Categories group your movements. Only you can see and change them."
      title="Categories"
    >
      <CategoriesManager categories={categories} />
    </Page>
  );
}
