"use client";
// ============================================================
// AERIE — Admin · Permissions sub-view: a level per section and group
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRefresh } from "@/components/portal/DataProvider";
import { Icon } from "@/components/primitives";
import { addGroup, getPermissions, removeGroup, setFallbackGroup, setSectionLevel } from "@/app/(portal)/admin/permission-actions";
import { allowedLevels, LEVEL_LABELS, SECTION_INFO, type PermissionGroup, type PermissionsData, type SaveResult } from "@/lib/admin/permissions";
import { SECTIONS, type Level, type Section } from "@/lib/auth/sections";
import "@/styles/permissions.css";

const titleOf = (g: { name: string; label: string | null }) => g.label || g.name;

function LevelChoice({ group, section, onChange }: { group: PermissionGroup; section: Section; onChange: (level: Level) => void }) {
  const name = `level:${group.name}:${section}`;
  return (
    <div role="radiogroup" aria-label={`${SECTION_INFO[section].label} for ${titleOf(group)}`} className="perm-seg">
      {allowedLevels(section).map((level) => (
        <label key={level} className={`perm-opt perm-opt--${level}`}>
          <input data-changes type="radio" name={name} value={level} checked={group.levels[section] === level} onChange={() => onChange(level)} />
          <span>{LEVEL_LABELS[level]}</span>
        </label>
      ))}
    </div>
  );
}

const SectionText = ({ section }: { section: Section }) => (
  <>
    <span className="perm-section">{SECTION_INFO[section].label}</span>
    <span className="perm-muted">{SECTION_INFO[section].text}</span>
  </>
);

type OnLevel = (group: string, section: Section, level: Level) => void;

