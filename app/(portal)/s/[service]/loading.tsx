"use client";
import { useParams } from "next/navigation";
import { AppLoading } from "@/components/AppLoading";
import { useVisibleServices } from "@/components/hooks/useVisibleServices";

export default function ServiceLoading() {
  const id = useParams<{ service: string }>()?.service;
  const service = useVisibleServices("bare").find((s) => s.id === id);
  return (
    <section style={{ flex: 1, position: "relative", overflow: "hidden", background: "var(--surface)" }}>
      <AppLoading service={service} />
    </section>
  );
}
