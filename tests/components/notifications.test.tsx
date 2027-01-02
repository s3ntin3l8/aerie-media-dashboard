// The Notifications page in each of its states, and this browser's subscription. The server
// actions are the network here; the browser's push objects are stand-ins.
import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  getNotificationStateAction: vi.fn(), saveDeviceAction: vi.fn(), removeDeviceAction: vi.fn(), removeEndpointAction: vi.fn(),
  releaseForeignEndpointAction: vi.fn(), setKindsAction: vi.fn(), sendTestAction: vi.fn(),
}));
vi.mock("@/app/(portal)/notifications/actions", () => actions);
const viewer = vi.hoisted(() => ({ levels: {} as Record<string, string> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels }) }));
const mobile = vi.hoisted(() => ({ value: false }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => mobile.value }));

import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { Notifications } from "@/components/views/Notifications";
import { deviceName, isInstalled, isIos, releaseForeignPush, stopPushOnThisDevice } from "@/components/notifications/pushClient";

const KEY = "BAEC";
const device = (over: object = {}) => ({ id: "d1", name: "Mac · Chrome", kinds: ["announcements"], createdAt: Date.UTC(2026, 0, 5), lastOkAt: null, current: true, ...over });
const state = (devices: object[] = []) => ({ publicKey: KEY, kinds: ["requests", "announcements"], devices, off: false });

let subscription: ReturnType<typeof makeSubscription> | null;
const makeSubscription = (key: ArrayBuffer | null = null) => ({
  endpoint: "https://push.example.com/a",
  options: { applicationServerKey: key },
  unsubscribe: vi.fn(async () => { subscription = null; return true; }),
  toJSON: () => ({ endpoint: "https://push.example.com/a", keys: { p256dh: "p", auth: "a" } }),
});
const pushManager = {
  getSubscription: vi.fn(async () => subscription),
  subscribe: vi.fn(async (options: { applicationServerKey: Uint8Array }) => (void options, (subscription = makeSubscription()))),
};
const requestPermission = vi.fn();

function browser({ permission = "default", ua = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0 Safari/537.36", push = true } = {}) {
  vi.unstubAllGlobals();
  const registration = { pushManager };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: vi.fn(), ready: Promise.resolve(registration), getRegistration: vi.fn(async () => registration) } });
  Object.defineProperty(navigator, "userAgent", { configurable: true, value: ua });
  if (push) vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { permission, requestPermission });
}
const view = (off = false) => render(<Notifications kinds={["requests", "announcements"]} off={off} />);
const turnOn = () => screen.findByRole("button", { name: "Turn on notifications" });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  subscription = null;
  mobile.value = false;
  viewer.levels = ADMIN_LEVELS;
  vi.clearAllMocks();
  requestPermission.mockResolvedValue("granted");
  actions.getNotificationStateAction.mockResolvedValue(state());
  actions.saveDeviceAction.mockResolvedValue({ ok: true });
  actions.removeEndpointAction.mockResolvedValue({ ok: true });
  browser();
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(navigator, "userAgent");
  Reflect.deleteProperty(navigator, "maxTouchPoints");
  Reflect.deleteProperty(navigator, "standalone");
});

