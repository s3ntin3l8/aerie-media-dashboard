// ============================================================
// AERIE — how a stream plays, in words (client-safe, pure)
// Nothing is guessed: no reason for a conversion, and a value the
// source doesn't report shortens the sentence.
// ============================================================
import type { NowPlaying } from "@/lib/types";

/** "4k" → "2160p", "1080" → "1080p", "sd" → "SD"; undefined when not reported. */
export function exactResolution(res: string | undefined): string | undefined {
  const r = res?.trim().toLowerCase();
  if (!r || r === "—") return undefined;
  if (r === "4k") return "2160p";
  if (r === "sd") return "SD";
  // Tautulli's name for 2048 wide.
  if (r === "2k") return "2K";
  return /^\d+$/.test(r) ? `${r}p` : r;
}

/** The word a friend knows: 4K, HD (1080p and 720p) or SD. */
export function plainResolution(res: string | undefined): string | undefined {
  const exact = exactResolution(res);
  if (!exact) return undefined;
  if (exact === "SD") return "SD";
  if (exact === "2K") return "HD";
  const height = parseInt(exact, 10);
  if (!height) return undefined;
  return height >= 2160 ? "4K" : height >= 720 ? "HD" : "SD";
}

/** "Dolby Vision/HDR10" → "Dolby Vision"; SDR and unknown say nothing. */
function highRange(range: string | undefined): string | undefined {
  if (!range || /^sdr$/i.test(range)) return undefined;
  if (/dolby|dovi/i.test(range)) return "Dolby Vision";
  return /hdr|hlg/i.test(range) ? range.split("/")[0] : undefined;
}

/** The player's quality setting as a limit ("8 Mbps 1080p" → "8 Mbps"); "Original" has none. */
function limitOf(qualityProfile: string | undefined): string | undefined {
  const match = qualityProfile?.match(/(\d+(?:\.\d+)?)\s*([mk])bps/i);
  return match ? `${match[1]} ${match[2].toLowerCase() === "m" ? "Mbps" : "kbps"}` : undefined;
}

/** True when the picture (for audio: the sound) is re-encoded. A changed container alone is not. */
export function isConverted(s: NowPlaying): boolean {
  if (s.kind === "track") return s.audioDecision === "transcode" || (!s.audioDecision && s.play === "transcode");
  return s.videoDecision === "transcode" || s.videoDecision === "burn" || (!s.videoDecision && s.play === "transcode");
}

/** The sentence under a stream. A server-made one (no figures sent) wins. */
export function playbackOf(s: NowPlaying): NonNullable<NowPlaying["playback"]> {
  if (s.playback) return s.playback;
  const converted = isConverted(s);
  const from = plainResolution(s.res);
  if (converted) {
    const to = s.kind === "track" ? undefined : plainResolution(s.streamRes);
    let text = "Converted";
    if (from && to) text = from === to ? `Converted, still ${to}` : `Converted from ${from} to ${to}`;
    else if (to) text = `Converted to ${to}`;
    else if (from) text = `Converted from ${from}`;
    const limit = limitOf(s.qualityProfile);
    return { converted, text: limit ? `${text}, limited to ${limit}` : text };
  }
  const picture = s.kind === "track" ? "" : [from, highRange(s.dynamicRange)].filter(Boolean).join(" ");
  // The sound alone is being converted: the picture is still untouched.
  if (s.kind !== "track" && s.audioDecision === "transcode") {
    return { converted, text: picture ? `${picture} picture as it is, sound converted` : "Picture as it is, sound converted" };
  }
  return { converted, text: picture ? `${picture}, plays as it is` : "Plays as it is" };
}
