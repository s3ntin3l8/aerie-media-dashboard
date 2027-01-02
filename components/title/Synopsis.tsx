"use client";
// ============================================================
// AERIE — what an episode is about. One that is here shows it,
// three lines of it until "More". One that isn't here shows it
// only when asked, so the list doesn't give away what comes next.
// ============================================================
import React, { useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/primitives";

function Toggle({ open, onClick, controls, of, children }: { open: boolean; onClick: () => void; controls: string; of: string; children: string }) {
  return (
    <button type="button" className="episode-more" aria-expanded={open} aria-controls={controls} aria-label={`${children}, ${of}`} onClick={onClick}>
      {children}
      <Icon name={open ? "expand_less" : "expand_more"} size={18} />
    </button>
  );
}

function Clamped({ text, of }: { text: string; of: string }) {
  const id = useId();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const el = ref.current;
    // Opened, nothing is cut off, so what was found before stays.
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    return () => resize.disconnect();
  }, [text, open]);
  return (
    <>
      <p ref={ref} id={id} className={`episode-synopsis${open ? "" : " episode-synopsis--cut"}`}>{text}</p>
      {long && (
        <Toggle open={open} onClick={() => setOpen((o) => !o)} controls={id} of={of}>
          {open ? "Less" : "More"}
        </Toggle>
      )}
    </>
  );
}

function Hidden({ text, of }: { text: string; of: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Toggle open={open} onClick={() => setOpen((o) => !o)} controls={id} of={of}>
        {open ? "Hide what it’s about" : "Show what it’s about"}
      </Toggle>
      <p id={id} className="episode-synopsis" hidden={!open}>{open ? text : null}</p>
    </>
  );
}

/** `of` names the episode for the buttons, e.g. "episode 3". */
export function Synopsis({ text, here, of }: { text: string | undefined; here: boolean; of: string }) {
  if (!text) return null;
  return here ? <Clamped text={text} of={of} /> : <Hidden text={text} of={of} />;
}
