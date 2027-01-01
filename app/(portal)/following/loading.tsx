"use client";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { PILL, RowPlaceholders } from "@/components/Placeholders";
import "@/styles/follows.css";

// The page reads the series and their names before it answers.
export default function FollowingLoading() {
  const phone = useIsMobile();
  return (
    <div className="follows custom-scrollbar" data-phone={phone || undefined}>
      <header>
        <h1>Series you follow</h1>
      </header>
      <RowPlaceholders label="Loading the series you follow…" tail={PILL} />
    </div>
  );
}
