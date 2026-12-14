import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { ErrorState } from "@/components/states";
import { ApiError, getCurrentUser } from "@/lib/api/client";
import type { UserProfile } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";

function LoadError({ error }: { error: ApiError }) {
  if (error.kind === "forbidden") {
    return (
      <Page
        description="You do not have permission to view this page (403)."
        title="Access denied"
      />
    );
  }

  const message =
    error.kind === "timeout"
      ? "The server took too long to respond. Try again."
      : error.kind === "network"
        ? "Could not reach the backend. Check that it is running and try again."
        : "Could not load your profile. Try again later.";

  return (
    <Page title="MoneyAssistant">
      <ErrorState description={message} title="Could not load your profile" />
    </Page>
  );
}

export default async function Home() {
  const token = await getSessionToken();
  if (!token) {
    redirect("/login");
  }

  let user: UserProfile;
  try {
    user = await getCurrentUser(token);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.kind === "unauthorized") {
        redirect("/api/session/expired");
      }
      return <LoadError error={error} />;
    }
    throw error;
  }

  return (
    <Page
      description={`Signed in as ${user.full_name ?? user.email}.`}
      title="MoneyAssistant"
    >
      <dl className="grid grid-cols-1 gap-2 rounded border border-zinc-200 p-4 text-sm dark:border-zinc-800">
        <div className="flex justify-between gap-4">
          <dt className="text-zinc-500">Email</dt>
          <dd>{user.email}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-zinc-500">Name</dt>
          <dd>{user.full_name ?? "—"}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-zinc-500">Role</dt>
          <dd className="capitalize">{user.role}</dd>
        </div>
      </dl>
    </Page>
  );
}
