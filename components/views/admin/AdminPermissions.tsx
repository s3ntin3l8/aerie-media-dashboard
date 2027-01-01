"use client";
// ============================================================
// AERIE — Admin · Permissions: a level per section and group, and the apps each group sees
// ============================================================
import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePatchData, useRefresh, useSnapshot } from "@/components/portal/DataProvider";
import { Icon } from "@/components/primitives";
import { ServiceLogo } from "@/components/ServiceLogo";
import { ModalShell } from "@/components/modals/ModalShell";
import { setVisibility } from "@/app/(portal)/admin/actions";
import { addGroup, getPermissions, removeGroup, setFallbackGroup, setSectionLevel } from "@/app/(portal)/admin/permission-actions";
import { allowedLevels, LEVEL_LABELS, SECTION_INFO, type PermissionGroup, type PermissionsData, type SaveResult } from "@/lib/admin/permissions";
import { SECTIONS, type Level, type Section } from "@/lib/auth/sections";
import { isVisible } from "@/lib/visibility";
import type { Service } from "@/lib/types";
import type { VisibilityRow } from "@/lib/integrations/registry";
import "@/styles/permissions.css";
import { RowPlaceholders } from "@/components/Placeholders";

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

const SectionText = ({ section }: { section: Section }) => {
  const { label, read, write } = SECTION_INFO[section];
  return (
    <>
      <span className="perm-section">{label}</span>
      <span className="perm-muted">
        <strong>Read:</strong> {read}
      </span>
      {write && (
        <span className="perm-muted">
          <strong>Write:</strong> {write}
        </span>
      )}
    </>
  );
};

const APPS_NOTE = "Each app has its own permissions, so don’t give Radarr or Sonarr to anyone who shouldn’t delete.";

/** Whether someone in only this group sees the service: its rule, else the category's default. */
const groupSees = (service: Service, group: string, rules: VisibilityRow[]) =>
  isVisible(service, { role: "user", groups: [group] }, rules);

/** Turned-off services are hidden from everyone, so they are not among a group's apps. */
const appsOf = (services: Service[], group: string, rules: VisibilityRow[]) =>
  services.filter((s) => s.active && groupSees(s, group, rules));

const withRule = (rules: VisibilityRow[], rule: VisibilityRow) => [
  ...rules.filter((r) => r.serviceId !== rule.serviceId || r.groupName !== rule.groupName),
  rule,
];

type Apps = { services: Service[]; rules: VisibilityRow[]; onChoose: (group: string) => void };

const ChooseButton = ({ group, onChoose }: { group: PermissionGroup; onChoose: Apps["onChoose"] }) => (
  <button type="button" className="btn btn-secondary" aria-label={`Choose apps for ${titleOf(group)}`} onClick={() => onChoose(group.name)}>
    Choose
  </button>
);

function AppLogos({ group, services, rules }: { group: PermissionGroup } & Omit<Apps, "onChoose">) {
  const seen = appsOf(services, group.name, rules);
  if (!seen.length) return <span className="perm-muted">No apps</span>;
  return (
    <ul className="perm-logos" aria-label={`Apps of ${titleOf(group)}`}>
      {seen.map((s) => (
        <li key={s.id} title={s.name}>
          <span aria-hidden>
            <ServiceLogo service={s} size={28} radius={7} />
          </span>
          <span className="sr-only">{s.name}</span>
        </li>
      ))}
    </ul>
  );
}

function AppsDialog({ group, services, rules, error, onToggle, onClose }: { group: PermissionGroup; services: Service[]; rules: VisibilityRow[]; error: string | null; onToggle: (serviceId: string, visible: boolean) => void; onClose: () => void }) {
  return (
    <ModalShell open sheet onClose={onClose} title={`Apps for ${titleOf(group)}`} sub={APPS_NOTE} width={460}>
      <div className="perm-apps">
        {error && (
          <p role="alert" className="perm-error">
            <Icon name="error" size={16} /> {error}
          </p>
        )}
        {services.map((s) => {
          const on = groupSees(s, group.name, rules);
          return (
            <button data-changes type="button" role="switch" aria-checked={on} key={s.id} className="perm-app" aria-label={s.active ? s.name : `${s.name}, turned off`} onClick={() => onToggle(s.id, !on)}>
              <span aria-hidden>
                <ServiceLogo service={s} size={28} radius={7} />
              </span>
              <span className="perm-app-name">
                {s.name}
                {!s.active && <span className="perm-muted">Turned off</span>}
              </span>
              <span aria-hidden className="perm-switch" />
            </button>
          );
        })}
        {!services.length && <p className="perm-muted">There are no services yet.</p>}
      </div>
    </ModalShell>
  );
}

