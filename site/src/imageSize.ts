// The one image-size standard, shared by the web renderer (noteMarkdown.ts /
// markdown.ts) and the email renderer (netlify/functions/lib/markdown.ts).
//
//   narrow — portrait images, and any image with an Obsidian width hint
//            (`![[img.png|320]]`; the pixel value itself is ignored).
//            NARROW_WIDTH of the text column, left-aligned.
//            Below NARROW_BREAKPOINT_PX (phones) it renders full width.
//   full   — everything else: the whole text column.
//
// Portrait-ness comes from image-portraits.json, written at build time by
// scripts/image-portraits.mjs, so no renderer measures an image after it loads.

import portraitList from './generated/image-portraits.json';

export const NARROW_WIDTH = '61.8%';
export const NARROW_BREAKPOINT_PX = 450;

const portraits = new Set<string>(portraitList as string[]);

export function isWidthHint(hint?: string): boolean {
  return !!hint && /^\d+(?:x\d+)?$/.test(hint.trim());
}

export function isNarrowImage(filename: string, hint?: string): boolean {
  return isWidthHint(hint) || portraits.has(filename.trim());
}
