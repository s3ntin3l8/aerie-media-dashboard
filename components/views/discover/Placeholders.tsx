"use client";
// ============================================================
// AERIE — Discover's sections while they are read
// The heading, and shapes in the very boxes the titles will
// take, so that nothing below moves when they arrive.
// ============================================================
import React from "react";
import { Loading, Skeleton, SkeletonLine, useLate } from "@/components/Skeleton";
import { Section } from "@/components/views/discover/Section";
import { ALL_REQUESTS, REQUESTS_SHOWN } from "@/components/views/discover/YourRequests";

/** One row on a desktop; a narrower one hides what doesn't fit (styles/discover.css). */
export const POSTERS_SHOWN = 6;

const Poster = () => (
  <div className="disc-cover">
    <Skeleton w="100%" h="100%" />
  </div>
);

/** `answer`: the posters will have a line with their state or a button below. */
export function PosterRowPlaceholder({ id, title, answer }: { id: string; title: string; answer?: boolean }) {
  // The heading waits with its shapes, keeping its room.
  const late = useLate();
  return (
    <Section id={id} title={title} className={late ? undefined : "disc-waiting"}>
      <Loading hold label={`Loading “${title}”`}>
        <ul className="disc-row disc-ghost">
          {Array.from({ length: POSTERS_SHOWN }, (_, i) => (
            <li key={i}>
              <Poster />
              <div className="disc-name">
                <SkeletonLine w="72%" />
              </div>
              <div className="disc-sub">
                <SkeletonLine w="46%" />
              </div>
              {answer && (
                <div className="disc-state">
                  <SkeletonLine w={96} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Loading>
    </Section>
  );
}

export function RequestsPlaceholder() {
  const late = useLate();
  return (
    <Section id="requests" title="Your requests" className={late ? undefined : "disc-waiting"} action={ALL_REQUESTS}>
      <Loading hold label="Loading “Your requests”">
        <ul className="disc-requests">
          {Array.from({ length: REQUESTS_SHOWN }, (_, i) => (
            <li key={i}>
              <Poster />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="disc-name">
                  <SkeletonLine w="70%" />
                </div>
                <div className="disc-sub">
                  <SkeletonLine w="45%" />
                </div>
                <div className="disc-sub">
                  <SkeletonLine w="55%" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Loading>
    </Section>
  );
}
