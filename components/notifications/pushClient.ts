"use client";
// ============================================================
// AERIE — this browser's push subscription
// `stopPushOnThisDevice()` is the one thing to call when a person
// leaves (sign-out, or "turn off"). The server actions are loaded only
// when there is a subscription, so the shell doesn't carry them.
// ============================================================

import { swUrl } from "@/lib/offline/swUrl";

/** Sign-out must not hang on an unreachable server. */
const LEAVE_TIMEOUT_MS = 4000;

const actions = () => import("@/app/(portal)/notifications/actions");

export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function isIos(): boolean {
  // An iPad says it is a Mac; only a touch screen tells them apart.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

export function isInstalled(): boolean {
  return (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

/** A name a person recognises in their list of devices. */
export function deviceName(): string {
  const ua = navigator.userAgent;
  if (/iPad/.test(ua) || (isIos() && /Macintosh/.test(ua))) return "iPad";
  if (/iPhone|iPod/.test(ua)) return "iPhone";
  const system = /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return browser ? `${system} · ${browser}` : system;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

const fromBase64Url = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => {
  if (!a) return true; // the browser doesn't say
  const bytes = new Uint8Array(a);
  return bytes.length === b.length && bytes.every((v, i) => v === b[i]);
};

/** Subscribes with the server's key, replacing a subscription made with another one. */
export async function subscribeThisDevice(publicKey: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register(swUrl(), { updateViaCache: "none" });
  const registration = await navigator.serviceWorker.ready;
  const key = fromBase64Url(publicKey);
  const old = await registration.pushManager.getSubscription();
  if (old && sameKey(old.options?.applicationServerKey, key)) return old;
  await old?.unsubscribe();
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** Messages stop on this device: the browser drops the subscription and the server its entry. Never throws. */
export async function stopPushOnThisDevice(): Promise<void> {
  const stop = async () => {
    const subscription = await currentSubscription();
    if (!subscription) return;
    // Both at once: unsubscribing alone already ends delivery, even when the server can't be reached.
    await Promise.allSettled([subscription.unsubscribe(), actions().then((a) => a.removeEndpointAction(subscription.endpoint))]);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([stop().catch(() => {}), new Promise<void>((resolve) => (timer = setTimeout(resolve, LEAVE_TIMEOUT_MS)))]);
  clearTimeout(timer);
}

/** After a sign-in: a subscription left by someone else in this browser is ended. Never throws. */
export async function releaseForeignPush(): Promise<void> {
  try {
    const subscription = await currentSubscription();
    if (subscription && (await (await actions()).releaseForeignEndpointAction(subscription.endpoint))) await subscription.unsubscribe();
  } catch {
    // Tried again on the next visit.
  }
}
