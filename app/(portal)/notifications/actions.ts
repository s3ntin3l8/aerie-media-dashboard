"use server";
// ============================================================
// AERIE — a person's own notification settings (server actions)
// Everyone signed in, each only for themselves. Which kinds they may
// choose is checked here and again when sending (lib/notifications).
// Nothing here changes another service, so no runOperation().
// ============================================================
import { getSessionUser } from "@/lib/session";
import { env } from "@/lib/env";
import { logText } from "@/lib/logText";
import { allowedKinds, listDevices, releaseForeign, removeByEndpoint, removeDevice, saveDevice, setDeviceKinds, type Device } from "@/lib/notifications/devices";
import { EndpointError } from "@/lib/notifications/endpoint";
import type { NotificationKind } from "@/lib/notifications/kinds";
import { sendTest } from "@/lib/notifications/send";
import { vapidPublicKey } from "@/lib/notifications/vapid";
import type { AppUser } from "@/lib/types";

export type ActionResult = { ok: true; message?: string } | { ok: false; message: string };

export interface NotificationState {
  publicKey: string;
  kinds: NotificationKind[];
  devices: Device[];
  /** This instance sends nothing (the demo). */
  off: boolean;
}

const RETRY = "That didn't work. Please try again.";
const NO_DEVICE = "That device is no longer in your list.";

async function me(): Promise<AppUser> {
  const user = await getSessionUser();
  if (user.id === "anon") throw new Error("unauthorized");
  return user;
}

/** Technical reasons are for admins. */
function failure(user: AppUser, e: unknown): ActionResult {
  console.warn(`[notifications] ${logText(e)}`);
  return { ok: false, message: user.role === "admin" ? logText(e) : RETRY };
}

async function run(fn: (user: AppUser) => Promise<ActionResult>): Promise<ActionResult> {
  const user = await me();
  try {
    return await fn(user);
  } catch (e) {
    if (e instanceof EndpointError) {
      console.warn(`[notifications] subscription refused: ${e.message}`);
      return { ok: false, message: "This browser's notification service can't be used." };
    }
    return failure(user, e);
  }
}

/** Null when it can't be read. `endpoint` is this browser's, to mark its own entry. */
export async function getNotificationStateAction(endpoint: string | null): Promise<NotificationState | null> {
  const user = await me();
  try {
    const [publicKey, devices] = await Promise.all([vapidPublicKey(), listDevices(user.id, endpoint)]);
    return { publicKey, devices, kinds: allowedKinds(user.levels), off: env.pushOff };
  } catch (e) {
    failure(user, e);
    return null;
  }
}

export async function saveDeviceAction(input: { endpoint: string; keys: { p256dh: string; auth: string }; name: string }): Promise<ActionResult> {
  return run(async (user) => {
    await saveDevice(user.id, user.levels, input);
    return { ok: true };
  });
}

export async function removeDeviceAction(id: string): Promise<ActionResult> {
  return run(async (user) => ((await removeDevice(user.id, String(id))) ? { ok: true } : { ok: false, message: NO_DEVICE }));
}

/** Turning off and signing out: the browser names its own subscription. */
export async function removeEndpointAction(endpoint: string): Promise<ActionResult> {
  return run(async (user) => {
    await removeByEndpoint(user.id, String(endpoint));
    return { ok: true };
  });
}

/** True when this browser's subscription was someone else's and is now forgotten. */
export async function releaseForeignEndpointAction(endpoint: string): Promise<boolean> {
  const user = await me();
  return releaseForeign(user.id, String(endpoint));
}

export async function setKindsAction(id: string, kinds: NotificationKind[]): Promise<ActionResult> {
  return run(async (user) => ((await setDeviceKinds(user.id, user.levels, String(id), kinds)) ? { ok: true } : { ok: false, message: NO_DEVICE }));
}

export async function sendTestAction(id: string): Promise<ActionResult> {
  return run(async (user) => {
    const result = await sendTest(user.id, String(id));
    if (!result) return { ok: false, message: NO_DEVICE };
    if (result.skipped) return { ok: false, message: "This is a demo: it sends no notifications." };
    if (result.removed) return { ok: false, message: "This device is no longer registered. Turn notifications on again." };
    return result.sent ? { ok: true, message: "Test sent. It should arrive in a few seconds." } : { ok: false, message: "The test could not be sent. Please try again later." };
  });
}
