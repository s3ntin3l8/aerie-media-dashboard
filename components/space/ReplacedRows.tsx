// What is being replaced, or was in the last 30 days: the same rows as the large files.
import React from "react";
import { ReplacementActions } from "@/components/replacements/ReplacementActions";
import { STATE } from "@/components/replacements/stateWords";
import { Glyph, Poster } from "@/components/space/TitleRow";
import { fmtBytes } from "@/lib/format";
import type { ReplacementView } from "@/lib/media/replacementTypes";
import "@/styles/replacements.css";

const pad = (n: number) => String(n).padStart(2, "0");

function partOf(item: ReplacementView): string {
  if (item.season === null) return "Movie";
  return item.episodes ? item.episodes.map((e) => `S${pad(item.season!)}E${pad(e)}`).join(", ") : `Season ${item.season}`;
}

function stateText(item: ReplacementView): string {
  const saved = item.oldSizeBytes - item.newSizeBytes;
  return item.state === "done" && saved > 0 ? `${STATE.done.text}, ${fmtBytes(saved)} saved` : STATE[item.state].text;
}

export function ReplacedRows({ items, onChanged }: { items: ReplacementView[]; onChanged: () => void }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="opt-replaced">
      <h2 id="opt-replaced" className="opt-heading">Replaced files</h2>
      <ul className="opt-list">
        {items.map((item) => (
          <li key={item.id} className="opt-item" data-state={item.state}>
            <div className="opt-row">
              <span />
              <Poster src={item.poster} />
              <div className="opt-title">
                <strong>{item.title}</strong>
                <span>{partOf(item)}</span>
              </div>
              <div className="opt-file">
                <strong>{fmtBytes(item.newSizeBytes)}</strong>
                <span>{item.newText}</span>
              </div>
              <div className="opt-action">
                <span className="opt-state" data-state={item.state}>
                  <Glyph name={STATE[item.state].icon} size={18} /> {stateText(item)}
                </span>
                {item.keep && <span className="opt-kept">This version is kept</span>}
                {item.reason && <span className="opt-reason">{item.reason}</span>}
                <ReplacementActions item={item} onChanged={onChanged} />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
