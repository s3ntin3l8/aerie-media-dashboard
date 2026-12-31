// Between everyone's waiting requests, one's own and the earlier ones, for people with `approvals` read.
import React from "react";
import Link from "next/link";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";

export type RequestsViewName = "waiting" | "yours" | "earlier";

const VIEWS: [RequestsViewName, string, string][] = [
  ["waiting", "Waiting", "/requests"],
  ["yours", "Yours", "/requests?view=yours"],
  ["earlier", "Earlier", "/requests?view=earlier"],
];

export function RequestsSwitch({ view }: { view: RequestsViewName }) {
  const { levels } = usePortal();
  const views = VIEWS.filter(([name]) => name !== "yours" || atLeast(levels, "requests", "read"));
  return (
    <nav className="myreq-switch" aria-label="Which requests">
      {views.map(([name, text, href]) => (
        <Link key={name} href={href} aria-current={name === view ? "page" : undefined}>
          {text}
        </Link>
      ))}
    </nav>
  );
}
