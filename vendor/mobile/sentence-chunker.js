'use strict';
const { parseChunkLimits } = require('@laginae/note-reader-core');
const normalize = (value) => String(value || '').replace(/\r\n?/g, '\n').trim();

const { sentenceRanges } = require('@laginae/note-reader-core/semantic-chunker');
function sentenceEnds(text) {
  return sentenceRanges(text).map(({end})=>{
    while (end>0 && /\s/.test(text[end-1])) end--;
    return end;
  });
}
function cut(text, limit) {
  if (text.length <= limit) return text.length;
  const ends = sentenceEnds(text.slice(0, limit + 256)).filter((end) => end <= limit);
  if (ends.length) return ends[ends.length - 1];
  const prefix = text.slice(0, limit + 1);
  for (const pattern of [/[，,；;：:]\s*/g, /\s+/g]) {
    const ends = [...prefix.matchAll(pattern)].map((m) => m.index + m[0].length).filter((n) => n <= limit);
    if (ends.length) return ends[ends.length - 1];
  }
  // Never split a UTF-16 surrogate pair at a provider's hard limit.
  return /[\uD800-\uDBFF]/.test(text[limit - 1]) ? (limit > 1 ? limit - 1 : 2) : limit;
}
function splitDetailed(text, limits, spans = []) {
  const result = []; let offset = 0;
  while (offset < text.length) {
    const leading = /^\s*/.exec(text.slice(offset))[0].length; offset += leading;
    if (offset >= text.length) break;
    const length = cut(text.slice(offset), limits[Math.min(result.length, limits.length - 1)]);
    result.push({ text: text.slice(offset, offset + length).trim(), metadata: spans.find((s) => s.end > offset)?.metadata });
    offset += length;
  }
  return result;
}
function splitTextForSpeechChunks(text, limits) {
  return splitDetailed(normalize(text), parseChunkLimits(limits)).map((part) => part.text);
}
function continuesSentence(left, right) {
  return left && right && !/[。！？!?。.]["'”’）)]*$/.test(left.trimEnd())
    && !/^(?:#{1,6}\s|\d+(?:\.\d+)*[.)]?\s+[A-Z]|[A-Z][A-Z\s]{5,})/.test(right)
    && /^[a-z\u3400-\u9fff]/.test(right);
}
function createIncrementalSpeechChunker(limits, options = {}) {
  let text = ''; const spans = [];
  let count = 0;
  const sizes = parseChunkLimits(limits);
  function drain() {
    const ready = [];
    while (text.length > sizes[Math.min(count,sizes.length-1)] + 256) {
      const end = cut(text,sizes[Math.min(count,sizes.length-1)]);
      const value = text.slice(0,end).trim();
      const consumed = end + /^\s*/.exec(text.slice(end))[0].length;
      if (value) {
        ready.push(options.detailed ? {text:value,metadata:spans[0]?.metadata} : value);
        count++;
      }
      text = text.slice(consumed);
      for (const span of spans) span.end-=consumed;
      while (spans.length && spans[0].end<=0) spans.shift();
    }
    return ready;
  }
  return {
    pending: () => text,
    push(value, metadata) {
      const next = normalize(value); if (!next) return [];
      if (text) text += continuesSentence(text, next) ? ' ' : '\n\n';
      text += next; spans.push({ end: text.length, metadata });
      return options.streaming ? drain() : [];
    },
    finish() {
      const result = splitDetailed(text, sizes.slice(Math.min(count,sizes.length-1)), spans);
      count = 0;
      text = ''; spans.length = 0;
      return options.detailed ? result : result.map((part) => part.text);
    },
  };
}
module.exports = { splitTextForSpeechChunks, createIncrementalSpeechChunker, continuesSentence };