function AddGroupDialog({ error, onAdd, onClose }: { error: string | null; onAdd: (name: string) => Promise<boolean>; onClose: () => void }) {
  const [name, setName] = useState("");
  return (
    <ModalShell open sheet onClose={onClose} title="Add a group" width={460}>
      <form
        className="perm-apps"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await onAdd(name)) onClose();
        }}
      >
        <p className="perm-muted">
          A group’s name has to match the name in the OIDC groups claim exactly, including capitals. A name with spaces or commas only matches
          if your provider sends the groups as a list.
        </p>
        {error && (
          <p role="alert" className="perm-error">
            <Icon name="error" size={16} /> {error}
          </p>
        )}
        <input className="perm-field" autoFocus aria-label="New group name" placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} />
        <button data-changes type="submit" className="btn btn-primary">
          <Icon name="add" size={15} /> Add group
        </button>
      </form>
    </ModalShell>
  );
}

type OnLevel = (group: string, section: Section, level: Level) => void;

function Matrix({ data, onLevel, apps }: { data: PermissionsData; onLevel: OnLevel; apps: Apps }) {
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
          </tr>
        </thead>
        <tbody>
          {SECTIONS.map((section) => (
            <tr key={section}>
              <th scope="row">
                <SectionText section={section} />
              </th>
              {data.groups.map((g) => (
                <td key={g.name}>
                  <LevelChoice group={g} section={section} onChange={(level) => onLevel(g.name, section, level)} />
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <th scope="row">
              <span className="perm-section">Apps</span>
              <span className="perm-muted">The apps in their list. {APPS_NOTE}</span>
            </th>
            {data.groups.map((g) => (
              <td key={g.name}>
                <div className="perm-app-cell">
                  <AppLogos group={g} {...apps} />
                  <ChooseButton group={g} onChoose={apps.onChoose} />
                </div>
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function PhoneList({ data, onLevel, apps }: { data: PermissionsData; onLevel: OnLevel; apps: Apps }) {
  const [picked, setPicked] = useState<string | null>(null);
  const group = data.groups.find((g) => g.name === picked) ?? data.groups[0];
  if (!group) return <p className="perm-muted">There are no groups yet.</p>;
  const names = appsOf(apps.services, group.name, apps.rules).map((s) => s.name);
  return (
    <div className="perm-stack">
      <div role="radiogroup" aria-label="Group" className="perm-picker">
        {data.groups.map((g) => (
          <label key={g.name} className="perm-opt">
            <input type="radio" name="perm-group" value={g.name} checked={group.name === g.name} onChange={() => setPicked(g.name)} />
            <span>{titleOf(g)}</span>
          </label>
        ))}
      </div>
      <code className="perm-claim">{group.name}</code>
      <ul className="perm-list">
        <li className="perm-item">
          <div className="perm-row">
            <span className="perm-row-name">
              <span className="perm-section">Apps</span>
              <span className="perm-muted">{names.join(", ") || "No apps"}</span>
            </span>
            <ChooseButton group={group} onChoose={apps.onChoose} />
          </div>
          <span className="perm-muted">{APPS_NOTE}</span>
        </li>
        {SECTIONS.map((section) => (
          <li key={section} className="perm-item">
            <SectionText section={section} />
            <LevelChoice group={group} section={section} onChange={(level) => onLevel(group.name, section, level)} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A group an admin added, with its way out. */
function AddedGroup({ group, onRemove }: { group: PermissionGroup; onRemove: (name: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <li className="perm-row perm-added">
      <span className="perm-row-name">
        {titleOf(group)}
        <span className="perm-muted">{confirming ? "Its levels and apps are deleted." : "You added this group"}</span>
      </span>
      {confirming ? (
        <span className="perm-confirm">
          <button data-changes type="button" className="btn btn-danger" onClick={() => { setConfirming(false); onRemove(group.name); }}>
            Remove {group.name}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => setConfirming(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button type="button" className="btn btn-secondary" aria-label={`Remove group ${group.name}`} onClick={() => setConfirming(true)}>
          Remove
        </button>
      )}
    </li>
  );
}

/** An optimistic edit and how to take back just that edit. */
type Change = { apply: (d: PermissionsData) => PermissionsData; revert: (d: PermissionsData) => PermissionsData };

const withLevel = (d: PermissionsData, group: string, section: Section, level: Level): PermissionsData => ({
  ...d,
  groups: d.groups.map((g) => (g.name === group ? { ...g, levels: { ...g.levels, [section]: level } } : g)),
});

export function AdminPermissions({ isMobile, adding, onCloseAdd }: { isMobile: boolean; adding: boolean; onCloseAdd: () => void }) {
  const refresh = useRefresh();
  const patchData = usePatchData();
  const allServices = useSnapshot((s) => s.allServices);
  const visibility = useSnapshot((s) => s.visibility);
  const [choosing, setChoosing] = useState<string | null>(null);
  // Switches still being saved, by `serviceId` and group; they show ahead of what is stored.
  const [unsaved, setUnsaved] = useState<Record<string, VisibilityRow>>({});
  const latest = useRef<Record<string, number>>({});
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

  const toggleApp = async (serviceId: string, groupName: string, visible: boolean) => {
    const key = JSON.stringify([serviceId, groupName]);
    const turn = (latest.current[key] ?? 0) + 1;
    latest.current[key] = turn;
    const rule = { serviceId, groupName, visible };
    setError(null);
    setUnsaved((u) => ({ ...u, [key]: rule }));
    let saved = true;
    try {
      await setVisibility(serviceId, groupName, visible);
    } catch {
      saved = false;
    }
    // A later tap on the same switch decides what it shows, whichever save ends first.
    if (latest.current[key] !== turn) return;
    if (saved) patchData((s) => ({ ...s, visibility: withRule(s.visibility, rule) }));
    else setError("The change couldn't be saved. Try again.");
    setUnsaved(({ [key]: _done, ...rest }) => rest);
    refresh();
  };

  const rules = Object.values(unsaved).reduce(withRule, visibility);
  const apps: Apps = { services: allServices, rules, onChoose: (group) => { setError(null); setChoosing(group); } };
  const chosen = data?.groups.find((g) => g.name === choosing);
  const added = data?.groups.filter((g) => !g.builtin) ?? [];

  return (
    <div className={`perm-stack perm perm-page${isMobile ? " perm--phone" : ""}`}>
      {error && !chosen && !adding && (
        <p role="alert" className="perm-error">
          <Icon name="error" size={16} /> {error}
        </p>
      )}
      {loadFailed && (
        <p role="alert" className="perm-error">
          Couldn’t load permissions.{" "}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {!data ? (
        !loadFailed && <RowPlaceholders label="Loading permissions…" rows={5} tail={{ w: isMobile ? 120 : 320, h: 38, radius: 12 }} />
      ) : (
        <>
          {isMobile ? <PhoneList data={data} onLevel={onLevel} apps={apps} /> : <Matrix data={data} onLevel={onLevel} apps={apps} />}
          <div className="perm-foot">
            <label className="perm-row">
              <span className="perm-row-name">
                People in none of these groups
                <span className="perm-muted">For example someone who has just signed in</span>
              </span>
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
            {added.length > 0 && (
              <ul className="perm-list">
                {added.map((g) => (
                  <AddedGroup key={g.name} group={g} onRemove={(name) => void run(() => removeGroup(name))} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      {chosen && (
        <AppsDialog group={chosen} services={allServices} rules={rules} error={error} onToggle={(serviceId, visible) => void toggleApp(serviceId, chosen.name, visible)} onClose={() => { setChoosing(null); setError(null); }} />
      )}
      {adding && <AddGroupDialog error={error} onAdd={(name) => run(() => addGroup(name))} onClose={() => { setError(null); onCloseAdd(); }} />}
    </div>
  );
}
