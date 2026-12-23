import Link from "next/link";

import { Page } from "@/components/page";
import { EmptyState } from "@/components/states";
import { getMessages } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = (await getMessages()).notFound;

  return (
    <Page title={t.title}>
      <EmptyState
        description={
          <>
            {t.description}{" "}
            <Link className="link" href="/">
              {t.link}
            </Link>
            .
          </>
        }
        title={t.title}
      />
    </Page>
  );
}
