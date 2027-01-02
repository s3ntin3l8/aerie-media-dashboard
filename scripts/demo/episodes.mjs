/**
 * What the demo's Sonarr says about the episodes of season 3 of Harbour Lights (./library.mjs):
 * a synopsis and a length each, and files of different quality. Episode 6 has no synopsis.
 */
const SERIES = 9201;
const SEASON = 3;

const SYNOPSES = [
  "Two keepers find the tide table for next week already filled in, in a hand neither of them knows.",
  "The harbour runs dry for an hour, and what lies on the bottom belongs to half the town. The ferry crew want it cleared before the water is back, the harbour office wants it counted first, and the two keepers only want to know who put the iron chest there, why its lock is new, and why the oldest family on the quay suddenly has somewhere else to be.",
  "A lamp on the closed pier answers their signal, one night late.",
  "The first storm cuts the road, so the vote on the lighthouse is held inside it.",
  "Someone has been folding the missing log pages into paper boats, and one of them comes back.",
  undefined,
  "The oil runs short in the longest week of the year.",
  "A second keeper's coat turns up on the night shift.",
  "At slack water the town has to say what it saw.",
  "The harbour master reads the last page aloud.",
];

/** Fields of one episode; nothing for other series and seasons. */
export function episodeDetails(tmdbId, season, episode) {
  if (tmdbId !== SERIES || season !== SEASON) return {};
  return { overview: SYNOPSES[episode - 1], runtime: 52 };
}

/** The episode's file, where it differs from the series' usual one. */
export function episodeFile(file, tmdbId, season, episode) {
  if (tmdbId !== SERIES || season !== SEASON) return file;
  if (episode === 3) {
    return {
      ...file,
      quality: { quality: { name: "Bluray-1080p", resolution: 1080 } },
      mediaInfo: { ...file.mediaInfo, audioCodec: "DTS-HD MA", resolution: "1920x1080", videoDynamicRange: "", videoDynamicRangeType: "" },
    };
  }
  if (episode === 4) return { ...file, mediaInfo: { ...file.mediaInfo, videoDynamicRangeType: "HDR10" } };
  return file;
}
