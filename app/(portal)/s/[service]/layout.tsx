import React from "react";
import { guardService } from "@/lib/auth/pageGuard";

// The page checks this too. Here it runs before the loading screen (loading.tsx) is sent: once
// that is on its way, the response is a 200 and can't become a 404 any more.
export default async function ServiceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ service: string }> }) {
  await guardService((await params).service);
  return children;
}
