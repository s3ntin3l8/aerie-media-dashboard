"use client";
// ============================================================
// AERIE — Admin · Services: slower downloads while someone watches
// Only shown with NZBGet or qBittorrent connected. The work is done by
// lib/background/slowdown.ts.
// ============================================================
import React, { useEffect, useState, useTransition } from "react";
import { getSlowdown, setSlowdown } from "@/app/(portal)/admin/actions";
import { BusyButton } from "@/components/BusyButton";

type Loaded = Awaited<ReturnType<typeof getSlowdown>>;

export function AdminSlowdown() {
  const [setting, setSetting] = useState<Loaded | null>(null);
  const [limit, setLimit] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  // Whether it is the limit being saved, whose button then shows it.
  const [limitSent, setLimitSent] = useState(false);

  useEffect(() => {
    let gone = false;
    // Also catches a call that throws right away: the part is just left out.
    Promise.resolve().then(() => getSlowdown()).then(
      (s) => {
        if (gone) return;
        setSetting(s);
        setLimit(String(s.nzbgetKbps));
      },
      () => {},
    );
    return () => {
      gone = true;
    };
  }, []);

  if (!setting || !(setting.clients.nzbget || setting.clients.qbittorrent)) return null;

  const save = (on: boolean, nzbgetKbps: number) =>
    startTransition(async () => {
      setNote("");
      try {
        const { removed } = await setSlowdown(on, nzbgetKbps);
        setSetting({ ...setting, on, nzbgetKbps });
        setNote(removed ? "Saved." : "Saved. A limit couldn’t be removed yet; Aerie keeps trying.");
      } catch {
        setNote("That couldn’t be saved.");
      }
    });

  return (
    <section className="admin-svc-part" aria-labelledby="admin-svc-slowdown">
      <h2 id="admin-svc-slowdown">Download speed</h2>
      <p>
        Downloads slow down after a minute of watching over the internet, and speed up again 5 minutes after it ends.
        {setting.clients.qbittorrent && " qBittorrent uses the alternative speed limits set in its own options."}
      </p>
      <label className="admin-svc-check">
        <input data-changes type="checkbox" checked={setting.on} disabled={pending} onChange={(e) => {
            setLimitSent(false);
            save(e.target.checked, setting.nzbgetKbps);
          }} />
        Slow down downloads while someone watches from outside
      </label>
      {setting.clients.nzbget && (
        <form
          className="admin-svc-choices"
          onSubmit={(e) => {
            e.preventDefault();
            setLimitSent(true);
            save(setting.on, Number(limit));
          }}
        >
          <label className="admin-svc-limit">
            Limit for NZBGet, in KB per second
            <input data-changes className="input admin-svc-select" type="number" min={1} max={2000000} step={1} required value={limit} onChange={(e) => setLimit(e.target.value)} />
          </label>
          <BusyButton data-changes type="submit" className="btn btn-secondary admin-svc-btn" busy={pending && limitSent} busyText="Saving" disabled={pending}>
            Save limit
          </BusyButton>
        </form>
      )}
      <p role="status">{note}</p>
    </section>
  );
}
