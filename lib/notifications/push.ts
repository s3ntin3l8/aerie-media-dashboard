// ============================================================
// AERIE — one push message to one device (server-only)
// web-push builds the request (encryption, VAPID header); it is sent
// here, because web-push's own sender resolves the name again and has
// no overall time limit. https.request follows no redirects.
// ============================================================
import "server-only";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { generateRequestDetails } from "web-push";
import { env } from "@/lib/env";
import { logText } from "@/lib/logText";
import { checkEndpoint, type CheckedEndpoint } from "@/lib/notifications/endpoint";
import type { NotificationKind } from "@/lib/notifications/kinds";

export const SEND_TIMEOUT_MS = 10_000;
/** How long a push service keeps a message for a device that is off. */
const TTL_SECONDS = 24 * 60 * 60;

export interface PushPayload {
  title: string;
  body: string;
  kind: NotificationKind;
  /** A path inside Aerie. */
  url: string;
}

export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** `gone`: the push service no longer knows the device. `off`: this instance sends nothing (the demo). */
export type PushOutcome = "sent" | "gone" | "failed" | "off";

function post({ url, address, family }: CheckedEndpoint, headers: Record<string, string | number>, body: Buffer, signal: AbortSignal): Promise<number> {
  // Connect to the address that was checked, whatever the name answers now.
  const pinned: LookupFunction = (_host, options, callback) => {
    if (options.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };
  return new Promise((resolve, reject) => {
    const req = request(
      { method: "POST", hostname: url.hostname, port: 443, path: url.pathname + url.search, headers, lookup: pinned, agent: false, signal },
      (res) => {
        resolve(res.statusCode ?? 0);
        res.destroy(); // the answer's body is of no interest
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

export async function sendPush(target: PushTarget, payload: PushPayload, vapid: { publicKey: string; privateKey: string }): Promise<PushOutcome> {
  if (env.pushOff) return "off";
  const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);
  try {
    const checked = await Promise.race([
      checkEndpoint(target.endpoint),
      new Promise<never>((_resolve, reject) => signal.addEventListener("abort", () => reject(new Error("timed out")))),
    ]);
    const details = generateRequestDetails(target, JSON.stringify(payload), {
      TTL: TTL_SECONDS,
      // Push services want a contact address for the sender: the portal's own.
      vapidDetails: { subject: env.portalUrl.startsWith("https://") ? env.portalUrl : "mailto:admin@example.com", ...vapid },
    });
    const status = await post(checked, details.headers, details.body, signal);
    if (status >= 200 && status < 300) return "sent";
    if (status === 404 || status === 410) return "gone";
    console.warn(`[notifications] a push service answered ${status}`);
  } catch (e) {
    // Node's network errors can name the host: that is part of the endpoint.
    const code = (e as NodeJS.ErrnoException).code;
    const host = URL.canParse(target.endpoint) ? new URL(target.endpoint).hostname : "";
    // A timeout is a DOMException, whose `code` is a number that says nothing.
    const text = typeof code === "string" ? code : logText(e);
    console.warn(`[notifications] sending failed: ${host ? text.replaceAll(host, "<push service>") : text}`);
  }
  return "failed";
}
