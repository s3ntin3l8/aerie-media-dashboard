// ============================================================
// AERIE — keep what didn't change (client-safe)
// Every answer of /api/snapshot is made of new objects. `share()` puts
// the old ones back wherever old and new are deeply equal, so "is it the
// same object" answers "did it change". What it returns shares objects
// with `before`: nobody may change either of them in place.
// ============================================================

type Fields = Record<string, unknown>;

const isPlain = (v: unknown): v is Fields => {
  if (typeof v !== "object" || v === null) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

const idOf = (v: unknown): unknown => (isPlain(v) ? v.id : undefined);

function shareList(before: readonly unknown[], next: readonly unknown[]): readonly unknown[] {
  // By id, so a row that only moved (or whose neighbour left) is still the old one.
  const byId = new Map<unknown, unknown>();
  for (const item of before) {
    const id = idOf(item);
    if (id !== undefined) byId.set(id, item);
  }
  const shared = next.map((item, i) => {
    const id = idOf(item);
    return share(id === undefined ? before[i] : byId.get(id), item);
  });
  if (shared.length === before.length && shared.every((item, i) => Object.is(item, before[i]))) return before;
  return shared.every((item, i) => Object.is(item, next[i])) ? next : shared;
}

function shareFields(before: Fields, next: Fields): Fields {
  const keys = Object.keys(next);
  const shared = keys.map((key) => [key, share(Object.hasOwn(before, key) ? before[key] : undefined, next[key])] as const);
  const same = keys.length === Object.keys(before).length && shared.every(([key, value]) => Object.hasOwn(before, key) && Object.is(value, before[key]));
  if (same) return before;
  return shared.every(([key, value]) => Object.is(value, next[key])) ? next : Object.fromEntries(shared);
}

/** `next`, with every part that is deeply equal replaced by the object from `before`; `before` itself when nothing changed. */
export function share<T>(before: unknown, next: T): T {
  if (Object.is(before, next)) return next;
  if (Array.isArray(before) && Array.isArray(next)) return shareList(before, next) as T;
  if (isPlain(before) && isPlain(next)) return shareFields(before, next) as T;
  return next;
}
