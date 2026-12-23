import "server-only";

import { cookies } from "next/headers";

import { LOCALE_COOKIE, messages, toLocale, type Locale, type Messages } from ".";

export async function getLocale(): Promise<Locale> {
  return toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
}

export async function getMessages(): Promise<Messages> {
  return messages[await getLocale()];
}
