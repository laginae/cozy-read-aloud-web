'use strict';

function normalizeFootnoteMode(value) { return ['body', 'inline', 'footnotes'].includes(value) ? value : 'body'; }

const { pdfPageBounds, splitPdfLines } = require('./pdf-paper');
const noteStart = /^(?:\d{1,3}|[*\u2217\u2020\u2021])\s+\S/;
const correspondence = /^[*\u2217\u2020\u2021\s]*(?:corresponding author|correspondence|e[-\s]?mail address)\b/i;
const sources = new WeakMap();
function needsFootnoteRules(layout,viewport,pageNumber) {
  const box = pdfPageBounds(viewport);
  return !!box && layout.lines.some(line=>line.y >= box.y+box.height*.035 && line.y <= box.y+box.height*.28
    && (noteStart.test(line.text) || (pageNumber===1 && correspondence.test(line.text))));
}
function markFootnotes(layout, items, viewport, pageNumber, rules = []) {
  if (!needsFootnoteRules(layout,viewport,pageNumber)) return layout;
  const {x:x0,y:y0,width,height} = pdfPageBounds(viewport);
  const ruled = line => rules.some(r => r.y>line.y && r.y-line.y<bodySize*3
    && Math.abs(r.x-line.xMin)<=bodySize && r.width>20 && r.width<width*.45);
  const positioned = (items || []).filter((item) => item.str?.trim() && item.transform?.length >= 6)
    .map((item) => ({ x: item.transform[4], y: item.transform[5], size: Math.abs(item.height || item.transform[3]), weight: item.str.trim().length }));
  const sizes = new Map();
  for (const item of positioned.filter((item) => item.y > y0 + height * .22 && item.y < y0 + height * .92)) {
    const size = Math.round(item.size * 10) / 10;
    if (size > 0) sizes.set(size, (sizes.get(size) || 0) + item.weight);
  }
  const bodySize = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!bodySize) return layout;
  const notes = new Set();
  const lower = y0 + height * .035;
  const spansOf = (line) => positioned.filter((item) => Math.abs(item.y - line.y) <= bodySize * .6
    && item.x >= line.xMin - 2 && item.x <= line.xMax + 2 && item.weight > 2);
  const consistent = (lines) => lines.every((line) => spansOf(line).every((item) => item.size <= bodySize * .96));
  if (pageNumber === 1) {
    const ordered = [...layout.lines].sort((a, b) => b.y - a.y);
    for (const line of ordered) {
      if (line.y > y0 + height * .28 || line.y < lower
        || !/^[*\u2217\u2020\u2021\s]*(?:corresponding author|correspondence|e[-\s]?mail address)\b/i.test(line.text)) continue;
      const below = ordered.filter((candidate) => candidate.y <= line.y && candidate.y > lower);
      const above = ordered.filter((candidate) => candidate.y > line.y + bodySize * .5);
      const gap = above.length ? Math.min(...above.map((candidate) => candidate.y)) - line.y : 0;
      const metadata = below.some((candidate) => candidate !== line
        && /e[-\s]?mail address|doi\.org|received\b|accepted\b|available\s*online|copyright|\u00a9/i.test(candidate.text));
      if (!metadata || (!ruled(line) && gap < bodySize * 2) || !spansOf(line).length || !consistent(below)) continue;
      below.forEach((candidate) => notes.add(candidate));
      break;
    }
  }
  for (const left of layout.twoColumn ? [true, false] : [true]) {
    const column = layout.lines.filter((line) => !layout.twoColumn || (line.xMin < x0 + width / 2) === left).sort((a, b) => b.y - a.y);
    for (let i = 0; i < column.length; i++) {
      const line = column[i];
      if (notes.has(line) || line.y > y0 + height * .28 || line.y < lower
        || !/^(?:\d{1,3}|[*\u2217\u2020\u2021])\s+\S/.test(line.text)) continue;
      if (!/\p{L}/u.test(line.text)) continue;
      const spans = spansOf(line);
      if (!spans.length) continue;
      const size = spans.reduce((sum, item) => sum + item.size * item.weight, 0) / spans.reduce((sum, item) => sum + item.weight, 0);
      if (size > bodySize * .94 || (!ruled(line) && (size > bodySize * .91 || !i || column[i - 1].y - line.y < bodySize * 1.7))) continue;
      const below = column.slice(i).filter((candidate) => candidate.y > lower);
      if (!consistent(below)) continue;
      below.forEach((candidate) => notes.add(candidate));
      break;
    }
  }
  if (!notes.size) return layout;
  return indexFootnotes({ ...layout, lines: layout.lines.map(line=>({ ...line, footnote:notes.has(line) })) });
}

function indexFootnotes(layout) {
  for (const line of layout.lines) if (line.footnote) sources.set(line,layout);
  return layout;
}

function splitFootnotesInRange(text, lines = []) {
  if (!lines.length) return {body:text,notes:''};
  return splitPdfLines(text,lines,sources.get(lines[0]));
}

module.exports = { normalizeFootnoteMode, markFootnotes, needsFootnoteRules, indexFootnotes, splitFootnotesInRange };
