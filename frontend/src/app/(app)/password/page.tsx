import { redirect } from "next/navigation";

import { Page } from "@/components/page";
import { getSessionToken } from "@/lib/auth/session";
import { getMessages } from "@/lib/i18n/server";

import { PasswordForm } from "./password-form";

export default async function PasswordPage() {
  if (!(await getSessionToken())) {
    redirect("/login");
  }
  const t = await getMessages();

  return (
    <Page description={t.password.description} title={t.password.title}>
      <PasswordForm />
    </Page>
  );
}
