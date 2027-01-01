"use client";
// A title page's "Back": to where the title was opened, else to the library as it was left.
import React from "react";
import Link from "next/link";
import { libraryHref } from "@/components/library/memory";
import { useTitleOrigin } from "@/components/portal/useOpenApp";
import { Icon } from "@/components/primitives";

export function TitleBack({ path }: { path: string }) {
  const origin = useTitleOrigin(path);
  return (
    <Link href={origin?.href ?? libraryHref()} className="title-back" scroll={false}>
      <Icon name="chevron_left" size={20} /> Back
    </Link>
  );
}
