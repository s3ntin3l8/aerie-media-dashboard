"use client";
// "Because you watched …": from the person's own history. No row, and no shapes for one, without it.
import React from "react";
import { useFeed } from "@/components/hooks/useFeed";
import { TitleRow, type TitleAnswers } from "@/components/views/discover/TitleRow";
import type { DiscoverItem } from "@/lib/types";

/** For someone with `library` and `requests` read. */
export function Because(answers: Omit<TitleAnswers, "line">) {
  const { items } = useFeed<{ title: string; items: DiscoverItem[] }>("/api/discover/because", true);
  const row = items[0];
  return row ? <TitleRow id="because" title={`Because you watched ${row.title}`} items={row.items} {...answers} /> : null;
}
