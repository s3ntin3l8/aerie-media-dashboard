// ============================================================
// AERIE — the words for each logged action (client-safe; NO "server-only")
// Keys are the `action` that runOperation() saves. Each phrase follows the
// person's name and, when there is a target, a colon. An action without
// words of its own is shown as it was saved.
// ============================================================

const WORDS = new Map<string, string>(
  Object.entries({
    // Requests and reports
    "approve request": "approved a request",
    "decline request": "declined a request",
    "Remove request": "removed a request",
    "Report problem": "reported a problem",
    "Answer report": "answered a report",
    "Close report": "closed a report",
    "Reopen report": "reopened a report",
    "Approve requests automatically": "turned on automatic approval",
    "Require an OK for requests": "turned off automatic approval",
    "Choose the account a person watches with": "chose the account a person watches with",
    // Library
    Add: "added a title",
    Search: "started a search",
    "Start monitoring": "started monitoring",
    "Stop monitoring": "stopped monitoring",
    "Change quality profile": "changed the quality profile",
    "Get subtitles": "searched for subtitles",
    "Mark as leaving soon": "marked a title as leaving soon",
    "Take off leaving soon": "took a title off leaving soon",
    "Keep title": "asked to keep a title",
    "Remove and delete files": "removed a title and its files",
    "Remove, keep files": "removed a title and kept its files",
    "Clear media entry": "cleared a media entry",
    // Replacing files
    "Grab release": "picked a release",
    "Replace file": "replaced a file",
    "Block release": "blocked a release",
    "Import replacement": "imported a replacement",
    "Bring back old version": "brought back the old version",
    "Allow upgrades again": "allowed upgrades again",
    "Restore monitoring": "turned monitoring back on",
    "Stop monitoring new episodes": "stopped monitoring new episodes",
    // Downloads
    "Remove download": "removed a download",
    "Block download": "removed and blocked a download",
    "Search for another release": "searched for another release",
    "Start download": "started a download",
    "Pause download": "paused a download",
    "Resume download": "resumed a download",
    "Import by hand": "imported a download by hand",
    "Slow down downloads": "slowed down downloads",
    "Lift download limit": "removed the download limit",
    // Streams, containers, announcements
    "Stop stream": "stopped a stream",
    "Restart container": "restarted the container",
    "Tell everyone": "told everyone",
    "Change announcement": "changed an announcement",
    "End announcement": "ended an announcement",
    // Plex maintenance
    "Scan library": "scanned a library",
    "Refresh metadata": "refreshed the metadata",
    "Analyze library": "analyzed a library",
    "Empty trash": "emptied the trash",
    "Clean bundles": "cleaned the bundles",
    "Optimize database": "optimized the database",
    "Run scheduled task": "ran a scheduled task",
  }),
);

export const actionWords = (action: string): string => WORDS.get(action) ?? action;

/** Actions whose service is what they were done to, so it is named when nothing else is. */
const ON_SERVICE = new Set(["Restart container", "Slow down downloads", "Lift download limit"]);

/** What follows the colon; nothing for an action that names nothing. */
export const actionObject = (action: string, target: string | null, serviceName: string): string | null =>
  target ?? (ON_SERVICE.has(action) ? serviceName : null);
