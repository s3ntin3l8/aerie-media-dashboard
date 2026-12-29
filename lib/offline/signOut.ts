// ============================================================
// AERIE — sign-out that also works without a connection
// The device's data goes at once. The session can only end on the
// server, so without a connection the call waits for it to return
// (or for the next visit: OfflineSupport completes it).
// ============================================================
import { forget, pendingSignOut, setPendingSignOut } from "@/lib/offline/store";

/** Deletes what the device keeps, and notes that `userId` is leaving. Synchronous. */
export function leaveDevice(userId: string): void {
  forget();
  setPendingSignOut(userId);
}

/** Calls the server's sign-out; if it doesn't get through, again when the connection is back. */
export async function endSession(action: () => Promise<unknown>): Promise<void> {
  try {
    await action();
  } catch {
    // Also reached by the action's own redirect in some versions; the sign-in page clears the
    // note, and then this does nothing.
    window.addEventListener("online", () => {
      if (pendingSignOut()) void endSession(action);
    }, { once: true });
  }
}
