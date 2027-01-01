"use client";
// A cover (2:3 unless the list says otherwise) that fills its column, with a glyph when there is no picture (or it fails).
import React, { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/primitives";
import { useFadeIn } from "@/components/hooks/useFadeIn";
import type { MediaKind } from "@/lib/types";

export function Cover({ art, kind }: { art?: string; kind: MediaKind }) {
  const [failed, setFailed] = useState<string>();
  const ref = useRef<HTMLImageElement>(null);
  const onLoad = useFadeIn(ref, art);
  // A server-rendered image can fail before React listens for it: ask again so onError fires.
  useEffect(() => {
    const el = ref.current;
    if (el?.complete && !el.naturalWidth) el.setAttribute("src", el.getAttribute("src") ?? "");
  }, [art]);
  return (
    <div className="disc-cover">
      {art && art !== failed ? (
        // The title is written next to the cover, so the picture is decoration.
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={ref} src={art} alt="" loading="lazy" onLoad={onLoad} onError={() => setFailed(art)} />
      ) : (
        <Icon name={kind === "series" ? "live_tv" : kind === "track" ? "album" : "movie"} size={28} color="var(--on-surface-variant)" />
      )}
    </div>
  );
}
