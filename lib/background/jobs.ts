// The registered jobs (see ./scheduler.ts).
import "server-only";
import { announcementsJob } from "@/lib/background/announcements";
import { disksJob } from "@/lib/background/disks";
import type { Job } from "@/lib/background/scheduler";
import { servicesJob } from "@/lib/background/services";

export const JOBS: readonly Job[] = [servicesJob, disksJob, announcementsJob];
