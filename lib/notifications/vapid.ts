// ============================================================
// AERIE — the server's push key pair (server-only)
// Created on first use and kept in background_state, which no settings
// read or route hands out. The private key is encrypted at rest.
// ============================================================
import "server-only";
import { eq } from "drizzle-orm";
import { generateVAPIDKeys } from "web-push";
import { decrypt, encrypt, type Encrypted } from "@/lib/crypto";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";

export const VAPID_STATE_KEY = "notifications:vapid";

interface Stored {
  publicKey: string;
  privateKey: Encrypted;
}

async function read(): Promise<Stored | undefined> {
  const [row] = await db.select().from(schema.backgroundState).where(eq(schema.backgroundState.key, VAPID_STATE_KEY)).limit(1);
  return row?.value as Stored | undefined;
}

async function stored(): Promise<Stored> {
  await ensureDb();
  const found = await read();
  if (found) return found;
  const pair = generateVAPIDKeys();
  // Two first requests at once: one insert wins, and both use what was stored.
  await db
    .insert(schema.backgroundState)
    .values({ key: VAPID_STATE_KEY, value: { publicKey: pair.publicKey, privateKey: encrypt(pair.privateKey) }, updatedAt: new Date() })
    .onConflictDoNothing();
  return (await read())!;
}

/** The only half a browser may see. */
export async function vapidPublicKey(): Promise<string> {
  return (await stored()).publicKey;
}

export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const { publicKey, privateKey } = await stored();
  return { publicKey, privateKey: decrypt(privateKey) };
}