describe("turning on", () => {
  it("asks only after the tap, subscribes and saves this device", async () => {
    view();
    await turnOn();
    expect(requestPermission).not.toHaveBeenCalled();
    actions.getNotificationStateAction.mockResolvedValue(state([device()]));
    click("Turn on notifications");
    expect(await screen.findByText("Notifications are on for this device.")).toBeInTheDocument();
    expect(Array.from(pushManager.subscribe.mock.calls[0][0].applicationServerKey)).toEqual([4, 1, 2]);
    expect(actions.saveDeviceAction).toHaveBeenCalledWith({ endpoint: "https://push.example.com/a", keys: { p256dh: "p", auth: "a" }, name: "Mac · Chrome" });
    expect(actions.getNotificationStateAction).toHaveBeenLastCalledWith("https://push.example.com/a");
    expect(screen.getByRole("heading", { name: "On for this device" })).toBeInTheDocument();
  });

  it("replaces a subscription made with another key, and keeps one made with this key", async () => {
    const stale = makeSubscription(new Uint8Array([9]).buffer);
    subscription = stale;
    view();
    fireEvent.click(await turnOn());
    await waitFor(() => expect(pushManager.subscribe).toHaveBeenCalled());
    expect(stale.unsubscribe).toHaveBeenCalled();
  });

  it("reuses a matching subscription", async () => {
    subscription = makeSubscription(new Uint8Array([4, 1, 2]).buffer);
    view();
    fireEvent.click(await turnOn());
    await waitFor(() => expect(actions.saveDeviceAction).toHaveBeenCalled());
    expect(pushManager.subscribe).not.toHaveBeenCalled();
  });

  it("drops the subscription again when it can't be saved", async () => {
    actions.saveDeviceAction.mockRejectedValue(new Error("down"));
    view();
    fireEvent.click(await turnOn());
    expect(await screen.findByText("That didn't work. Please try again.")).toBeInTheDocument();
    expect(subscription).toBeNull();
  });

  it("says why when subscribing fails", async () => {
    requestPermission.mockRejectedValue(new Error("boom"));
    view();
    fireEvent.click(await turnOn());
    expect(await screen.findByText("That didn't work. Please try again.")).toBeInTheDocument();
  });

  it("stays off when the question is dismissed, and explains a refusal", async () => {
    requestPermission.mockResolvedValue("default");
    view();
    fireEvent.click(await turnOn());
    expect(await screen.findByText("Notifications stay off until you allow them.")).toBeInTheDocument();
    requestPermission.mockImplementation(async () => {
      vi.stubGlobal("Notification", { permission: "denied", requestPermission });
      return "denied";
    });
    click("Turn on notifications");
    expect(await screen.findByRole("heading", { name: "Notifications are blocked on this device" })).toBeInTheDocument();
    expect(actions.saveDeviceAction).not.toHaveBeenCalled();
  });
});

describe("when on", () => {
  beforeEach(() => {
    subscription = makeSubscription();
    actions.getNotificationStateAction.mockResolvedValue(state([device()]));
    actions.setKindsAction.mockResolvedValue({ ok: true });
  });

  it("chooses kinds and sends a test", async () => {
    actions.sendTestAction.mockResolvedValue({ ok: true, message: "Test sent." });
    mobile.value = true;
    view();
    fireEvent.click(await screen.findByRole("checkbox", { name: "My requests and reports" }));
    await waitFor(() => expect(actions.setKindsAction).toHaveBeenCalledWith("d1", ["announcements", "requests"]));
    await waitFor(() => expect(screen.getByRole("group", { name: "Tell me about" })).toHaveAttribute("aria-busy", "false"));
    fireEvent.click(screen.getByRole("checkbox", { name: "Announcements" }));
    // A tap while that is being saved changes nothing.
    fireEvent.click(screen.getByRole("checkbox", { name: "My requests and reports" }));
    expect(actions.setKindsAction).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(actions.setKindsAction).toHaveBeenLastCalledWith("d1", []));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send a test" })).toBeEnabled());
    click("Send a test");
    expect(await screen.findByText("Test sent.")).toBeInTheDocument();
  });

  it("turns off: the browser and the server forget the device", async () => {
    const current = subscription!;
    view();
    await screen.findByRole("button", { name: "Turn off" });
    actions.getNotificationStateAction.mockResolvedValue(state());
    click("Turn off");
    expect(await screen.findByText("Notifications are off for this device.")).toBeInTheDocument();
    expect(current.unsubscribe).toHaveBeenCalled();
    expect(actions.removeEndpointAction).toHaveBeenCalledWith("https://push.example.com/a");
    expect(await turnOn()).toBeInTheDocument();
  });
});

