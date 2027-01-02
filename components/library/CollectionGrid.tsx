"use client";
// The film series as tiles: three posters, the name, and how many are here.
import React, { useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/primitives";
import { Loading, Skeleton } from "@/components/Skeleton";
import type { useCollections } from "@/components/library/useCollections";
import type { CollectionSummary } from "@/lib/media/collectionTypes";

export const hereText = ({ here, total }: { here: number; total: number }) => (here === total ? `All ${total} here` : `${here} of ${total} here`);

function Poster({ art, here }: { art?: string; here: boolean }) {
  const [failed, setFailed] = useState<string>();
  return (
    <span className="aerie-coll-poster" data-missing={!here || undefined}>
      {art && art !== failed ? (
        // The collection is named under the posters, so they are decoration.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={art} alt="" loading="lazy" onError={() => setFailed(art)} />
      ) : (
        <Icon name="movie" size={28} color="var(--on-surface-variant)" />
      )}
    </span>
  );
}

function Tile({ collection }: { collection: CollectionSummary }) {
  const all = collection.here === collection.total;
  return (
    <li>
      <Link href={`/library/collection/${collection.id}`} className="aerie-coll-tile" prefetch={false}>
        <span className="aerie-coll-posters">
          {collection.posters.map((p, i) => (
            <Poster key={i} {...p} />
          ))}
        </span>
        <span className="aerie-coll-name">{collection.name}</span>
        <span className={all ? "aerie-lib-state aerie-lib-state--ready" : "aerie-lib-state"}>
          {all && <span aria-hidden="true"><Icon name="check" size={16} /></span>}
          {hereText(collection)}
        </span>
      </Link>
    </li>
  );
}

export function CollectionGrid({ list, q, onClear }: { list: ReturnType<typeof useCollections>; q: string; onClear: () => void }) {
  const { data } = list;
  if (list.failed) {
    return (
      <div className="aerie-lib-empty" role="alert">
        <p>The collections couldn’t be read.</p>
        <button type="button" className="btn btn-tonal" data-offline-ok onClick={list.retry}>
          Try again
        </button>
      </div>
    );
  }
  if (!data) {
    return (
      <Loading label="Loading the collections…">
        <ul className="aerie-coll-grid">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i}>
              <span className="aerie-coll-room"><Skeleton w="100%" h="100%" radius={10} /></span>
              <Skeleton w="60%" h={14} radius={6} />
            </li>
          ))}
        </ul>
      </Loading>
    );
  }
  if (data.items.length === 0) {
    if (!list.current) return null;
    return q ? (
      <div className="aerie-lib-empty">
        <p>No collection is called “{q}”.</p>
        <button type="button" className="btn btn-tonal" data-offline-ok onClick={onClear}>
          Clear search
        </button>
      </div>
    ) : (
      <p className="aerie-lib-empty">No collections yet.</p>
    );
  }
  return (
    <ul className="aerie-coll-grid" aria-label="Collections" aria-busy={!list.current || undefined}>
      {data.items.map((c) => (
        <Tile key={c.id} collection={c} />
      ))}
    </ul>
  );
}
