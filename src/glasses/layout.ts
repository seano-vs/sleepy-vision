import { getAdvW, getTextWidth, pxTruncate } from '@evenrealities/pretext';

// G2 display and the container geometry we use for every screen.
export const DISPLAY_W = 576;
export const DISPLAY_H = 288;
export const LINE_H = 27;

export const PAD = 4;
export const HEADER_H = 34;
export const BODY_Y = HEADER_H + 2;
export const BODY_H = DISPLAY_H - BODY_Y; // 252
/** Usable text width inside a full-width container, with a little slack for the firmware. */
export const TEXT_W = DISPLAY_W - 2 * PAD - 8; // 560
/** Lines that fit in the body without the firmware scrolling. */
export const BODY_LINES = Math.floor((BODY_H - 2 * PAD) / LINE_H); // 9
/** List items carry a selection border, so they get a bit less room. */
export const LIST_ITEM_W = TEXT_W - 24;

const SPACE_W = getTextWidth(' ');

export const width = (s: string) => getTextWidth(s);

/**
 * Drop characters the G2 fonts have no glyph for (flags, ZWJ sequences, variation
 * selectors…) so they don't render as boxes, and tidy the whitespace left behind.
 */
export function clean(s: string): string {
  let out = '';
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch === '\n' || ch === ' ' || getAdvW(cp) > 0) out += ch;
  }
  return out.replace(/[ \t]+/g, ' ').trim();
}

export function truncate(s: string, maxPx: number): string {
  if (maxPx <= 0) return '';
  return pxTruncate(s, maxPx);
}

export interface Cell {
  text: string;
  /** Left edge for left-aligned cells, right edge for right-aligned ones (px). */
  x: number;
  align?: 'left' | 'right';
}

/**
 * Lay out one line of text in columns on the glasses' proportional font by padding with
 * spaces. Earlier cells are truncated so they never run into the next one.
 */
export function cols(cells: Cell[]): string {
  let out = '';
  let cur = 0;
  const startOf = (c: Cell, text = c.text) => (c.align === 'right' ? c.x - width(text) : c.x);

  cells.forEach((cell, i) => {
    let text = cell.text;
    const minStart = out ? cur + SPACE_W : 0;
    let start = Math.max(startOf(cell), minStart);

    const next = cells[i + 1];
    if (next) {
      const limit = startOf(next) - SPACE_W - start;
      if (width(text) > limit) {
        text = truncate(text, limit);
        if (cell.align === 'right') start = Math.max(startOf(cell, text), minStart);
      }
    }
    if (!text) return;

    const pad = Math.max(out ? 1 : 0, Math.round((start - cur) / SPACE_W));
    out += ' '.repeat(pad) + text;
    cur = width(out);
  });
  return out;
}

/** "Left text ........ right text" across a given width. */
export function spread(left: string, right: string, w = TEXT_W): string {
  return cols([
    { text: left, x: 0 },
    { text: right, x: w, align: 'right' },
  ]);
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out.length ? out : [[]];
}
