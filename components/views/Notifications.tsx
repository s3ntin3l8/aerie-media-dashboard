"use client";
// ============================================================
// AERIE — Notifications, one view for desktop and phone
// Turn them on for this device, choose the kinds, send a test, and
// remove other devices. The browser is asked only after a tap.
// ============================================================
import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Icon } from "@/components/primitives";
import { useIsMobile } from "@/components/mobile/useIsMobile";
import { currentSubscription, deviceName, isInstalled, isIos, pushSupported, stopPushOnThisDevice, subscribeThisDevice } from "@/components/notifications/pushClient";
import {
  getNotificationStateAction,
  removeDeviceAction,
  saveDeviceAction,
  sendTestAction,
  setKindsAction,
  type ActionResult,
  type NotificationState,
} from "@/app/(portal)/notifications/actions";
import { usePortal } from "@/components/portal/PortalProvider";
import { KIND_INFO, mayGetKind, type NotificationKind } from "@/lib/notifications/kinds";
import { BusyButton } from "@/components/BusyButton";
import { PILL, RowPlaceholders } from "@/components/Placeholders";

/** What this browser allows. `ready` covers "not asked yet" and "allowed". */
type Browser = "checking" | "ready" | "install" | "unsupported" | "denied";

function detect(): Browser {
  if (isIos() && !isInstalled()) return "install";
  if (!pushSupported()) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "ready";
}

/** The browser reports no changes of its own: it is read again on each render. */
const noSubscription = () => () => {};

/** The person's settings as the server has them, or null when they can't be read. */
async function read(off: boolean): Promise<NotificationState | null> {
  try {
    // An instance that sends nothing never touches the browser's push service.
    const subscription = off ? null : await currentSubscription().catch(() => null);
    return await getNotificationStateAction(subscription?.endpoint ?? null);
  } catch {
    return null;
  }
}

const failed: ActionResult = { ok: false, message: "That didn't work. Please try again." };

const date = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function Card({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <section className="aerie-notify-card">
      <span className="aerie-notify-mark" aria-hidden="true"><Icon name={icon} size={24} /></span>
      <div>
        <h2>{title}</h2>
        {children}
      </div>
    </section>
  );
}

