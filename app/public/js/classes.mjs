// How move classes are drawn: colour token, notation glyph or drawn mark.
import { CLASSES } from './scoring.mjs';

export { CLASSES };

const MARKED = new Set(['best', 'excellent', 'good', 'book', 'forced', 'miss']);

export const colorOf = (cls) => `var(--c-${cls})`;

// Inner content for a round chip: Informator glyph when notation has one, else a drawn mark.
export function chipInner(cls) {
  if (MARKED.has(cls)) return `<svg viewBox="0 0 20 20" aria-hidden="true"><use href="#c-${cls}"/></svg>`;
  return CLASSES[cls]?.glyph || '';
}

export function chip(cls, className = 'chip') {
  return `<span class="${className}" style="background:${colorOf(cls)}" title="${CLASSES[cls]?.label || ''}">${chipInner(cls)}</span>`;
}

// Inline mark after a move in the list: glyphs for good/bad notation, a small mark otherwise.
export function inlineMark(cls) {
  if (!cls) return '';
  if (['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder'].includes(cls)) return `<span class="g" style="color:${colorOf(cls)}">${CLASSES[cls].glyph}</span>`;
  if (cls === 'miss' || cls === 'book') return `<svg class="ic" viewBox="0 0 20 20" style="color:${colorOf(cls)}" aria-label="${CLASSES[cls].label}"><use href="#c-${cls}"/></svg>`;
  return '';
}

export const ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'miss', 'mistake', 'blunder'];
