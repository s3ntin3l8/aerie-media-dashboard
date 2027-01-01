"use client";
// ============================================================
// AERIE — an app on its way: its logo, breathing. The route's
// loading file and the frame's own wait show the same thing in
// the same place, so the two read as one.
// ============================================================
import React from "react";
import { ServiceLogo } from "@/components/ServiceLogo";
import type { Service } from "@/lib/types";
import "@/styles/placeholders.css";

export function AppLoading({ service }: { service?: Service }) {
  return (
    <div className="app-loading" data-embed-loading="">
      {/* No live status: apps loading in advance, out of sight, would speak up too. */}
      <span className="sr-only">{service ? `Loading ${service.name}…` : "Loading…"}</span>
      {service && (
        <span className="app-loading-logo" aria-hidden="true">
          <ServiceLogo service={service} size={72} radius={20} />
        </span>
      )}
    </div>
  );
}
