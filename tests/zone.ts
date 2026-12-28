// ============================================================
// The local timezone, for tests. Setting process.env.TZ only works on
// a process's main thread, and CI runs the tests in worker threads
// (--pool=vmThreads), so this replaces what reads the local zone.
// ============================================================
const PARTS = { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" } as const;
const FORMATTERS = ["toLocaleDateString", "toLocaleTimeString", "toLocaleString"] as const;
const GETTERS = ["getFullYear", "getMonth", "getDate", "getDay", "getHours", "getMinutes"] as const;

const original = Object.fromEntries([...FORMATTERS, ...GETTERS].map((k) => [k, Date.prototype[k]]));

/** From here on, dates are read in `zone`, until resetZone(). */
export function setZone(zone: string): void {
  const format = new Intl.DateTimeFormat("en-US", { ...PARTS, timeZone: zone });
  /** The zone's wall clock, held in the UTC fields. */
  const wall = (d: Date) => {
    const p = Object.fromEntries(format.formatToParts(d).map((x) => [x.type, Number(x.value)]));
    return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute));
  };
  const proto = Date.prototype;
  proto.getFullYear = function () { return wall(this).getUTCFullYear(); };
  proto.getMonth = function () { return wall(this).getUTCMonth(); };
  proto.getDate = function () { return wall(this).getUTCDate(); };
  proto.getDay = function () { return wall(this).getUTCDay(); };
  proto.getHours = function () { return wall(this).getUTCHours(); };
  proto.getMinutes = function () { return wall(this).getUTCMinutes(); };
  for (const k of FORMATTERS) {
    const plain = original[k] as Date["toLocaleString"];
    proto[k] = function (this: Date, locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
      return plain.call(this, locale, { timeZone: zone, ...options });
    } as Date["toLocaleString"];
  }
}

export function resetZone(): void {
  Object.assign(Date.prototype, original);
}
