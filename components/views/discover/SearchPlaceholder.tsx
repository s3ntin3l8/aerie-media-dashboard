"use client";
import React from "react";
import { Loading, Skeleton, SkeletonLine } from "@/components/Skeleton";

/** Results to come, for a search with nothing on screen yet. The note above says that it is searching. */
export function SearchPlaceholder() {
  return (
    <Loading hold>
      <ul className="disc-results disc-ghost">
        {Array.from({ length: 4 }, (_, i) => (
          <li key={i}>
            <div className="disc-cover">
              <Skeleton w="100%" h="100%" />
            </div>
            <div className="disc-result-body">
              <div className="disc-name">
                <SkeletonLine w="70%" />
              </div>
              <div className="disc-sub">
                <SkeletonLine w="40%" />
              </div>
              <div className="disc-state">
                <SkeletonLine w="55%" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </Loading>
  );
}
