export const MAX_SIDE = 1600;
export const MAX_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/**
 * Target size for an image so its longer side is at most `max` px.
 * Never enlarges. Keeps both sides at least 1 px.
 */
export function targetSize(
  width: number,
  height: number,
  max: number = MAX_SIDE,
): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  return {
    width: Math.max(1, Math.round((width * max) / long)),
    height: Math.max(1, Math.round((height * max) / long)),
  };
}
