"use client";
// ============================================================
// AERIE — a title's page while it is read
// The page's own boxes with shapes in them (styles/title.css).
// "Back" works at once, and what the list that opened it knew,
// the name and the poster, stands there already.
// ============================================================
import React, { useRef, useState } from "react";
import { useFadeIn } from "@/components/hooks/useFadeIn";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { Loading, Skeleton, SkeletonLine } from "@/components/Skeleton";
import { knownTitle } from "@/components/title/known";
import { TitleBack } from "@/components/title/TitleBack";
import type { TitleKind } from "@/lib/media/titleTypes";

function Poster({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null);
  const onLoad = useFadeIn(ref, src);
  const [failed, setFailed] = useState(false);
  // The name is written beside it.
  // eslint-disable-next-line @next/next/no-img-element
  return failed ? null : <img ref={ref} src={src} alt="" onLoad={onLoad} onError={() => setFailed(true)} />;
}

function Rows({ count }: { count: number }) {
  return (
    <div className="title-ghost-rows">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <Skeleton w="36%" h={14} />
          <Skeleton w="18%" h={14} />
        </div>
      ))}
    </div>
  );
}

export function TitlePlaceholder({ kind, path }: { kind: TitleKind; path: string }) {
  const phone = useIsMobile();
  const known = knownTitle(path);
  return (
    <div className="title-page custom-scrollbar" data-phone={phone || undefined} aria-busy="true">
      <div className="title-hero">
        {/* On a phone the picture is above the text, so its room is kept. */}
        {(phone || known?.poster) && (
          <div className="title-ghost-picture">
            {known?.poster ? (
              <Poster src={known.poster} />
            ) : (
              <Loading hold>
                <Skeleton w="100%" h="100%" radius={0} />
              </Loading>
            )}
          </div>
        )}
        <div className="title-hero-body">
          <TitleBack path={path} />
          {known?.name && <h1>{known.name}</h1>}
          <Loading hold label="Loading the title">
            <div className="title-ghost">
              {!known?.name && <Skeleton w="min(100%, 390px)" h="clamp(36px, 5.25vw, 71px)" />}
              <div className="title-facts">
                <SkeletonLine w={165} />
              </div>
              <div className="title-state">
                <Skeleton w={128} h={18} />
              </div>
              <div className="title-overview">
                <SkeletonLine w="100%" />
                <SkeletonLine w="90%" />
              </div>
              <div className="title-actions">
                <Skeleton w={111} h="var(--control-h)" radius={9999} />
                <Skeleton w={138} h="var(--control-h)" radius={9999} />
                <Skeleton w={72} h="var(--control-h)" radius={9999} />
              </div>
            </div>
          </Loading>
        </div>
      </div>
      <div className="title-body">
        <section className="title-section">
          <h2>{kind === "series" ? "Seasons" : "File"}</h2>
          <Loading hold>
            <Rows count={kind === "series" ? 3 : 4} />
          </Loading>
        </section>
        <section className="title-section">
          <h2>Details</h2>
          <Loading hold>
            <Rows count={2} />
          </Loading>
        </section>
      </div>
    </div>
  );
}
