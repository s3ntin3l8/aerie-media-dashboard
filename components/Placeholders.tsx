"use client";
// ============================================================
// AERIE — placeholder rows, in the shape of the lists to come
// (styles/placeholders.css). Built from Skeleton.tsx, so they
// wait 150 ms too.
// ============================================================
import React from "react";
import { Loading, Skeleton } from "@/components/Skeleton";
import "@/styles/placeholders.css";

interface Box {
  w: number;
  h: number;
  radius?: number;
}

export const COVER: Box = { w: 84, h: 126, radius: 10 };
export const SMALL_COVER: Box = { w: 56, h: 84, radius: 8 };
export const FACE: Box = { w: 40, h: 40, radius: 999 };
export const PILL: Box = { w: 112, h: 36, radius: 999 };

const WIDTHS = ["46%", "30%", "38%"];

export function RowPlaceholders({ label, rows = 4, art, lines = 2, tail }: {
  /** Left out where something beside it already says what is loading. */
  label?: string;
  rows?: number;
  art?: Box;
  lines?: 1 | 2 | 3;
  /** What stands at the end of a row: a button, a size. */
  tail?: Box;
}) {
  return (
    <Loading label={label}>
      <div className="ph-rows">
        {Array.from({ length: rows }, (_, row) => (
          <div key={row} className="ph-row">
            {art && <span className="ph-box"><Skeleton {...art} /></span>}
            <span className="ph-text">
              {WIDTHS.slice(0, lines).map((w, i) => (
                <Skeleton key={w} w={w} h={i === 0 ? 16 : 12} radius={6} />
              ))}
            </span>
            {tail && <span className="ph-box ph-tail"><Skeleton {...tail} /></span>}
          </div>
        ))}
      </div>
    </Loading>
  );
}
