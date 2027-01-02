"use client";
// Who is in it, and who directed or created it. A phone shows the first four until asked.
import React, { useState } from "react";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { Unfold } from "@/components/Unfold";
import type { TitleCastMember, TitleDetail } from "@/lib/media/titleTypes";
import "@/styles/cast.css";

const PHONE_SHOWS = 4;

function initials(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  const ends = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return ends.map((w) => Array.from(w)[0]).join("").toUpperCase();
}

function Person({ person }: { person: TitleCastMember }) {
  const [broken, setBroken] = useState<string>();
  return (
    <li>
      <span className="title-cast-face" aria-hidden="true">
        {person.art && broken !== person.art ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={person.art} alt="" loading="lazy" onError={() => setBroken(person.art)} />
        ) : (
          initials(person.name)
        )}
      </span>
      <div>
        <strong>{person.name}</strong>
        {person.role && <span>{person.role}</span>}
      </div>
    </li>
  );
}

function People({ people }: { people: TitleCastMember[] }) {
  return (
    <ul className="title-cast">
      {people.map((p, i) => (
        <Person key={`${i}:${p.name}`} person={p} />
      ))}
    </ul>
  );
}

const names = new Intl.ListFormat("en", { style: "long", type: "conjunction" });

export function Cast({ title }: { title: TitleDetail }) {
  const phone = useIsMobile();
  const [all, setAll] = useState(false);
  const cast = title.cast ?? [];
  const by = title.by ?? [];
  if (cast.length === 0 && by.length === 0) return null;
  const folds = phone && cast.length > PHONE_SHOWS;
  return (
    <section className="title-section" aria-labelledby="title-cast">
      <h2 id="title-cast">Cast</h2>
      {by.length > 0 && (
        <p className="title-cast-by">
          {title.kind === "movie" ? "Directed" : "Created"} by {names.format(by)}
        </p>
      )}
      {cast.length > 0 && <People people={folds ? cast.slice(0, PHONE_SHOWS) : cast} />}
      {folds && (
        <>
          {all && (
            <Unfold>
              <People people={cast.slice(PHONE_SHOWS)} />
            </Unfold>
          )}
          <button type="button" className="btn btn-secondary title-action title-cast-more" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${cast.length}`}
          </button>
        </>
      )}
    </section>
  );
}
