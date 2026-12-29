// ============================================================
// AERIE — the technical side of a stream (client-safe, pure)
// Four groups of rows, shared by the desktop columns and the phone's
// page. An unknown value leaves its row out: no dashes, no zeroes.
// ============================================================
import type { NowPlaying } from "@/lib/types";
import { exactResolution, isConverted } from "@/lib/streams/playback";

export interface DetailRow {
  /** The phone's row label. */
  label: string;
  value: string;
  /** The desktop column's line, when the value alone would not say what it is. */
  line?: string;
  problem?: boolean;
}
export interface DetailGroup {
  title: string;
  rows: DetailRow[];
}

const NAMES: Record<string, string> = { TRUEHD: "TrueHD", MPEGTS: "MPEG-TS", "DTS-HD MA": "DTS-HD MA" };
const codecName = (codec: string | undefined) => {
  if (!codec || codec === "—") return undefined;
  const upper = codec.toUpperCase();
  return NAMES[upper] ?? upper;
};
const join = (parts: (string | undefined | false)[], by = " ") => parts.filter(Boolean).join(by);
/** "a → b" when both are known and differ, else whichever is known. */
const change = (from: string | undefined, to: string | undefined) => (from && to && from !== to ? `${from} → ${to}` : (from ?? to));

function channels(count: number | undefined): string | undefined {
  if (!count) return undefined;
  return ({ 1: "1.0", 2: "2.0", 6: "5.1", 8: "7.1" } as Record<number, string>)[count] ?? `${count}ch`;
}

/** Mbps as people read it: whole from 10 up, one decimal below. */
export function fmtMbps(mbps: number): string | undefined {
  if (!(mbps > 0)) return undefined;
  const rounded = mbps >= 10 ? Math.round(mbps) : Math.round(mbps * 10) / 10;
  // What would read as zero is left out.
  return rounded > 0 ? String(rounded) : undefined;
}

function picture(s: NowPlaying): DetailRow[] {
  if (s.kind === "track") {
    const rate = fmtMbps(Number(s.bitrate));
    return [
      ...(s.sourceContainer ? [{ label: "File", value: change(codecName(s.sourceContainer), codecName(s.streamContainer))! }] : []),
      ...(rate ? [{ label: "Data rate", value: `${rate} Mbps` }] : []),
      ...converting(s),
    ];
  }
  const converted = isConverted(s);
  const rows: DetailRow[] = [];
  const codec = codecName(s.codec);
  const res = exactResolution(s.res);
  const video = converted
    ? change(join([codec, res]) || undefined, join([codecName(s.streamCodec), exactResolution(s.streamRes)]) || undefined)
    : join([codec, res], ", ");
  const videoLine = join([video, s.framerate], ", ");
  if (videoLine) rows.push({ label: "Video", value: videoLine });
  const range = converted ? change(s.dynamicRange, s.streamDynamicRange) : s.dynamicRange;
  if (range) rows.push({ label: "Color", value: range });
  rows.push(...converting(s));
  const container = change(codecName(s.sourceContainer), codecName(s.streamContainer));
  const sent = fmtMbps(Number(s.bitrate));
  const file = converted && s.sourceKbps ? fmtMbps(s.sourceKbps / 1000) : undefined;
  const rate = sent ? `${change(file, sent)} Mbps` : undefined;
  if (container) rows.push({ label: "File", value: container, line: join([container, rate], ", ") });
  // On the desktop the rate sits on the container's line.
  if (rate) rows.push({ label: "Data rate", value: rate, line: container ? "" : rate });
  return rows;
}

/** Who converts and how fast. Below real time, or throttled, is a problem. */
function converting(s: NowPlaying): DetailRow[] {
  if (s.play !== "transcode") return [];
  // Only the picture can run on the GPU.
  const engine = s.kind !== "track" && isConverted(s) && s.hwTranscode != null ? (s.hwTranscode ? "On the GPU" : "On the processor") : undefined;
  const speed = s.transcodeSpeed != null && s.transcodeSpeed > 0 ? s.transcodeSpeed : undefined;
  const buffered = s.transcodeProgress != null && s.transcodeProgress > 0 && s.transcodeProgress < 100 ? `${Math.round(s.transcodeProgress)}% ready` : undefined;
  const value = join([engine, speed != null && `${speed.toFixed(1)}× speed`, s.transcodeThrottled && "throttled", buffered], ", ");
  if (!value) return [];
  return [{ label: "Converting", value, problem: Boolean(s.transcodeThrottled) || (speed != null && speed < 1) }];
}

function sound(s: NowPlaying): DetailRow[] {
  const rows: DetailRow[] = [];
  const file = join([codecName(s.audioCodec), s.audioLayout ?? channels(s.audioChannels)]) || undefined;
  const sent = join([codecName(s.streamAudioCodec), channels(s.streamAudioChannels)]) || undefined;
  const audio = s.audioDecision === "transcode" ? change(file, sent) : file;
  if (audio) rows.push({ label: "Sound", value: audio });
  if (s.subtitle === null) rows.push({ label: "Subtitles", value: "None", line: "No subtitles" });
  else if (s.subtitle) {
    const { codec, language, burned } = s.subtitle;
    const extra = [language, burned && "burned in"];
    rows.push({ label: "Subtitles", value: join([codec, ...extra], ", ") || "On", line: join([codec ? `${codec} subtitles` : "Subtitles", ...extra], ", ") });
  }
  return rows;
}

function player(s: NowPlaying): DetailRow[] {
  const app = join([s.product, s.productVersion]);
  const system = s.platform && s.platform !== s.product ? join([s.platform, s.platformVersion]) : "";
  const device = s.devicePlatform && s.devicePlatform !== s.platform && s.devicePlatform !== s.device ? s.devicePlatform : "";
  const rows: DetailRow[] = [];
  if (app) rows.push({ label: "Player", value: app });
  if (system || device) rows.push({ label: "System", value: join([system, device], ", ") });
  if (s.qualityProfile) rows.push({ label: "Quality setting", value: s.qualityProfile, line: `Quality: ${s.qualityProfile}` });
  return rows;
}

function connection(s: NowPlaying): DetailRow[] {
  const rows: DetailRow[] = [];
  const home = s.local === true || s.location === "lan";
  const kind = s.relayed ? "Relay" : home ? "Home network" : s.location === "cellular" ? "Mobile network" : s.location || s.local === false ? "Internet" : undefined;
  // Only the positive case: behind a reverse proxy the server reports "not encrypted" for ordinary traffic.
  if (kind) rows.push({ label: "Connection", value: s.secure ? `${kind}, encrypted` : kind, problem: s.relayed });
  else if (s.secure) rows.push({ label: "Connection", value: "Encrypted" });
  const place = join([s.geo?.city, s.geo?.country ?? s.geo?.code], ", ");
  if (place) rows.push({ label: "Place", value: place });
  if (s.ipPublic && !home) rows.push({ label: "IP address", value: s.ipPublic });
  const reserved = s.sessionKbps != null ? fmtMbps(s.sessionKbps / 1000) : undefined;
  if (reserved) rows.push({ label: "Bandwidth", value: `${reserved} Mbps`, line: `${reserved} Mbps reserved` });
  return rows;
}

export function detailGroups(s: NowPlaying): DetailGroup[] {
  return [
    { title: "Picture", rows: picture(s) },
    { title: "Sound and subtitles", rows: sound(s) },
    { title: "Player", rows: player(s) },
    { title: "Connection", rows: connection(s) },
  ].filter((g) => g.rows.length > 0);
}
