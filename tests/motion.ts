// Reduced motion is on in tests (tests/setup.ts). For tests about motion.
import { vi } from "vitest";

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

export const mediaWith = (matches: (query: string) => boolean) =>
  ((query: string) => ({ matches: matches(query), media: query, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;

/** Motion is on until `vi.unstubAllGlobals()`. */
export const withMotion = ({ phone = false } = {}) =>
  vi.stubGlobal("matchMedia", mediaWith((query) => phone && query === "(max-width: 768px)"));
