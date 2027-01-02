#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createDemoActivity } from "./activity.mjs";
import { createDemoAdmin, warmEnrichment } from "./admin.mjs";
import { assertDemoEnv, assertPortsFree, assertStorageStatePath, demoEnv } from "./env.mjs";
import { startUpstream } from "./upstream.mjs";
import { aerieYaml } from "./config.mjs";
import { createDemoTraefik } from "./traefik.mjs";
import { createDemoClock, parseDemoNow } from "./clock.mjs";
import { createDemoDecisions } from "./decisions.mjs";
import { createDemoDismissed } from "./dismissed.mjs";
import { createDemoDiskHistory } from "./disks.mjs";
import { createDemoFollows } from "./follows.mjs";
import { createDemoLeaving } from "./leaving.mjs";
import { createDemoReplacements } from "./replacements.mjs";
import { createDemoFriend } from "./friend.mjs";
import { createDemoGroups } from "./groups.mjs";
import { switchDemoService } from "./jellyfin.mjs";
import { createDemoMembers } from "./members.mjs";
import { keepNextEnv, preparePreviewDist, previewPort } from "./preview.mjs";
import { FRIEND } from "./catalog.mjs";

/**
 * An isolated, throwaway Aerie instance: a fake upstream server with a fictional
 * media catalogue, a scratch SQLite database provisioned from a generated
 * `aerie.yaml`, and `next dev` pointed at both. Everything is torn down on stop.
 *
 *   make demo          # interactive: prints a URL and a throwaway login
 *   make screenshots   # renders the README set through visual-kit (visual/scenes.json)
 *   PORT=4000 node scripts/demo/instance.mjs --preview   # a branch preview (see ./preview.mjs)
 *
 * Aerie has no mock fallback (panels are empty until an upstream answers), so the
 * fake upstream stands in for Tautulli, Overseerr, Sonarr, Radarr, Gatus, Prometheus
 * and NZBGet. Isolation is enforced, not just documented (see ./env.mjs): a clean
 * env with no inherited secrets, all state under one mkdtemp dir, loopback-only
 * dedicated ports that must be free, and every service URL on loopback.
 *
 * Any startup failure runs the same teardown as a normal stop before the error
 * propagates. DEMO_HEALTH_TIMEOUT_MS (default 90000) bounds each readiness probe.
 */

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const BIN = (name) => path.join(REPO_ROOT, "node_modules", ".bin", name);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const preload = (file) => `--import ${pathToFileURL(path.join(SCRIPT_DIR, file)).href}`;

export const DEMO_WEB_PORT = process.env.DEMO_WEB_PORT ?? "3930";
export const DEMO_UPSTREAM_PORT = process.env.DEMO_UPSTREAM_PORT ?? "3931";

const DEFAULT_HEALTH_TIMEOUT_MS = 90_000;
// Signals this close together are one stop request delivered twice, not a second Ctrl-C.
const DOUBLE_SIGNAL_MS = 1_500;
// Node timers (and AbortSignal.timeout) overflow above this and fire at once.
const MAX_TIMER_MS = 2 ** 31 - 1;

/** DEMO_HEALTH_TIMEOUT_MS, validated: how long each readiness probe may take. */
export function healthTimeoutMs(value = process.env.DEMO_HEALTH_TIMEOUT_MS) {
  if (value === undefined || value === "") return DEFAULT_HEALTH_TIMEOUT_MS;
  const ms = Number(value);
  if (!Number.isSafeInteger(ms) || ms <= 0 || ms > MAX_TIMER_MS)
    throw new Error(
      `DEMO_HEALTH_TIMEOUT_MS must be a positive integer (ms) up to ${MAX_TIMER_MS}, got "${value}"`,
    );
  return ms;
}

/**
 * Own process group (`detached`) so stop() can kill everything a server forks
 * (next dev spawns workers); a plain child.kill() would leak them.
 */
