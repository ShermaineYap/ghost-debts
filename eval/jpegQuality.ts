import jpeg from "jpeg-js";
import { rgbaToGray, scoreQuality, type PageQuality } from "../lib/quality";

/**
 * Quality of a JPEG, scored with the same `scoreQuality` the app runs on its
 * canvas. Node only (jpeg-js is a dev dependency). Null if it cannot be decoded.
 */
export function jpegQuality(bytes: Uint8Array): PageQuality | null {
  try {
    const img = jpeg.decode(bytes, { useTArray: true });
    return scoreQuality(rgbaToGray(img.data), img.width, img.height);
  } catch {
    return null;
  }
}
