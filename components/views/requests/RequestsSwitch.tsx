// Between everyone's waiting requests and one's own, for people with `approvals` and `requests` read.
import React from "react";
import Link from "next/link";

export function RequestsSwitch({ yours }: { yours: boolean }) {
  return (
    <nav className="myreq-switch" aria-label="Which requests">
      <Link href="/requests" aria-current={yours ? undefined : "page"}>
        Waiting
      </Link>
      <Link href="/requests?view=yours" aria-current={yours ? "page" : undefined}>
        Yours
      </Link>
    </nav>
  );
}
