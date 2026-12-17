import Link from "next/link";

import { Page } from "@/components/page";
import { EmptyState } from "@/components/states";

export default function NotFound() {
  return (
    <Page title="Page not found">
      <EmptyState
        description={
          <>
            That page does not exist.{" "}
            <Link className="underline underline-offset-2" href="/">
              Go to the dashboard
            </Link>
            .
          </>
        }
        title="Page not found"
      />
    </Page>
  );
}
