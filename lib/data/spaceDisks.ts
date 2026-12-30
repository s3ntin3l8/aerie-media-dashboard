// ============================================================
// AERIE — the disks for "Free up space" (server-only)
// The snapshot keeps disk figures for `system` write. This page is for
// `library` write, so it takes the figures here, and nothing else: no
// server name, and no path that names a service the person may not see.
// ============================================================
import "server-only";
import type { ServiceCheck } from "@/lib/auth/serviceAccess";
import { hiddenServices } from "@/lib/data/redact";
import type { Snapshot } from "@/lib/data/snapshot";
import { systemDisks, type Disk } from "@/lib/systemProblems";

/** Every disk as System lists them, the fullest first. */
export function spaceDisks(s: Pick<Snapshot, "services" | "metrics" | "storage">, sees: ServiceCheck): Disk[] {
  const hidden = hiddenServices(s.services, sees);
  // Before matching the two sources, so that a hidden path can't swallow a visible one.
  const storage = s.storage.filter((m) => !hidden.mentions(m.path) && !hidden.mentions(m.label));
  const metrics = s.metrics && {
    ...s.metrics,
    filesystems: s.metrics.filesystems?.filter((f) => !hidden.mentions(f.mount)),
  };
  // Not rounded: two disks at "91%" still have a fuller one.
  const fill = (d: Disk) => d.usedBytes / d.totalBytes;
  return systemDisks(metrics, storage).sort((a, b) => fill(b) - fill(a));
}
