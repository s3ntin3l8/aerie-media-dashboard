"use client";
// ============================================================
// AERIE — the library in numbers (/library/numbers)
// How big it is, what is in it and how it grows. The counts come
// from /api/library/numbers, "Space" from a read of its own.
// ============================================================
import React from "react";
import Link from "next/link";
import { NotSetUp, Unreadable } from "@/components/library/LibraryNotices";
import { libraryHref } from "@/components/library/memory";
import { Bars, Columns } from "@/components/library/numbers/Charts";
import { SpaceSection } from "@/components/library/numbers/SpaceSection";
import { useNumbers } from "@/components/library/numbers/useNumbers";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { usePortal } from "@/components/portal/PortalProvider";
import { Icon } from "@/components/primitives";
import { Loading, Skeleton } from "@/components/Skeleton";
import { genreHref } from "@/lib/media/genres";
import { monthText, watchTimeText, type LibraryNumbers as Numbers } from "@/lib/media/libraryNumbersTypes";
import { UNREAD_TEXT } from "@/lib/media/spaceTypes";
import "@/styles/library.css";
import "@/styles/library-numbers.css";

const figure = (n: number) => n.toLocaleString("en-US");

function Figures({ data }: { data: Numbers }) {
  const time = watchTimeText(data.minutes);
  const figures = [
    data.movies !== undefined && { value: figure(data.movies), label: data.movies === 1 ? "movie" : "movies" },
    data.series !== undefined && { value: figure(data.series), label: "series" },
    data.episodes !== undefined && { value: figure(data.episodes), label: data.episodes === 1 ? "episode" : "episodes" },
    time && { value: time, label: "to watch it all" },
  ].filter((f) => !!f);
  return (
    <ul className="aerie-num-figures">
      {figures.map((f) => (
        <li key={f.label}>
          <strong>{f.value}</strong>
          <span>{f.label}</span>
        </li>
      ))}
    </ul>
  );
}

function Chart({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <p className="aerie-num-sub">{sub}</p>
      {children}
    </section>
  );
}

function Charts({ data }: { data: Numbers }) {
  const { quality } = data;
  const total = data.added.reduce((n, m) => n + m.count, 0);
  return (
    <div className="aerie-num-pair">
      {data.genres.length > 0 && (
        <Chart title="Genres" sub="A title can have more than one. Choose one to see its titles.">
          <Bars
            caption="Titles by genre"
            head={["Genre", "Titles"]}
            rows={data.genres.map((g) => ({ key: g.key, label: g.name, value: g.count, text: figure(g.count), href: genreHref(g.key) }))}
          />
        </Chart>
      )}
      {quality && quality.bars.some((b) => b.count > 0) && (
        <Chart title="Picture quality" sub={`Movies that are here${quality.unknown ? `. ${figure(quality.unknown)} of unknown quality aren’t shown.` : ""}`}>
          <Bars
            caption="Movies by picture quality"
            head={["Quality", "Movies"]}
            rows={quality.bars.map((b) => ({ key: b.label, label: b.label, value: b.count, text: figure(b.count) }))}
          />
        </Chart>
      )}
      {data.decades.length > 0 && (
        <Chart title="From every decade" sub="Movies and series, by year of release">
          <Columns
            caption="Titles by decade of release"
            head={["Decade", "Titles"]}
            columns={data.decades.map((d) => ({ key: d.label, short: d.label, label: d.label === "Older" ? "Before 1970" : d.label, value: d.count }))}
          />
        </Chart>
      )}
      {data.added.length > 0 && (
        <Chart title="New in the last year" sub={`Titles added each month, ${figure(total)} in all`}>
          <Columns
            caption="Titles added in each of the last twelve months"
            head={["Month", "Titles"]}
            columns={data.added.map((m) => ({ key: m.month, short: monthText(m.month)[0], label: monthText(m.month), value: m.count }))}
          />
        </Chart>
      )}
    </div>
  );
}

export function LibraryNumbers() {
  const { role } = usePortal();
  const phone = useIsMobile();
  const { data, failed, retry } = useNumbers<Numbers>("/api/library/numbers");
  const unconfigured = data !== null && data.configured.length === 0;

  return (
    <div className="aerie-num custom-scrollbar" data-phone={phone || undefined}>
      <Link href={libraryHref()} className="aerie-num-back" scroll={false}>
        <span aria-hidden="true">
          <Icon name="chevron_left" size={20} />
        </span>
        Library
      </Link>
      <h1>Library in numbers</h1>
      {failed && <Unreadable onRetry={retry} />}
      {!data && !failed && (
        <Loading label="Counting the library…">
          <div className="aerie-num-figures">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} w="100%" h={92} radius={16} />
            ))}
          </div>
        </Loading>
      )}
      {unconfigured && <NotSetUp admin={role === "admin"} />}
      {data && !unconfigured && (
        <>
          {data.unread.map((kind) => (
            <p key={kind} className="aerie-num-note" role="status">
              {UNREAD_TEXT[kind]}
            </p>
          ))}
          <Figures data={data} />
          <Charts data={data} />
        </>
      )}
      {!unconfigured && <SpaceSection />}
    </div>
  );
}
