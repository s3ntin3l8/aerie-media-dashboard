"use client";
// ============================================================
// AERIE — the two charts of the library's numbers
// One colour, and every value written out. Bars across are a table
// themselves; columns are drawn, with the same figures in a table
// for screen readers.
// ============================================================
import React from "react";
import Link from "next/link";

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** The value as written. */
  text: string;
  href?: string;
}

const part = (value: number, largest: number) => (value > 0 ? `${Math.max(1, (value / largest) * 100)}%` : "0");

/** The roles are said again: `display: grid` takes them from a table in some browsers. */
export function Bars({ caption, head, rows }: { caption: string; head: [string, string]; rows: BarRow[] }) {
  const largest = Math.max(1, ...rows.map((r) => r.value));
  return (
    <table className="aerie-num-bars" role="table">
      <caption className="sr-only">{caption}</caption>
      <thead className="sr-only" role="rowgroup">
        <tr role="row">
          <th role="columnheader">{head[0]}</th>
          <th role="columnheader">{head[1]}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((r) => (
          <tr key={r.key} role="row" data-link={r.href ? true : undefined}>
            <th scope="row" role="rowheader">
              {/* The link covers its row (library-numbers.css). */}
              {r.href ? <Link href={r.href}>{r.label}</Link> : r.label}
            </th>
            <td role="cell">
              <span className="aerie-num-track" aria-hidden="true">
                <span style={{ width: part(r.value, largest) }} />
              </span>
              <span className="aerie-num-value">{r.text}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export interface Column {
  key: string;
  /** Under the column. */
  short: string;
  /** In the table. */
  label: string;
  value: number;
}

/** Above a column there is room for four characters. */
const compact = (value: number) => (value < 1000 ? String(value) : `${Number((value / 1000).toFixed(value < 10_000 ? 1 : 0))}k`);

export function Columns({ caption, head, columns }: { caption: string; head: [string, string]; columns: Column[] }) {
  const largest = Math.max(1, ...columns.map((c) => c.value));
  return (
    <>
      <div className="aerie-num-columns" aria-hidden="true">
        {columns.map((c) => (
          <div key={c.key} data-largest={c.value === largest || undefined}>
            <span className="aerie-num-plot">
              <span className="aerie-num-value">{compact(c.value)}</span>
              {/* Room is left above the tallest for its figure. */}
              <span className="aerie-num-column" style={{ height: `calc((100% - 20px) * ${c.value / largest})` }} />
            </span>
            <span className="aerie-num-tick">{c.short}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th>{head[0]}</th>
            <th>{head[1]}</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((c) => (
            <tr key={c.key}>
              <th scope="row">{c.label}</th>
              <td>{c.value.toLocaleString("en-US")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
