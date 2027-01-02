"use client";
// ============================================================
// AERIE — "Space" of the library's numbers
// A read of its own, so the page never waits for it. The server
// sends the parts the person may see; what is absent is not shown.
// ============================================================
import React from "react";
import Link from "next/link";
import { Bars } from "@/components/library/numbers/Charts";
import { useNumbers } from "@/components/library/numbers/useNumbers";
import { usePortal } from "@/components/portal/PortalProvider";
import { Loading, Skeleton } from "@/components/Skeleton";
import { atLeast } from "@/lib/auth/sections";
import type { NumbersSpace, OwnSpace, PeopleSpaceBars, WholeSpace } from "@/lib/media/libraryNumbersTypes";
import { PROBLEM_TEXT, spaceText, titlesText, UNREAD_TEXT } from "@/lib/media/spaceTypes";

const unreadNotes = (kinds: OwnSpace["unread"]) =>
  kinds.map((kind) => (
    <p key={kind} className="aerie-num-note">
      {UNREAD_TEXT[kind]}
    </p>
  ));

function wholeText({ movie, series }: WholeSpace): string {
  const sizes = [movie && `Movies ${spaceText(movie.sizeBytes)}`, series && `series ${spaceText(series.sizeBytes)}`].filter(Boolean).join(", ");
  const averages = [
    movie?.averageBytes && `a movie takes ${spaceText(movie.averageBytes)} on average`,
    series?.averageBytes && `an episode ${spaceText(series.averageBytes)}${movie?.averageBytes ? "" : " on average"}`,
  ]
    .filter(Boolean)
    .join(", ");
  const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  return [sizes, averages].filter(Boolean).map((t) => `${upper(t as string)}.`).join(" ");
}

function Own({ own }: { own: OwnSpace }) {
  return (
    <div>
      <h3>Your requests</h3>
      <p className="aerie-num-big">{spaceText(own.sizeBytes)}</p>
      <p className="aerie-num-sub">
        {titlesText(own.titles)}.{own.quietBytes ? ` Nobody has watched ${spaceText(own.quietBytes)} of that for 12 months.` : ""}
      </p>
      {unreadNotes(own.unread)}
    </div>
  );
}

const personHref = (key: string) => `/library/space?tab=people&person=${key}`;

/** `said`: what the section already says can't be read. The two are read apart, so they may differ. */
function ByPerson({ people, said }: { people: PeopleSpaceBars; said: PeopleSpaceBars["unread"] }) {
  return (
    <div>
      <h3>By person</h3>
      {people.problem ? (
        <p className="aerie-num-note">{PROBLEM_TEXT[people.problem]}</p>
      ) : people.people.length === 0 ? (
        <p className="aerie-num-note">No files to count yet.</p>
      ) : (
        <>
          <p className="aerie-num-sub">Who asked first. Choose someone to see their titles.</p>
          <Bars
            caption="Space by person"
            head={["Person", "Space"]}
            rows={people.people.map((p) => ({ key: p.key, label: p.name, value: p.sizeBytes, text: spaceText(p.sizeBytes), href: personHref(p.key) }))}
          />
        </>
      )}
      {unreadNotes(people.unread.filter((kind) => !said.includes(kind)))}
    </div>
  );
}

export function SpaceSection() {
  const { levels } = usePortal();
  const { data, failed, retry } = useNumbers<NumbersSpace>("/api/library/numbers/space");
  // Only someone who may get a part is told that one is on its way.
  const expects = atLeast(levels, "library", "write") || atLeast(levels, "requests", "read");
  if (data && !data.own && !data.whole && !data.people) return null;
  if (!data && !expects) return null;
  const whole = data?.whole;
  return (
    <section className="aerie-num-space" aria-labelledby="num-space">
      <h2 id="num-space">Space</h2>
      {failed && (
        <p className="aerie-num-note" role="alert">
          Space can’t be read right now.{" "}
          <button type="button" className="btn btn-tonal" onClick={retry}>
            Try again
          </button>
        </p>
      )}
      {!data && !failed && (
        <Loading label="Counting the space…">
          <Skeleton w="min(100%, 420px)" h={96} radius={12} />
        </Loading>
      )}
      {whole && wholeText(whole) && <p className="aerie-num-sub">{wholeText(whole)}</p>}
      {whole && unreadNotes(whole.unread)}
      {data && (data.own || data.people) && (
        <div className="aerie-num-pair">
          {data.own && <Own own={data.own} />}
          {data.people && <ByPerson people={data.people} said={whole?.unread ?? []} />}
        </div>
      )}
      {whole && (
        <Link href="/library/space" className="aerie-num-more">
          Free up space
        </Link>
      )}
    </section>
  );
}