describe("the other states", () => {
  it("lists other devices and removes one", async () => {
    actions.getNotificationStateAction.mockResolvedValue(state([device({ id: "d2", name: "iPhone", current: false })]));
    actions.removeDeviceAction.mockResolvedValue({ ok: false, message: "That device is no longer in your list." });
    view();
    fireEvent.click(await screen.findByRole("button", { name: "Remove iPhone, added 5 Jan 2026" }));
    expect(await screen.findByText("That device is no longer in your list.")).toBeInTheDocument();
    expect(actions.removeDeviceAction).toHaveBeenCalledWith("d2");
  });

  it("explains the home screen on an iPhone that hasn't installed Aerie", async () => {
    browser({ ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1", push: false });
    view();
    expect(await screen.findByRole("heading", { name: "Add Aerie to your home screen first" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn on notifications" })).not.toBeInTheDocument();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it("says where to change a refusal, on an installed iPhone too", async () => {
    browser({ permission: "denied" });
    const { unmount } = view();
    expect(await screen.findByText(/site settings/)).toBeInTheDocument();
    unmount();
    browser({ permission: "denied", ua: "Mozilla/5.0 (iPhone) Safari/604.1" });
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
    view();
    expect(await screen.findByText(/Settings app/)).toBeInTheDocument();
  });

  it("can still take off a device that was blocked since", async () => {
    browser({ permission: "denied" });
    subscription = makeSubscription();
    actions.getNotificationStateAction.mockResolvedValue(state([device()]));
    view();
    fireEvent.click(await screen.findByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(actions.removeEndpointAction).toHaveBeenCalledWith("https://push.example.com/a"));
  });

  it("says when the browser can't do it", async () => {
    browser({ push: false });
    view();
    expect(await screen.findByRole("heading", { name: "This browser can't show notifications" })).toBeInTheDocument();
  });

  it.each([null, "throws"])("says when the settings can't be read (%s)", async (how) => {
    if (how) actions.getNotificationStateAction.mockRejectedValue(new Error("x"));
    else actions.getNotificationStateAction.mockResolvedValue(null);
    view();
    expect(await screen.findByRole("alert")).toHaveTextContent("can't be read");
  });

  it("never touches the push service where the instance sends nothing", async () => {
    browser({ permission: "denied" });
    view(true);
    fireEvent.click(await turnOn());
    expect(await screen.findByText("This is a demo: it sends no notifications.")).toBeInTheDocument();
    expect(requestPermission).not.toHaveBeenCalled();
    expect(pushManager.getSubscription).not.toHaveBeenCalled();
  });
});

describe("this browser's subscription", () => {
  it("ends on sign-out, even when the server can't be reached", async () => {
    const current = (subscription = makeSubscription());
    actions.removeEndpointAction.mockRejectedValue(new Error("offline"));
    await stopPushOnThisDevice();
    expect(current.unsubscribe).toHaveBeenCalled();
  });

  it("doesn't hold up sign-out, and has nothing to do without a subscription or worker", async () => {
    await stopPushOnThisDevice();
    expect(actions.removeEndpointAction).not.toHaveBeenCalled();
    vi.useFakeTimers();
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: () => new Promise(() => {}) } });
    const done = stopPushOnThisDevice();
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, "serviceWorker");
    await stopPushOnThisDevice();
  });

  it("is ended when it was someone else's", async () => {
    const current = (subscription = makeSubscription());
    actions.releaseForeignEndpointAction.mockResolvedValue(false);
    await releaseForeignPush();
    expect(current.unsubscribe).not.toHaveBeenCalled();
    actions.releaseForeignEndpointAction.mockResolvedValue(true);
    await releaseForeignPush();
    expect(current.unsubscribe).toHaveBeenCalled();
    subscription = makeSubscription();
    actions.releaseForeignEndpointAction.mockRejectedValue(new Error("x"));
    await expect(releaseForeignPush()).resolves.toBeUndefined();
  });

  it.each([
    ["Mozilla/5.0 (iPad) Safari/604.1", 5, "iPad"],
    ["Mozilla/5.0 (Macintosh) Safari/604.1", 5, "iPad"],
    ["Mozilla/5.0 (iPhone) Safari/604.1", 5, "iPhone"],
    ["Mozilla/5.0 (Linux; Android 15) Chrome/130", 5, "Android · Chrome"],
    ["Mozilla/5.0 (Windows NT 10.0) Chrome/130 Edg/130", 0, "Windows · Edge"],
    ["Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0", 0, "Linux · Firefox"],
    ["Mozilla/5.0 (X11; CrOS) Chrome/130 OPR/1", 0, "Chromebook · Opera"],
    ["Mozilla/5.0 (Macintosh) Safari/605", 0, "Mac · Safari"],
    ["something", 0, "Device"],
  ])("names %s", (ua, touch, name) => {
    browser({ ua });
    Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: touch });
    expect(deviceName()).toBe(name);
  });

  it("knows an installed app", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(isInstalled()).toBe(true);
    expect(isIos()).toBe(false);
  });
});

it("lists only a friend's kinds in an admin's preview, and a change keeps the admin's others", async () => {
  subscription = makeSubscription();
  viewer.levels = { ...NO_LEVELS, requests: "write" };
  actions.getNotificationStateAction.mockResolvedValue(state([device({ kinds: ["system", "announcements"] })]));
  actions.setKindsAction.mockResolvedValue({ ok: true });
  browser({ permission: "granted" });
  render(<Notifications kinds={["requests", "announcements", "approvals", "system"]} off={false} />);
  const boxes = await screen.findAllByRole("checkbox");
  expect(boxes).toHaveLength(2);
  fireEvent.click(boxes[0]);
  await waitFor(() => expect(actions.setKindsAction).toHaveBeenCalledWith("d1", ["system", "announcements", "requests"]));
});
