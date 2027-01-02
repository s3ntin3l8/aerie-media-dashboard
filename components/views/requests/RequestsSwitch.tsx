// Between what waits for an OK, everyone's decided requests and one's own, for people with `approvals` read.
import React from "react";
import Link from "next/link";
import { usePortal } from "@/components/portal/PortalProvider";
import { atLeast } from "@/lib/auth/sections";

export type RequestsViewName = "decide" | "everyone" | "yours";

const VIEWS: [RequestsViewName, string, string][] = [
  ["decide", "To decide", "/requests"],
  ["everyone", "Everyone", "/requests?view=everyone"],
  ["yours", "Yours", "/requests?view=yours"],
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
