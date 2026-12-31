// One title, or one season, that could get a smaller file.
import React from "react";
import { Icon } from "@/components/primitives";

/** An icon beside words that say it already. */
export function Glyph({ name, size }: { name: string; size: number }) {
  return (
    <span aria-hidden="true" className="opt-glyph">
      <Icon name={name} size={size} />
    </span>
  );
}

export function Poster({ src }: { src?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="opt-poster">{src && <img src={src} alt="" loading="lazy" />}</span>;
}

interface Props {
  title: string;
  sub: string;
  poster?: string;
  size: string;
  text: string;
  /** Left out: no box to tick. */
  select?: { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void };
  action: React.ReactNode;
  /** A season below its series: no cover of its own. */
  nested?: boolean;
  children?: React.ReactNode;
}

export function TitleRow({ title, sub, poster, size, text, select, action, nested, children }: Props) {
  return (
    <li className="opt-item" data-nested={nested || undefined}>
      <div className="opt-row">
        {select ? (
          <label className="opt-check">
            <input type="checkbox" checked={select.checked} disabled={select.disabled} onChange={(e) => select.onChange(e.target.checked)} />
            <span className="opt-hidden">
              Search {title}
              {nested ? `, ${sub}` : ""} together with others
            </span>
          </label>
        ) : (
          <span />
        )}
        {nested ? <span /> : <Poster src={poster} />}
        <div className="opt-title">
          <strong>{nested ? sub : title}</strong>
          {!nested && <span>{sub}</span>}
        </div>
        <div className="opt-file">
          <strong>{size}</strong>
          <span>{text}</span>
        </div>
        <div className="opt-action">{action}</div>
      </div>
      {children}
    </li>
  );
}

export function FindButton({ label, name, onClick }: { label: string; name: string; onClick: () => void }) {
  return (
    <button type="button" data-changes className="btn btn-secondary" aria-label={`${label}: ${name}`} onClick={onClick}>
      <Glyph name="search" size={16} /> {label}
    </button>
  );
}