function Matrix({ data, onLevel }: { data: PermissionsData; onLevel: OnLevel }) {
  return (
    <div className="aerie-x-scroll">
      <table className="perm-table">
        <thead>
          <tr>
            <th scope="col">Section</th>
            {data.groups.map((g) => (
              <th scope="col" key={g.name}>
                <span className="perm-group">{titleOf(g)}</span>
                <code className="perm-claim">{g.name}</code>
              </th>
            ))}
            <th scope="col">
              <span className="perm-group">{titleOf(data.adminGroup)}</span>
              <code className="perm-claim">{data.adminGroup.name}</code>
            </th>
          </tr>
        </thead>
        <tbody>
          {SECTIONS.map((section, i) => (
            <tr key={section}>
              <th scope="row">
                <SectionText section={section} />
              </th>
              {data.groups.map((g) => (
                <td key={g.name}>
                  <LevelChoice group={g} section={section} onChange={(level) => onLevel(g.name, section, level)} />
                </td>
              ))}
              {i === 0 && (
                <td rowSpan={SECTIONS.length} className="perm-everywhere">
                  Write everywhere
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PhoneList({ data, onLevel }: { data: PermissionsData; onLevel: OnLevel }) {
  const [picked, setPicked] = useState<string | null>(null);
  const group = data.groups.find((g) => g.name === picked) ?? data.groups[0];
  const isAdmin = picked === data.adminGroup.name || !group;
  const current = isAdmin ? data.adminGroup.name : group.name;
  return (
    <div className="perm-stack">
      <div role="radiogroup" aria-label="Group" className="perm-picker">
        {[...data.groups, data.adminGroup].map((g) => (
          <label key={g.name} className="perm-opt perm-opt--pick">
            <input type="radio" name="perm-group" value={g.name} checked={current === g.name} onChange={() => setPicked(g.name)} />
            <span>{titleOf(g)}</span>
          </label>
        ))}
      </div>
      <code className="perm-claim">{current}</code>
      {isAdmin ? (
        <p className="perm-card">Write everywhere. This can’t be changed.</p>
      ) : (
        <ul className="perm-list">
          {SECTIONS.map((section) => (
            <li key={section} className="perm-card">
              <SectionText section={section} />
              <LevelChoice group={group} section={section} onChange={(level) => onLevel(group.name, section, level)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Groups({ data, onAdd, onRemove }: { data: PermissionsData; onAdd: (name: string) => Promise<boolean>; onRemove: (name: string) => void }) {
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  return (
    <section aria-labelledby="perm-groups" className="perm-stack">
      <h3 id="perm-groups">Groups</h3>
      <p className="perm-muted">
        A group’s name has to match the name in the OIDC groups claim exactly, including capitals. A name with spaces or commas only matches
        if your provider sends the groups as a list.
      </p>
      <ul className="perm-list">
        {data.groups.map((g) => (
          <li key={g.name} className="perm-row">
            <span className="perm-row-name">
              {titleOf(g)} <code className="perm-claim">{g.name}</code>
            </span>
            {g.builtin ? (
              <span className="perm-muted">Built-in</span>
            ) : confirming === g.name ? (
              <span className="perm-confirm">
                <span>Its levels and visibility rules are deleted.</span>
                <button type="button" className="btn btn-danger btn-sm perm-target" onClick={() => { setConfirming(null); onRemove(g.name); }}>
                  Remove {g.name}
                </button>
                <button type="button" className="btn btn-ghost btn-sm perm-target" onClick={() => setConfirming(null)}>
                  Keep
                </button>
              </span>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm perm-target" aria-label={`Remove group ${g.name}`} onClick={() => setConfirming(g.name)}>
                <Icon name="delete" size={15} /> Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="perm-row"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await onAdd(name)) setName("");
        }}
      >
        <input className="perm-field perm-row-name" aria-label="New group name" placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className="btn btn-primary btn-sm perm-target">
          <Icon name="add" size={15} /> Add group
        </button>
      </form>
    </section>
  );
}

/** An optimistic edit and how to take back just that edit. */
type Change = { apply: (d: PermissionsData) => PermissionsData; revert: (d: PermissionsData) => PermissionsData };

const withLevel = (d: PermissionsData, group: string, section: Section, level: Level): PermissionsData => ({
  ...d,
  groups: d.groups.map((g) => (g.name === group ? { ...g, levels: { ...g.levels, [section]: level } } : g)),
});

export function AdminPermissions({ isMobile }: { isMobile: boolean }) {
  const refresh = useRefresh();
  const [data, setData] = useState<PermissionsData | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Saves in flight, and a counter that marks reads started before the latest save as stale.
  const pending = useRef(0);
  const version = useRef(0);

  const load = useCallback(async () => {
    const started = version.current;
    try {
      const next = await getPermissions();
      if (started !== version.current) return;
      setData(next);
      setLoadFailed(false);
    } catch {
      if (started === version.current) setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Runs one save, shows the reason if it fails, then returns the page to what is stored. */
  const run = async (action: () => Promise<SaveResult>, change?: Change) => {
    version.current += 1;
    pending.current += 1;
    setError(null);
    if (change) setData((d) => d && change.apply(d));
    let result: SaveResult;
    try {
      result = await action();
    } catch {
      result = { ok: false, error: "The change couldn't be saved. Reload the page and try again." };
    }
    pending.current -= 1;
    if (!result.ok) {
      setError(result.error);
      // Only this change: another save may still be in flight.
      if (change) setData((d) => d && change.revert(d));
    }
    if (pending.current === 0) {
      await load();
      refresh();
    }
    return result.ok;
  };

  const onLevel: OnLevel = (group, section, level) => {
    const stored = data?.groups.find((g) => g.name === group)?.levels[section] ?? "none";
    void run(() => setSectionLevel(group, section, level), {
      apply: (d) => withLevel(d, group, section, level),
      revert: (d) => withLevel(d, group, section, stored),
    });
  };

  return (
    <div className={`perm-stack perm${isMobile ? " perm--phone" : ""}`}>
      <div>
        <h2>Who can do what</h2>
        <p className="perm-muted">Groups come from your sign-in provider. Someone in several groups gets the highest level. Admins can do everything.</p>
      </div>
      {error && (
        <p role="alert" className="perm-error">
          <Icon name="error" size={16} /> {error}
        </p>
      )}
      {loadFailed && (
        <p role="alert" className="perm-error">
          Couldn’t load permissions.{" "}
          <button type="button" className="btn btn-ghost btn-sm perm-target" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {!data ? (
        !loadFailed && <p className="perm-muted">Loading…</p>
      ) : (
        <>
          {isMobile ? <PhoneList data={data} onLevel={onLevel} /> : <Matrix data={data} onLevel={onLevel} />}
          <div className="perm-stack">
            <label className="perm-row">
              <span className="perm-row-name">People in none of these groups</span>
              <select data-changes
                className="perm-field"
                value={data.fallbackGroup ?? ""}
                onChange={(e) => {
                  const next = e.target.value || null;
                  const stored = data.fallbackGroup;
                  void run(() => setFallbackGroup(next), {
                    apply: (d) => ({ ...d, fallbackGroup: next }),
                    revert: (d) => ({ ...d, fallbackGroup: stored }),
                  });
                }}
              >
                <option value="">Get no access</option>
                {data.groups.map((g) => (
                  <option key={g.name} value={g.name}>
                    Count as {titleOf(g)}
                  </option>
                ))}
              </select>
            </label>
            <p className="perm-muted">
              Embedded apps keep their own sign-in and permissions, so don’t share apps like Radarr or Sonarr with anyone who shouldn’t delete.
            </p>
          </div>
          <Groups data={data} onAdd={(name) => run(() => addGroup(name))} onRemove={(name) => void run(() => removeGroup(name))} />
        </>
      )}
    </div>
  );
}
