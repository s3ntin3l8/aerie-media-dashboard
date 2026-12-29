"use client";
// What every part of a title page reads: the title, and how to read it again.
import { createContext, useContext } from "react";
import type { TitleData } from "@/components/title/useTitle";

export const TitleContext = createContext<TitleData | null>(null);

export function useTitlePage(): TitleData {
  const value = useContext(TitleContext);
  if (!value) throw new Error("useTitlePage must be used within a title page");
  return value;
}
