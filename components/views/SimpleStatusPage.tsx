"use client";
// ============================================================
// AERIE — /status/simple: the plain answers as a page
// ============================================================
import React from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { useSimpleStatus } from "@/components/hooks/useSimpleStatus";
import { SimpleStatusAnswers } from "@/components/status/SimpleStatusAnswers";
import type { SimpleStatus } from "@/lib/simpleStatus";

export function SimpleStatusPage({ initial }: { initial: SimpleStatus }) {
  // Always the friend's view for an admin; for anyone else `as` changes nothing.
  const status = useSimpleStatus("/api/status/simple?as=friend", true, initial) ?? initial;
  return (
    <div className="aerie-status-page custom-scrollbar">
      <div className="aerie-status-column">
        <Link href="/" className="aerie-status-back">
          <span aria-hidden="true"><Icon name="chevron_left" size={20} /></span>
          Back
        </Link>
        <SimpleStatusAnswers status={status} heading="h1" />
      </div>
    </div>
  );
}