function spawnServer(name, cmd, args, opts, quiet, onError) {
  const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"], detached: true, ...opts });
  // Without a listener a failed spawn (e.g. node_modules/.bin/next missing before `npm ci`) is an
  // unhandled `error` event that exits Node outside startDemo's try, leaving the scratch dir.
  child.on("error", (err) => onError?.(new Error(`${name} failed to start: ${err.message}`)));
  const out = (d) => !quiet && process.stdout.write(`[${name}] ${d}`);
  child.stdout.on("data", out);
  child.stderr.on("data", (d) => process.stderr.write(`[${name}] ${d}`));
  return child;
}

/** Parse `ps -A -o pid=,ppid=,pgid=` output; lines that are not three integers are skipped. */
export function parsePsRows(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(line);
    if (match) rows.push({ pid: Number(match[1]), ppid: Number(match[2]), pgid: Number(match[3]) });
  }
  return rows;
}

/**
 * The process groups that descend from the `roots` groups in a `ps` snapshot: the
 * groups of every process reachable via parent links from a member of a root group.
 * turbo runs each task (sh, then tsc) in a group of its own, so killing turbo's group
 * misses them. Only finds what is still linked: a task whose parent already exited
 * was reparented and is out of reach (on Linux the /proc HOME sweep covers that).
 * Never returns a root, the caller's own group (`self`'s), or a pgid <= 1:
 * `kill(-0)` would hit the caller's group and `kill(-1)` every process it may signal.
 */
export function descendantGroups(rows, roots, self = process.pid) {
  const rootSet = new Set(roots.filter((pgid) => pgid > 1));
  // pid 0 and init are never anyone's descendant, and a self-parented entry (the
  // kernel's pid 0, some kernel threads) would be its own child. Cycles beyond that
  // are cut by `seen` below: each pid is expanded at most once.
  rows = rows.filter((row) => row.pid > 1 && row.pid !== row.ppid);
  const children = new Map();
  for (const row of rows) {
    if (!children.has(row.ppid)) children.set(row.ppid, []);
    children.get(row.ppid).push(row);
  }
  const ownGroup = rows.find((row) => row.pid === self)?.pgid;
  const seen = new Set();
  const queue = rows.filter((row) => rootSet.has(row.pgid));
  const groups = new Set();
  while (queue.length > 0) {
    const row = queue.pop();
    if (seen.has(row.pid)) continue;
    seen.add(row.pid);
    if (row.pgid > 1 && !rootSet.has(row.pgid) && row.pgid !== ownGroup) groups.add(row.pgid);
    queue.push(...(children.get(row.pid) ?? []));
  }
  return [...groups];
}

/**
 * Descendant groups of `roots` from a live `ps` snapshot. Portable (macOS has no
 * /proc). Synchronous, since the second-Ctrl-C path runs in a signal handler. Fails
 * soft: without a usable `ps`, there is nothing extra to kill.
 */
export function snapshotDescendantGroups(roots) {
  try {
    const out = execFileSync("ps", ["-A", "-o", "pid=,ppid=,pgid="], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      // It runs inside the second-Ctrl-C handler, ahead of every SIGKILL: a wedged
      // ps must not hold those up for long. 1 s still leaves a loaded host room.
      timeout: 1_000,
    });
    return descendantGroups(parsePsRows(out), roots);
  } catch {
    return [];
  }
}

/**
 * Signal a whole process group. Refuses pgid <= 1 (and anything not a number):
 * `kill(-1)` reaches every process this user may signal, `kill(-0)` the caller's
 * own group, so the guard sits here rather than only in the callers.
 */
export const signalGroup = (pgid, sig) => {
  if (!(Number.isSafeInteger(pgid) && pgid > 1)) return false;
  try {
    process.kill(-pgid, sig);
    return true;
  } catch {
    return false; // Group already gone.
  }
};

/**
 * SIGKILL the given groups plus every group descending from them. The snapshot
 * comes first, while e.g. turbo is still alive and its tasks still list it as their
 * parent. Returns the descendant groups, so the caller can wait for them too.
 */
function hardKillTree(pgids) {
  const descendants = snapshotDescendantGroups(pgids);
  for (const pgid of pgids) signalGroup(pgid, "SIGKILL");
  for (const pgid of descendants) signalGroup(pgid, "SIGKILL");
  if (descendants.length > 0)
    console.log(`[demo] killed descendant process group(s) ${descendants.join(", ")}`);
  return descendants;
}