export function Notifications({ kinds, off }: { kinds: NotificationKind[]; off: boolean }) {
  const phone = useIsMobile();
  // `kinds` comes with the page, for the real person: an admin's preview lists a friend's only.
  const { levels } = usePortal();
  // "checking" on the server and while hydrating, which know nothing of this browser.
  const browser = useSyncExternalStore<Browser>(noSubscription, () => (off ? "ready" : detect()), () => "checking");
  const [state, setState] = useState<NotificationState | null>(null);
  const [unreadable, setUnreadable] = useState(false);
  // The button or box whose change is being saved.
  const [doing, setDoing] = useState<string | null>(null);
  const busy = doing !== null;
  const [result, setResult] = useState<ActionResult | null>(null);

  const show = useCallback((next: NotificationState | null) => {
    if (next) setState(next);
    setUnreadable(!next);
  }, []);

  useEffect(() => {
    void read(off).then(show);
  }, [off, show]);

  const current = state?.devices.find((d) => d.current);
  const others = state?.devices.filter((d) => !d.current) ?? [];
  // A subscription the person has since blocked in the browser no longer delivers.
  const on = Boolean(current) && browser === "ready";

  async function act(what: string, fn: () => Promise<ActionResult>) {
    setDoing(what);
    setResult(null);
    try {
      setResult(await fn());
    } catch {
      setResult(failed);
    }
    show(await read(off));
    setDoing(null);
  }

  const turnOn = () =>
    act("on", async () => {
      if (off) return { ok: false, message: "This is a demo: it sends no notifications." };
      // First, while the tap still counts.
      const permission = await Notification.requestPermission();
      // A refusal shows by itself: the new result renders, and the browser is read again.
      if (permission !== "granted") {
        return permission === "denied" ? { ok: true } : { ok: false, message: "Notifications stay off until you allow them." };
      }
      const subscription = await subscribeThisDevice(state!.publicKey);
      const { endpoint, keys } = subscription.toJSON();
      const saved = await saveDeviceAction({ endpoint: endpoint!, keys: { p256dh: keys!.p256dh!, auth: keys!.auth! }, name: deviceName() }).catch(() => failed);
      if (!saved.ok) await subscription.unsubscribe();
      return saved.ok ? { ok: true, message: "Notifications are on for this device." } : saved;
    });

  const turnOff = () =>
    act("off", async () => {
      await stopPushOnThisDevice();
      return { ok: true, message: "Notifications are off for this device." };
    });

  // The boxes stay enabled while saving (disabling would drop keyboard focus); a second tap waits.
  const toggle = (kind: NotificationKind, checked: boolean) => {
    if (busy) return;
    const next = checked ? [...current!.kinds, kind] : current!.kinds.filter((k) => k !== kind);
    setState((s) => s && { ...s, devices: s.devices.map((d) => (d.current ? { ...d, kinds: next } : d)) });
    void act("kinds", () => setKindsAction(current!.id, next));
  };

  return (
    <div className="aerie-notify custom-scrollbar" data-phone={phone || undefined}>
      <header>
        <h1>Notifications</h1>
        <p>Hear from Aerie on this device, even when it is closed.</p>
      </header>

      {browser === "install" && (
        <Card icon="add_to_home_screen" title="Add Aerie to your home screen first">
          <p>On an iPhone or iPad, notifications only work from the home screen:</p>
          <ol>
            <li>Open Aerie in Safari and tap the Share button.</li>
            <li>Choose “Add to Home Screen”.</li>
            <li>Open Aerie from its new icon and come back to this page.</li>
          </ol>
        </Card>
      )}
      {browser === "unsupported" && (
        <Card icon="notifications_off" title="This browser can't show notifications">
          <p>Try another browser, or update this one.</p>
        </Card>
      )}
      {browser === "denied" && (
        <Card icon="notifications_off" title="Notifications are blocked on this device">
          <p>
            {isIos()
              ? "Open the Settings app, choose Notifications, then Aerie, and allow them. Then come back here."
              : "Open your browser's site settings (the icon next to the address), allow notifications for this site, then reload the page."}
          </p>
        </Card>
      )}
      {browser === "ready" && !on && state && (
        <Card icon="notifications" title="Turn them on for this device">
          <p>Your browser will ask you to allow notifications.</p>
          <BusyButton className="btn btn-primary" busy={doing === "on"} busyText="Turning on" disabled={busy} onClick={turnOn}>
            Turn on notifications
          </BusyButton>
        </Card>
      )}
      {on && current && (
        <Card icon="notifications_active" title="On for this device">
          <fieldset aria-busy={busy}>
            <legend>Tell me about</legend>
            {kinds.filter((kind) => mayGetKind(levels, kind)).map((kind) => (
              <label key={kind}>
                <input data-changes type="checkbox" checked={current.kinds.includes(kind)} onChange={(e) => toggle(kind, e.target.checked)} />
                <span>{KIND_INFO[kind].label}</span>
              </label>
            ))}
          </fieldset>
          <div className="aerie-notify-actions">
            <BusyButton className="btn btn-primary" busy={doing === "test"} busyText="Sending" disabled={busy} onClick={() => act("test", () => sendTestAction(current.id))}>
              Send a test
            </BusyButton>
            <BusyButton className="btn btn-secondary" busy={doing === "off"} busyText="Turning off" disabled={busy} onClick={turnOff}>
              Turn off
            </BusyButton>
          </div>
        </Card>
      )}

      {!state && !unreadable && (browser === "ready" || browser === "checking") && (
        <RowPlaceholders label="Loading your notification settings…" rows={2} art={{ w: 48, h: 48, radius: 12 }} tail={PILL} />
      )}

      {/* Blocked or unsupported since it was turned on: the device can still be taken off the list. */}
      {current && !on && browser !== "checking" && (
        <Card icon="notifications_paused" title="This device is still on your list">
          <p>Nothing can arrive here at the moment.</p>
          <BusyButton className="btn btn-secondary" busy={doing === "off"} busyText="Turning off" disabled={busy} onClick={turnOff}>
            Turn off
          </BusyButton>
        </Card>
      )}

      <p className="aerie-notify-result" role="status" data-tone={result && !result.ok ? "bad" : undefined}>
        {result?.message}
      </p>
      {unreadable && <p className="aerie-notify-result" role="alert" data-tone="bad">Your notification settings can&apos;t be read right now. Please try again later.</p>}

      {others.length > 0 && (
        <section aria-labelledby="notify-others">
          <h2 id="notify-others">Your other devices</h2>
          <ul>
            {others.map((d) => (
              <li key={d.id}>
                <div>
                  <strong>{d.name}</strong>
                  <span>Added {date(d.createdAt)}</span>
                </div>
                <BusyButton className="btn btn-secondary" busy={doing === `remove ${d.id}`} busyText="Removing" disabled={busy} aria-label={`Remove ${d.name}, added ${date(d.createdAt)}`} onClick={() => act(`remove ${d.id}`, () => removeDeviceAction(d.id))}>
                  Remove
                </BusyButton>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
