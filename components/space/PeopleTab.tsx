"use client";
// "By person": who uses how much space. A row opens in place; on a phone
// the person opens on their own page (`?person=`).
import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import { Icon } from "@/components/primitives";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { PeopleTitles } from "@/components/space/PeopleTitles";
import { usePeopleSpace } from "@/components/space/usePeopleSpace";
import {
  HOW_COUNTED,
  NO_HISTORY_TEXT,
  NOT_REQUESTED,
  PERSON_KEY,
  PROBLEM_TEXT,
  spaceText,
  titlesText,
  UNREAD_TEXT,
  type SpacePerson,
} from "@/lib/media/spaceTypes";
import "@/styles/space-people.css";
import { FACE, RowPlaceholders } from "@/components/Placeholders";

const COLORS = ["#7e57c2", "#a8553a", "#2f7f8f", "#b4447a", "#7a6a2c", "#4a7f52", "#3f6fb0"];
const colorOf = (key: string) => COLORS[(Number(key.slice(1)) || 0) % COLORS.length];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

/** A solid circle: white on each of these colours is readable in both themes. */
function Face({ person }: { person: SpacePerson }) {
  const nobody = person.key === NOT_REQUESTED;
  return (
    <span className="people-face" style={nobody ? undefined : { background: colorOf(person.key), color: "#fff" }} aria-hidden="true">
      {nobody ? "–" : person.you ? "Y" : initials(person.name)}
    </span>
  );
}

const sub = (p: SpacePerson) => (p.key === NOT_REQUESTED ? "Added without a request" : titlesText(p.titles));
// Nothing to say when all of it was watched lately, or nobody can tell.
const quiet = (p: SpacePerson) => (p.quietBytes ? `${spaceText(p.quietBytes)} not watched for 12 months` : null);

function Row({ person, largest, open, phone, onPick }: { person: SpacePerson; largest: number; open: boolean; phone: boolean; onPick: () => void }) {
  const waited = quiet(person);
  return (
    <button type="button" className="people-row" data-offline-ok aria-expanded={phone ? undefined : open} onClick={onPick}>
      <Face person={person} />
      <span className="people-who">
        <strong>{person.name}</strong>
        {!phone && <span>{sub(person)}</span>}
      </span>
      <span className="people-bar" data-muted={person.key === NOT_REQUESTED || undefined} aria-hidden="true">
        <span style={{ width: `${largest ? Math.max(1, (person.sizeBytes / largest) * 100) : 0}%` }} />
      </span>
      <strong className="people-size">{spaceText(person.sizeBytes)}</strong>
      {waited && <span className="people-quiet">{waited}</span>}
      <span className="people-chevron" aria-hidden="true">
        <Icon name={phone ? "chevron_right" : open ? "expand_less" : "expand_more"} size={20} />
      </span>
    </button>
  );
}

export function PeopleTab() {
  const phone = useIsMobile();
  const { data, failed } = usePeopleSpace();
  const asked = useSearchParams()?.get("person") ?? "";
  // A link to one person (the library's numbers) opens their row.
  const [open, setOpen] = useState<string | null>(() => (PERSON_KEY.test(asked) ? asked : null));

  if (failed) return <p className="people-note">Space per person can’t be read right now.</p>;
  if (!data) return <RowPlaceholders label="Counting…" art={FACE} tail={{ w: 72, h: 18, radius: 6 }} />;
  if (data.problem) return <p className="people-note">{PROBLEM_TEXT[data.problem]}</p>;

  const address = (person: string | null) => {
    const query = new URLSearchParams(window.location.search);
    query.set("tab", "people");
    if (person) query.set("person", person);
    else query.delete("person");
    return `${window.location.pathname}?${query}`;
  };
  // A page opened by its address has nothing of ours to go back to.
  const back = () => {
    if (window.history.state?.people) return window.history.back();
    window.history.replaceState(null, "", address(null));
  };

  const page = phone && PERSON_KEY.test(asked) ? data.people.find((p) => p.key === asked) : undefined;
  if (page) {
    return (
      <div className="people-page">
        <button type="button" className="people-back" data-offline-ok onClick={back}>
          <span aria-hidden="true">
            <Icon name="chevron_left" size={22} />
          </span>
          By person
        </button>
        <header>
          <Face person={page} />
          <div>
            <h1>{page.name}</h1>
            <p>
              {sub(page)}, {spaceText(page.sizeBytes)}
            </p>
            {quiet(page) && <p>{quiet(page)}</p>}
          </div>
        </header>
        <PeopleTitles key={page.key} person={page.key} />
      </div>
    );
  }

  const largest = Math.max(0, ...data.people.map((p) => p.sizeBytes));
  return (
    <>
      {!data.history.known && data.people.length > 0 && <p className="people-note">{NO_HISTORY_TEXT[data.history.why]}</p>}
      {data.unread.map((kind) => (
        <p key={kind} className="people-note">{UNREAD_TEXT[kind]}</p>
      ))}
      {data.people.length === 0 ? (
        <p className="people-note">No files to count yet.</p>
      ) : (
        <ul className="people">
          {data.people.map((p) => (
            <li key={p.key}>
              <Row
                person={p}
                largest={largest}
                phone={phone}
                open={open === p.key}
                onPick={() => {
                  if (!phone) return setOpen(open === p.key ? null : p.key);
                  window.history.pushState({ people: true }, "", address(p.key));
                }}
              />
              {!phone && open === p.key && (
                <div className="people-open">
                  <PeopleTitles person={p.key} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="people-how">{HOW_COUNTED}</p>
    </>
  );
}
