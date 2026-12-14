import { redirect } from "next/navigation";

import { ApiError, getCurrentUser } from "@/lib/api/client";
import type { UserProfile } from "@/lib/api/types";
import { getSessionToken } from "@/lib/auth/session";

import { LogoutButton } from "./logout-button";

function LoadError({ error }: { error: ApiError }) {
  if (error.kind === "forbidden") {
    return (
      <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Access denied</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          You do not have permission to view this page (403).
        </p>
      </main>
    );
  }

  const message =
    error.kind === "timeout"
      ? "The server took too long to respond. Try again."
      : error.kind === "network"
        ? "Could not reach the backend. Check that it is running and try again."
        : "Could not load your profile. Try again later.";

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-4 px-6 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">MoneyAssistant</h1>
      <p className="text-zinc-600 dark:text-zinc-400" role="alert">
        {message}
      </p>
    </main>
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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center gap-6 px-6 py-12">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">MoneyAssistant</h1>
        <p className="text-zinc-600 dark:text-zinc-400">
          Signed in as {user.full_name ?? user.email}.
        </p>
      </div>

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

      <LogoutButton />
    </main>
  );
}
