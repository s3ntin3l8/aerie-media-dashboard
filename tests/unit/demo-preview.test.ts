// The demo's branch preview: its port, the friend account, and that the relaxed origin checks
// exist in that dev server only.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from "next/constants";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { verifyPassword } from "@/lib/auth/password";
import * as schema from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import config from "@/next.config";
import { createDemoFriend, demoPasswordHash } from "../../scripts/demo/friend.mjs";
import { keepNextEnv, preparePreviewDist, previewDistDir, previewPort, previewTsconfig } from "../../scripts/demo/preview.mjs";

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "aerie-preview-test-"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("previewPort", () => {
  it("takes a port number", () => expect(previewPort("4711")).toBe("4711"));
  it.each([undefined, "", "web", "0", "70000", "3000.5"])("stops with a clear message on %j", (value) =>
    expect(() => previewPort(value)).toThrow(/--preview needs PORT/),
  );
});

describe("preview build directory", () => {
  it("is one per port, with a tsconfig of its own for Next to edit", async () => {
    const files = await preparePreviewDist(dir, "4000");
    expect(files).toEqual([path.join(dir, previewDistDir("4000")), path.join(dir, previewTsconfig("4000"))]);
    expect(previewDistDir("4001")).not.toBe(previewDistDir("4000"));
    expect(JSON.parse(readFileSync(files[1], "utf8"))).toEqual({ extends: "../tsconfig.json" });
  });
});

describe("next-env.d.ts after a preview", () => {
  const file = () => path.join(dir, "next-env.d.ts");
  const pointing = (at: string) => `import "./${at}/dev/types/routes.d.ts";\n`;
  afterEach(() => rmSync(file(), { force: true }));

  const after = (before: string | undefined, written: string) => {
    if (before !== undefined) writeFileSync(file(), before);
    const restore = keepNextEnv(dir, "400");
    writeFileSync(file(), written);
    restore();
    return existsSync(file()) ? readFileSync(file(), "utf8") : undefined;
  };

  it("is put back as it was", () => expect(after(pointing(".next"), pointing(".next/demo-400"))).toBe(pointing(".next")));

  it("is removed when there was none", () => expect(after(undefined, pointing(".next/demo-400"))).toBeUndefined());

  it("is removed rather than pointed back at another preview's directory", () =>
    expect(after(pointing(".next/demo-401"), pointing(".next/demo-400"))).toBeUndefined());

  it("is left alone once another server has rewritten it", () =>
    expect(after(pointing(".next"), pointing(".next/demo-4000"))).toBe(pointing(".next/demo-4000")));
});

describe("demo friend", () => {
  it("hashes the password the way the app verifies it", () => {
    expect(verifyPassword("s3cret-pass", demoPasswordHash("s3cret-pass"))).toBe(true);
    expect(verifyPassword("other", demoPasswordHash("s3cret-pass"))).toBe(false);
  });

  it("is a member who counts as the group friends", async () => {
    const databaseUrl = `file:${path.join(dir, "friend.db")}`;
    const client = createClient({ url: databaseUrl });
    const db = drizzle(client, { schema });
    await migrate(db, { migrationsFolder: "drizzle" });
    await seed(db);
    const login = { name: "Demo Friend", email: "friend@aerie.invalid", password: "throwaway-pass" }; // pragma: allowlist secret

    await createDemoFriend({ databaseUrl, login });

    const [user] = await db.select().from(schema.users);
    expect(user).toMatchObject({ id: login.email, email: login.email, role: "user" });
    expect(verifyPassword(login.password, user.passwordHash!)).toBe(true);
    expect(await db.select().from(schema.deploymentSettings)).toContainEqual({ key: "fallbackGroup", value: "friends" });
    client.close();
  });
});

describe("next.config origin checks", () => {
  afterAll(() => vi.unstubAllEnvs());

  it("are relaxed only in a preview's dev server", () => {
    vi.stubEnv("AERIE_DEMO_PREVIEW", "4000");
    const preview = config(PHASE_DEVELOPMENT_SERVER);
    expect(preview.allowedDevOrigins).toEqual(["**.*"]);
    expect(preview.experimental?.serverActions?.allowedOrigins).toEqual(["**.*"]);
    expect(preview.distDir).toBe(previewDistDir("4000"));
    expect(preview.typescript?.tsconfigPath).toBe(previewTsconfig("4000"));
  });

  it.each([PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER])("stay strict in %s, variable or not", (phase) => {
    vi.stubEnv("AERIE_DEMO_PREVIEW", "4000");
    const built = config(phase);
    expect(built.allowedDevOrigins).toBeUndefined();
    expect(built.experimental?.serverActions).toBeUndefined();
    expect(built.distDir).toBeUndefined();
  });

  it("stay strict in an ordinary dev server", () => {
    vi.stubEnv("AERIE_DEMO_PREVIEW", "");
    expect(config(PHASE_DEVELOPMENT_SERVER).allowedDevOrigins).toBeUndefined();
  });
});
