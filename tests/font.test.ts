import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CELL_HEIGHT, CELL_WIDTH, FONT_BASELINE, FONT_CHARACTERS, FONT_FAMILY, glyphBitmap } from '../src/core';

const chars = [...FONT_CHARACTERS];
/** Line drawing of the Minitel G0 set: the only glyphs wider than 5 dots. */
const LINES = '‾─│▏▕';
const bitmap = (char: string) => glyphBitmap(char)!;
const rowsWithDots = (char: string) => bitmap(char).flatMap((bits, row) => (bits ? [row] : []));

describe('Videotex UI font', () => {
  it('has a glyph of one cell for every character it lists', () => {
    for (const char of chars) {
      expect(bitmap(char)).toHaveLength(CELL_HEIGHT);
      if (LINES.includes(char)) continue;
      // 5 dots wide, in columns 1 to 5 of the 8-dot cell.
      for (const bits of bitmap(char)) expect(bits & ~0b0111_1100).toBe(0);
    }
    expect(CELL_WIDTH).toBe(8);
  });

  it('covers ASCII, the 15 accented letters of the Minitel, œ and Œ, and its line drawing', () => {
    for (let code = 0x20; code <= 0x7e; code++) expect(FONT_CHARACTERS).toContain(String.fromCharCode(code));
    for (const char of `àèùéâêîôûäëïöüçœŒ§ß${LINES}`) expect(FONT_CHARACTERS).toContain(char);
  });

  it('draws the line characters across the whole cell, so they join', () => {
    expect(bitmap('─').filter((bits) => bits === 0xff)).toHaveLength(1);
    expect(bitmap('‾').filter((bits) => bits === 0xff)).toHaveLength(1);
    for (const char of '│▏▕') expect(new Set(bitmap(char)).size, char).toBe(1);
  });

  it('returns undefined for a character it does not draw', () => {
    expect(glyphBitmap('É')).toBeUndefined();
    expect(glyphBitmap('漢')).toBeUndefined();
  });

  it('keeps capitals and digits on rows 1 to 7, above the baseline', () => {
    expect(FONT_BASELINE).toBe(8);
    for (const char of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') {
      const rows = rowsWithDots(char);
      expect(rows[0], char).toBe(1);
      expect(rows.at(-1), char).toBe(7);
    }
  });

  it('draws descenders below the baseline and accents on rows 0 and 1', () => {
    for (const char of 'gjpqy') expect(rowsWithDots(char).at(-1), char).toBe(9);
    for (const char of 'àèùéâêîôûäëïöü') {
      const rows = rowsWithDots(char);
      expect(rows.filter((row) => row < 2).length, char).toBeGreaterThan(0);
      expect(bitmap(char)[2], char).toBe(0);
      expect(rows.at(-1), char).toBe(7);
    }
    expect(rowsWithDots('ç').at(-1)).toBe(9);
  });

  it('gives different characters different glyphs', () => {
    // Pairs in code point order that are meant to look the same.
    const allowed = new Set(['  ', "'’"]);
    const seen = new Map<string, string>();
    const duplicates: string[] = [];
    for (const char of chars) {
      const key = bitmap(char).join(',');
      const other = seen.get(key);
      if (other === undefined) seen.set(key, char);
      else duplicates.push(other + char);
    }
    expect(duplicates.filter((pair) => !allowed.has(pair))).toEqual([]);
  });

  it('is embedded in the stylesheet and used by default', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/styles/videotex.css'), 'utf8');
    expect(css).toContain(`font-family: "${FONT_FAMILY}";`);
    expect(css).toMatch(/src: url\("data:font\/woff2;base64,[A-Za-z0-9+/=]+"\) format\("woff2"\);/);
    expect(css).toContain(`--vtx-font: "${FONT_FAMILY}",`);
  });
});
