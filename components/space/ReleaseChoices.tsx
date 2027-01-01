"use client";
// ============================================================
// AERIE — the releases a search found for one title: a table on
// desktop, cards on a phone. The highest score among the allowed
// ones without a language warning is preselected; a person picks and
// confirms.
// ============================================================
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { startReplacement } from "@/app/(portal)/library/actions";
import { Glyph } from "@/components/space/TitleRow";
import { compareScore, orderChoices, scoreNumber, type Choice } from "@/components/space/optimizeText";
import type { Search } from "@/components/space/useReleaseSearches";
import { fmtBytes } from "@/lib/format";
import { languageTexts } from "@/lib/media/fileFacts";
import type { ReplacementResult } from "@/lib/media/replacementTypes";
import { RECYCLE_BIN_TEXT, recycleBinText } from "@/lib/media/recycleBinText";
import { isPlainClick, rememberTitle } from "@/components/portal/useOpenApp";
import { titleHref } from "@/lib/media/titleHref";
import type { ReplaceAbout } from "@/lib/media/checkedReleaseTypes";
import { reloadIfStale } from "@/lib/reloadIfStale";
import { BusyButton } from "@/components/BusyButton";

const SHOWN_ALLOWED = 8;
const SHOWN_REFUSED = 5;

/** What happens to the old file, said before anything starts. */
export function oldFileText(about: Pick<ReplaceAbout, "recycleBin" | "binDays">): string {
  if (about.recycleBin !== true) return recycleBinText(about.recycleBin);
  const after = about.binDays ? `then ${about.binDays} more ${about.binDays === 1 ? "day" : "days"} in the recycle bin` : "then stays in the recycle bin until that is emptied";
  return `The old file stays until the new one is here, ${after}. Space is freed when the recycle bin is emptied, and not while a torrent of the old file is still seeding.`;
}

interface Props {
  search: Extract<Search, { status: "done" }>;
  phone: boolean;
  /** Desktop folds the releases away again. */
  onCancel?: () => void;
  onStarted: (message: string) => void;
  onExpired: (message: string) => void;
}

