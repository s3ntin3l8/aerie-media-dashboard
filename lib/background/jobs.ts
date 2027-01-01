// The registered jobs (see ./scheduler.ts).
import "server-only";
import { announcementsJob } from "@/lib/background/announcements";
import { dismissalsJob } from "@/lib/background/dismissals";
import { disksJob } from "@/lib/background/disks";
import { leavingJob } from "@/lib/background/leaving";
import { replacementsJob } from "@/lib/background/replacements";
import { requestsJob } from "@/lib/background/requests";
import type { Job } from "@/lib/background/scheduler";
import { servicesJob } from "@/lib/background/services";
import { slowdownJob } from "@/lib/background/slowdown";

export const JOBS: readonly Job[] = [servicesJob, disksJob, announcementsJob, requestsJob, replacementsJob, leavingJob, slowdownJob, dismissalsJob];