/**
 * SIGTERM the whole group, wait for it to go, SIGKILL whatever is left, together
 * with the groups it spawned (turbo's per-task groups), which the SIGTERM may not
 * have reached if turbo did not shut them down itself.
 */
async function killGroup(child, graceMs = 5_000) {
  if (!child) return;
  if (!signalGroup(child.pid, "SIGTERM")) return;
  // Done when the direct child has exited and no process in its group remains
  // (signal 0 only probes). next dev writes its config store on the way out.
  const alive = () => child.exitCode === null || signalGroup(child.pid, 0);
  const waitGone = async (ms, done) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline && !done()) await new Promise((r) => setTimeout(r, 100));
  };
  await waitGone(graceMs, () => !alive());
  if (!alive()) return;
  const descendants = hardKillTree([child.pid]);
  // Let the killed groups actually exit, so the scratch-dir delete does not race them.
  await waitGone(2_000, () => !alive() && !descendants.some((pgid) => signalGroup(pgid, 0)));
}

/**
 * Processes that escaped their process group but still run with this demo's
 * scratch HOME (unique per run), found via /proc on Linux. `next dev` spawns its
 * telemetry flush `detached` on exit, even with NEXT_TELEMETRY_DISABLED, and that
 * process recreates HOME/.config/nextjs-nodejs after the scratch dir is deleted.
 */
export function strayPids(home) {
  if (process.platform !== "linux") return [];
  const marker = `\0HOME=${home}\0`;
  const pids = [];
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry) || Number(entry) === process.pid) continue;
    try {
      if (`\0${readFileSync(`/proc/${entry}/environ`, "latin1")}`.includes(marker))
        pids.push(Number(entry));
    } catch {
      // Gone already, or not ours to read.
    }
  }
  return pids;
}


const signalPid = (pid, sig) => {
  try {
    process.kill(pid, sig);
    return true;
  } catch {
    return false; // Already gone.
  }
};

/** SIGTERM the strays, wait for them to go, SIGKILL whatever is left. */
async function killStrays(home, graceMs = 2_000) {
  const pids = strayPids(home);
  if (pids.length === 0) return;
  console.log(`[demo] stopping ${pids.length} process(es) left outside the server groups`);
  for (const pid of pids) signalPid(pid, "SIGTERM");
  const waitGone = async (ms) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline && pids.some((pid) => signalPid(pid, 0)))
      await new Promise((r) => setTimeout(r, 50));
  };
  await waitGone(graceMs);
  for (const pid of pids) signalPid(pid, "SIGKILL");
  await waitGone(1_000);
}

export async function waitForHttp(url, timeoutMs = DEFAULT_HEALTH_TIMEOUT_MS, signal) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeoutMs) {
    if (signal?.aborted) throw new Error(`Stopped waiting for ${url}`);
    try {
      // Bound each request too: a server that accepts but never answers would
      // otherwise hold the loop past the deadline (undici's own limit is 5 min).
      const remaining = Math.max(1, timeoutMs - (Date.now() - start));
      const timeout = AbortSignal.timeout(remaining);
      const res = await fetch(url, { signal: signal ? AbortSignal.any([timeout, signal]) : timeout });
      if (res.status < 500) return;
    } catch (err) {
      lastError = err;
    }
    const left = timeoutMs - (Date.now() - start);
    if (left > 0) await new Promise((r) => setTimeout(r, Math.min(500, left)));
  }
  throw new Error(`Timed out waiting for ${url}${lastError ? `: ${lastError}` : ""}`);
}

/** Start `next dev` against the scratch env and wait until it answers. */
async function bootDemo({ webPort, webEnv, quiet, timeoutMs, spawnServer, spawnFailed }) {
  console.log("[demo] starting web...");
  spawnServer(
    "web",
    BIN("next"),
    ["dev", "-p", webPort, "-H", "127.0.0.1"],
    { cwd: REPO_ROOT, env: webEnv },
    quiet,
  );
  // A server that never started fails the boot at once instead of after the readiness timeout.
  // The poll is cancelled then too, so no timer outlives the failure and holds the process open.
  const stopPolling = new AbortController();
  spawnFailed.catch(() => stopPolling.abort());
  await Promise.race([
    waitForHttp(`http://127.0.0.1:${webPort}/api/health`, timeoutMs, stopPolling.signal),
    spawnFailed,
  ]);
}

