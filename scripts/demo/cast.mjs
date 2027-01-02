// Trailer, cast and makers in the demo's answer for a title, as Overseerr sends them.
import { CREDITS } from "./catalog.mjs";

export function withCast(answer, title) {
  const credits = CREDITS[title.tmdbId];
  if (!credits) return answer;
  const tv = title.type === "tv";
  return {
    ...answer,
    relatedVideos: [{ site: "YouTube", type: "Trailer", key: credits.trailer, name: `${title.title} trailer` }],
    credits: {
      cast: credits.cast.map(([name, character], order) => ({ name, character, order })),
      crew: tv ? [] : credits.by.map((name) => ({ name, job: "Director" })),
    },
    ...(tv ? { createdBy: credits.by.map((name) => ({ name })) } : {}),
  };
}