export function ReleaseChoices({ search, phone, onCancel, onStarted, onExpired }: Props) {
  const { about, searchId, target } = search;
  const { allowed, refused } = orderChoices(search.releases, search.checks);
  const [picked, setPicked] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const [ask, setAsk] = useState<Extract<ReplacementResult, { ok: false }> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // State arrives a render late: this stops a second tap at once.
  const sending = useRef(false);
  // The confirmation pushes the button down, on a phone behind the bottom bar.
  const foot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ask) foot.current?.scrollIntoView?.({ block: "nearest" });
  }, [ask]);
  const chosen = allowed.find((c) => c.release.index === picked) ?? allowed.find((c) => !c.check.languages);
  const highest = allowed[0]?.release.customFormatScore ?? 0;
  const href = titleHref(target);

  // A confirmation is for the release it was asked about.
  const pick = (index: number) => {
    setPicked(index);
    setAsk(null);
  };

  const start = async () => {
    if (sending.current || !chosen) return;
    sending.current = true;
    setBusy(true);
    setProblem(null);
    let result: ReplacementResult;
    try {
      result = await startReplacement({
        searchId,
        index: chosen.release.index,
        ...(ask?.confirm ? { confirmNoBin: true } : {}),
        ...(ask?.languages ? { confirmLanguages: ask.languages } : {}),
      });
    } catch (e) {
      reloadIfStale(e);
      result = { ok: false, message: "No answer came back. Check the list before trying again." };
    }
    sending.current = false;
    setBusy(false);
    setAsk(null);
    if (result.ok) onStarted(result.message);
    else if (result.searchAgain) onExpired(result.message);
    else if (result.confirm || result.languages) setAsk(result);
    else setProblem(result.message);
  };

  const shownAllowed = all ? allowed : allowed.slice(0, SHOWN_ALLOWED);
  // The picked one is never folded away.
  if (chosen && !shownAllowed.includes(chosen)) shownAllowed.push(chosen);
  const shownRefused = all ? refused : refused.slice(0, SHOWN_REFUSED);
  const hidden = allowed.length + refused.length - shownAllowed.length - shownRefused.length;

  const radio = (c: Choice) => (
    <input
      type="radio"
      name={`release-${searchId}`}
      checked={c.check.allowed && c === chosen}
      disabled={!c.check.allowed || busy}
      onChange={() => pick(c.release.index)}
      aria-label={[`${fmtBytes(c.release.size)}, ${c.check.text}, ${c.release.title}`, ...(c.check.allowed ? c.check.warnings : c.check.reasons)].join(". ")}
    />
  );
  const hints = (c: Choice) => (
    <>
      {c.check.allowed && c.check.gains.length > 0 && <span className="opt-gain">Adds {c.check.gains.join(" and ")}</span>}
      {c.check.allowed &&
        c.check.warnings.map((w) => (
          <span key={w} className="opt-warn">
            <Glyph name="warning" size={15} /> {w}
          </span>
        ))}
    </>
  );
  const reasons = (c: Choice) => (
    <span className="opt-warn">
      <Glyph name="warning" size={15} /> {c.check.reasons.join(". ")}
    </span>
  );

  const rows = [...shownAllowed, ...shownRefused];

  return (
    <div className="opt-choices">
      {allowed.length === 0 && (
        <p className="opt-none">
          <strong>Nothing smaller found.</strong> {refused.length > 0 ? "None of these can replace the file without losing something." : "No release was found."}
        </p>
      )}
      {rows.length > 0 &&
        (phone ? (
          <ul className="opt-cards">
            {rows.map((c) => {
              const score = compareScore(c.release.customFormatScore, highest, about?.score);
              return (
                <li key={c.release.index}>
                  <label className="opt-card" data-allowed={c.check.allowed} data-picked={c === chosen || undefined}>
                    {radio(c)}
                    <span className="opt-card-body">
                      <span className="opt-card-top">
                        <strong>{fmtBytes(c.release.size)}</strong>
                        {c.check.savedBytes > 0 && <span className="opt-save">Save {fmtBytes(c.check.savedBytes)}</span>}
                      </span>
                      <span>{c.check.text}</span>
                      <span className="opt-name">{c.release.title}</span>
                      {c.check.allowed ? <span className="opt-score" data-lower={score.lower || undefined}>{score.line}</span> : reasons(c)}
                      {hints(c)}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <table className="opt-table">
            <thead>
              <tr>
                <th>
                  <span className="opt-hidden">Choose</span>
                </th>
                <th>Release</th>
                <th className="num">Size</th>
                <th className="num">You save</th>
                <th className="num">Score</th>
                <th>
                  <span className="opt-hidden">Compared with now</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const score = compareScore(c.release.customFormatScore, highest, about?.score);
                return (
                  <tr
                    key={c.release.index}
                    data-allowed={c.check.allowed}
                    data-picked={c === chosen || undefined}
                    aria-disabled={busy || undefined}
                    onClick={c.check.allowed && !busy ? () => pick(c.release.index) : undefined}
                  >
                    <td>{radio(c)}</td>
                    <td className="opt-release">
                      <strong>{c.check.text}</strong>
                      <span className="opt-name">{c.release.title}</span>
                      {hints(c)}
                    </td>
                    <td className="num opt-size">{fmtBytes(c.release.size)}</td>
                    <td className="num opt-save">{c.check.savedBytes > 0 ? fmtBytes(c.check.savedBytes) : "Nothing"}</td>
                    <td className="num">{scoreNumber(c.release.customFormatScore)}</td>
                    <td>{c.check.allowed ? <span className="opt-score" data-lower={score.lower || undefined}>{score.label}</span> : reasons(c)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ))}
      {hidden > 0 && (
        <button type="button" data-offline-ok className="opt-link" onClick={() => setAll(true)}>
          Show {hidden} more
        </button>
      )}
      {href && (
        <p className="opt-byhand">
          Any release can still be chosen by hand on the <Link href={href} onClick={(e) => { if (isPlainClick(e)) rememberTitle(href); }}>title’s page</Link>.
        </p>
      )}
      {problem && (
        <p className="opt-problem" role="alert">
          {problem}
        </p>
      )}
      {ask && (
        <div className="opt-problem" role="alert">
          {ask.languages && languageTexts(ask.languages).map((t) => <p key={t}>{t}.</p>)}
          {ask.confirm && <p>{RECYCLE_BIN_TEXT[ask.confirm]} The old file can’t be brought back.</p>}
        </div>
      )}
      <div className="opt-foot" ref={foot}>
        {!chosen && allowed.length > 0 && <p>Each of these would change the languages or can’t be compared, so none is picked. Please choose one.</p>}
        {chosen && about && (
          <p>
            <strong>Your choice counts, even with a lower score.</strong> It won’t be replaced by an upgrade later. {oldFileText(about)}
          </p>
        )}
        {(onCancel || ask) && (
          <button
            type="button"
            data-offline-ok
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => (ask ? setAsk(null) : onCancel?.())}
          >
            Cancel
          </button>
        )}
        {chosen && (
          <BusyButton data-changes className="btn btn-primary opt-replace" busy={busy} busyText="Starting" onClick={() => void start()}>
            <Glyph name="compress" size={18} />
            {ask ? "Replace anyway" : `Replace, save ${fmtBytes(chosen.check.savedBytes)}`}
          </BusyButton>
        )}
      </div>
    </div>
  );
}