/**
 * Creates the admin, then warms the request-title cache (see warmEnrichment), so the ready line
 * means a complete first page load. `onSessionWritten` fires as soon as the session file exists
 * (see createDemoAdmin), so a failure after that point, such as the warm-up, still cleans it up.
 *
 * @param {Parameters<typeof createDemoAdmin>[0] & { timeoutMs: number, databaseUrl: string, onSessionWritten: () => void }} options
 */
async function signInDemoAdmin({ timeoutMs, onSessionWritten, databaseUrl, now, ...admin }) {
  console.log("[demo] creating the throwaway admin...");
  const state = await createDemoAdmin({ ...admin, onSessionWritten });
  await createDemoMembers({ databaseUrl });
  await createDemoActivity({ databaseUrl, now });
  await createDemoGroups({ databaseUrl });
  await createDemoDecisions({ databaseUrl, now });
  await createDemoFollows({ databaseUrl, now });
  await createDemoDiskHistory({ databaseUrl, now });
  await createDemoDismissed({ databaseUrl, now });
  await createDemoReplacements({ databaseUrl, now });
  await createDemoLeaving({ databaseUrl, now });
  await createDemoTraefik({ databaseUrl });
  console.log("[demo] warming the request-title cache...");
  await warmEnrichment({ webUrl: admin.webUrl, state, timeoutMs });
  return state;
}

let epipeGuarded = false;

/**
 * The reader of our stdout/stderr can go away while a server is still logging: the audit capture
 * closes its end of the pipe once it has seen the ready line and then stops the demo. A write to a
 * closed pipe emits EPIPE as an unhandled stream error, which would crash the teardown halfway
 * (leaving the scratch dir and next-server processes behind), so it is ignored; anything else is
 * rethrown as before.
 */
function ignoreClosedPipes() {
  if (epipeGuarded) return;
  epipeGuarded = true;
  for (const stream of [process.stdout, process.stderr])
    stream.on("error", (err) => {
      if (err.code !== "EPIPE") throw err;
    });
}

/**
 * Start the demo. The admin login is generated per run (throwaway credentials) and
 * created through the app's own first-run setup form (see ./admin.mjs), so nothing writes the
 * DB directly and nobody has to log in. The returned `storageState` is that signed-in session;
 * with `storageStatePath` (default: `$DEMO_STORAGE_STATE`) it is also written to disk for an
 * external browser driver (the audit capture) and removed again on stop.
 *
 * The session file is removed only when this run wrote it (and not under `keep`, where the
 * database it belongs to survives too): a caller's own state file is never deleted.
 *
 * `boot` replaces the spawn/wait sequence, `createAdmin: false` skips the sign-in and `signIn`
 * replaces it; tests use them to exercise startup and teardown without the real server.
 *
 * `preview` listens on `$PORT`, takes a free port for the fake upstream and adds the friend account
 * (see ./preview.mjs and ./friend.mjs).
 *
 * @param {{
 *   quiet?: boolean,
 *   keep?: boolean,
 *   preview?: boolean,
 *   createAdmin?: boolean,
 *   signIn?: typeof signInDemoAdmin,
 *   storageStatePath?: string,
 *   demoNow?: string,
 *   boot?: (ctx: {
 *     spawnServer: (name: string, cmd: string, args: string[], opts: object, quiet: boolean) => unknown,
 *     spawnFailed: Promise<never>,
 *   } & Record<string, unknown>) => Promise<void>,
 * }} [options]
 */
export async function startDemo({
  quiet = false,
  keep = false,
  preview = false,
  createAdmin = true,
  signIn = signInDemoAdmin,
  storageStatePath = process.env.DEMO_STORAGE_STATE ? path.resolve(process.env.DEMO_STORAGE_STATE) : undefined,
  demoNow = process.env.DEMO_NOW,
  boot,
} = {}) {
  ignoreClosedPipes();
  // Refused before anything is created, like a bad DEMO_HEALTH_TIMEOUT_MS.
  const anchor = parseDemoNow(demoNow);
  // Refused before anything is created: nothing to tear down yet.
  if (storageStatePath) assertStorageStatePath(storageStatePath);
  const timeoutMs = healthTimeoutMs();
  const webPort = preview ? previewPort(process.env.PORT) : DEMO_WEB_PORT;
  await assertPortsFree(preview ? [webPort] : [webPort, DEMO_UPSTREAM_PORT]);

  // The real moment DEMO_NOW stands for; the Next server and the fake upstream both count from it. The
  // upstream stays frozen until a capture asks for `live` (see ./clock.mjs).
  const clockBase = Date.now();
  const demoClock = anchor === null ? null : createDemoClock(anchor);
  const demoDir = await mkdtemp(path.join(tmpdir(), "aerie-demo-"));
  const webUrl = `http://127.0.0.1:${webPort}`;
  /** Known once the fake upstream listens: a preview lets it pick a free port. */
  let upstreamUrl;
  /** The signed-in session, set once the admin exists. */
  let storageState;
  /** Whether this run wrote the session file (so it, and only it, may delete it). */
  let wroteState = false;
  const login = {
    name: "Demo Admin",
    email: "demo@aerie.invalid",
    password: randomBytes(12).toString("base64url"),
  };
  /** The member account; only a preview has one, so the screens of `make demo` stay as they are. */
  const friend =
    preview && createAdmin
      ? { name: FRIEND.name, email: FRIEND.email, password: randomBytes(12).toString("base64url") }
      : undefined;
  /** The preview's own Next build directory and tsconfig, removed with the rest. */
  let buildFiles = [];
  /** Undoes what a preview's `next dev` does to next-env.d.ts. */
  let restoreNextEnv = () => {};

  /** Every server process group started so far; teardown kills them all. */
  const children = [];
  let upstream;
  const home = path.join(demoDir, "home");
  let stopping;
  const teardown = async () => {
    // Wait for every process to exit first: dying next dev workers otherwise
    // recreate files under the scratch HOME after it was deleted.
    await Promise.all(children.map((child) => killGroup(child)));
    await upstream?.close();
    // A session for a database that is about to be deleted; don't leave it lying around. Only
    // ours, and not under `keep`, where the database survives and the session still works.
    if (wroteState && !keep) await rm(storageStatePath, { force: true });
    // Then anything they spawned outside their groups (Next's telemetry flush).
    await killStrays(home);
    process.off("SIGINT", onSignal);
    process.off("SIGTERM", onSignal);
    process.off("SIGHUP", onSignal);
    if (keep) return console.log(`[demo] kept ${demoDir}`);
    restoreNextEnv();
    for (const file of buildFiles) await rm(file, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    // Next's server worker can still write its config store under HOME just after
    // it is signalled, so delete until the directory stays gone.
    for (let attempt = 0; attempt < 5; attempt++) {
      await rm(demoDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(
        (err) => console.warn(`[demo] cleanup attempt failed: ${err}`),
      );
      await new Promise((r) => setTimeout(r, 1_000));
      if (!existsSync(demoDir)) return;
    }
    console.warn(`[demo] could not fully remove ${demoDir}`);
  };
  const stop = () => (stopping ??= teardown());
  // Installed before anything is spawned: the server runs in its own process group,
  // out of reach of the terminal's Ctrl-C, so without this a Ctrl-C during boot
  // would orphan it. A second Ctrl-C during the grace period SIGKILLs the groups.
  //
  // One stop request can arrive twice at once: signalling the whole process group (the audit
  // capture's way) reaches this process directly and again through `make`, which forwards it. That
  // is not a second Ctrl-C, so a repeat within DOUBLE_SIGNAL_MS of the first is ignored.
  let firstSignalAt = 0;
  function onSignal() {
    if (!firstSignalAt) firstSignalAt = Date.now();
    else if (Date.now() - firstSignalAt < DOUBLE_SIGNAL_MS) return;
    if (stopping) {
      const targets = [...children.map((child) => child.pid), ...hardKillTree(children.map((c) => c.pid))];
      const deadline = Date.now() + 2_000;
      let attempts = 0;
      const finish = () => {
        if (targets.some((pgid) => signalGroup(pgid, 0)) && Date.now() < deadline)
          return setTimeout(finish, 50);
        if (keep) process.exit(130);
        // A dying worker can recreate files just after the delete, so repeat it.
        for (const pid of strayPids(home)) signalPid(pid, "SIGKILL");
        rmSync(demoDir, { recursive: true, force: true });
        restoreNextEnv();
        for (const file of buildFiles) rmSync(file, { recursive: true, force: true });
        if (wroteState) rmSync(storageStatePath, { force: true });
        if (++attempts < 5)
          return setTimeout(() => (existsSync(demoDir) ? finish() : process.exit(130)), 500);
        if (existsSync(demoDir)) console.warn(`[demo] hard stop: remove ${demoDir} by hand`);
        process.exit(130);
      };
      return finish();
    }
    stop().then(() => process.exit(0));
  }
  process.on("SIGINT", onSignal);
  process.on("SIGTERM", onSignal);
  // A preview's terminal is closed by its host, which hangs up rather than terminates.
  if (preview) process.on("SIGHUP", onSignal);

  /** Rejects when a server fails to spawn; the catch below then runs the normal teardown. */
  let failSpawn;
  const spawnFailed = new Promise((_, reject) => (failSpawn = reject));
  spawnFailed.catch(() => {}); // Observed by boot via race; never an unhandled rejection.

  /** spawnServer that registers the group for teardown; refuses once stopping. */
  const startServer = (name, cmd, args, opts, quiet) => {
    if (stopping) throw new Error("demo is stopping; not starting more servers");
    const child = spawnServer(name, cmd, args, opts, quiet, failSpawn);
    children.push(child);
    return child;
  };

  // Everything from here on runs under the same teardown as a normal stop, so a
  // failure at any step (env guard, upstream, boot, readiness) leaves no scratch
  // dir or process group behind.
  try {
    console.log(`[demo] scratch dir ${demoDir}`);
    if (anchor !== null) console.log(`[demo] clock fixed at ${new Date(anchor).toISOString()}`);
    for (const dir of ["home", "tmp"]) await mkdir(path.join(demoDir, dir), { recursive: true });

    upstream = await startUpstream({
      port: preview ? 0 : Number(DEMO_UPSTREAM_PORT),
      ...(demoClock && { clock: demoClock.now, control: demoClock, appClock: () => anchor + (Date.now() - clockBase) }),
      // For a capture only, as the clock: see visual/hooks.mjs.
      ...(demoClock && { switchService: (id, on) => switchDemoService({ databaseUrl: `file:${path.join(demoDir, "aerie.db")}`, id, on }) }),
    });
    upstreamUrl = upstream.url;
    if (preview) {
      restoreNextEnv = keepNextEnv(REPO_ROOT, webPort);
      buildFiles = await preparePreviewDist(REPO_ROOT, webPort);
    }

    const configFile = path.join(demoDir, "aerie.yaml");
    await writeFile(configFile, aerieYaml(upstreamUrl));
    const webEnv = demoEnv(demoDir, {
      NODE_ENV: "development",
      // The server renders the greeting ("Good morning", the date) in its own timezone.
      TZ: "UTC",
      DATABASE_URL: `file:${path.join(demoDir, "aerie.db")}`,
      AERIE_CONFIG_FILE: configFile,
      ENCRYPTION_KEY: randomBytes(32).toString("base64"),
      AUTH_SECRET: randomBytes(32).toString("base64url"),
      // Blank = credentials mode (no identity provider is contacted).
      OIDC_ISSUER: "",
      OIDC_CLIENT_ID: "",
      OIDC_CLIENT_SECRET: "",
      PORT: webPort,
      // Notifications: the demo never contacts a push service (lib/notifications/push.ts).
      AERIE_PUSH_OFF: "1",
      // next.config.ts: allow the preview proxy's host name, in this dev server only.
      ...(preview && { AERIE_DEMO_PREVIEW: webPort }),
      // The login page's one-click buttons (lib/auth/demoPreview.ts); only a preview has a friend.
      ...(friend && {
        AERIE_DEMO_ADMIN_EMAIL: login.email,
        AERIE_DEMO_ADMIN_PASSWORD: login.password,
        AERIE_DEMO_FRIEND_EMAIL: friend.email,
        AERIE_DEMO_FRIEND_PASSWORD: friend.password,
      }),
      // Overseerr posters: see fetch-hook.mjs.
      DEMO_UPSTREAM_URL: upstreamUrl,
      // The preloads reach `next dev`'s worker processes too. freeze-time moves the server's clock to DEMO_NOW.
      NODE_OPTIONS: [preload("fetch-hook.mjs"), ...(anchor === null ? [] : [preload("freeze-time.mjs")])].join(" "),
      ...(anchor === null
        ? {}
        : {
            DEMO_NOW: demoNow,
            DEMO_CLOCK_BASE: String(clockBase),
            // The session cookie's expiry is the server's (fixed) clock plus this. A browser judges it
            // by the real clock, so it has to reach past the distance between the two, or the cookie is
            // already expired when it is set.
            AUTH_SESSION_MAX_AGE: String(Math.max(0, Math.ceil((clockBase - anchor) / 1000)) + 7 * 86_400),
          }),
    });
    assertDemoEnv(webEnv, demoDir, { cwd: REPO_ROOT });

    await (boot ?? bootDemo)({
      demoDir,
      webPort,
      webEnv,
      quiet,
      timeoutMs,
      spawnServer: startServer,
      spawnFailed,
      stop,
    });
    if (createAdmin) {
      if (storageStatePath) await mkdir(path.dirname(storageStatePath), { recursive: true });
      storageState = await signIn({
        webUrl,
        login,
        storageStatePath,
        timeoutMs,
        databaseUrl: webEnv.DATABASE_URL,
        now: anchor ?? clockBase,
        onSessionWritten: () => (wroteState = Boolean(storageStatePath)),
      });
    }
    if (friend) await createDemoFriend({ databaseUrl: webEnv.DATABASE_URL, login: friend });
  } catch (err) {
    // A stop (Ctrl-C/SIGTERM) mid-boot fails the step it killed; that is no startup failure.
    if (!stopping) console.error(`[demo] startup failed, tearing down: ${err?.message ?? err}`);
    await stop();
    throw err;
  }

  return { webUrl, upstreamUrl, demoDir, login, friend, storageState, storageStatePath, stop };
}

const invokedDirectly = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;
if (invokedDirectly) {
  const keep = process.argv.includes("--keep");
  const preview = process.argv.includes("--preview");
  let demo;
  try {
    demo = await startDemo({ keep, preview });
    if (preview) {
      // A preview is opened from another machine, so both logins are printed; they are throwaway and
      // open nothing but this instance's invented data.
      console.log(`
[demo] Aerie demo is up: ${demo.webUrl}
[demo] Ctrl-C stops it and deletes all demo data.
DEMO_READY url=${demo.webUrl}
[demo] admin   ${demo.login.email}  password ${demo.login.password}
[demo] friend  ${demo.friend.email}  password ${demo.friend.password}`);
    } else {
      // The throwaway login goes to a private file in the scratch dir (deleted on exit) rather
      // than to the terminal. The admin already exists and a session is stored for a driver; the
      // file is for a human who wants to sign in to the credentials form in their own browser.
      const loginFile = path.join(demo.demoDir, "login.txt");
      await writeFile(loginFile, `email    ${demo.login.email}\npassword ${demo.login.password}\n`, {
        mode: 0o600,
      });
      console.log(`
[demo] Aerie demo is up: ${demo.webUrl}
[demo] Admin already created; sign in with the throwaway login in ${loginFile}
[demo] Ctrl-C stops it and deletes all demo data.
DEMO_READY url=${demo.webUrl}`);
    }
  } catch (err) {
    console.error(`[demo] ${err?.stack ?? err}`);
    await demo?.stop();
    process.exit(1);
  }
}
