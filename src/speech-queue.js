import speechText from "../vendor/mobile/speech-text.js";
import chunker from "../vendor/mobile/sentence-chunker.js";
import pdfSpeech from "../vendor/mobile/pdf-speech.js";
import pdfMath from "../vendor/mobile/pdf-speech/pdf-math.js";
import core from '@laginae/note-reader-core';

export function formulaOptions(settings, text) {
  return {
    proseBrackets:settings.proseBrackets,
    academicMathMode: settings.academic ? settings.mathMode : "all",
    academicMathStyle: settings.mathMode === "all" ? "verbose" : "concise",
    academicFunctionStyle: ['auto', 'compact'].includes(settings.academicFunctionStyle) ? settings.academicFunctionStyle : 'of',
    academicIntervalStyle: ['natural', 'range'].includes(settings.academicIntervalStyle) ? settings.academicIntervalStyle : 'precise',
    academicSkipNotice: true,
    academicTableMode: settings.academic ? (settings.tableMode || 'smart') : 'all',
    academicTableRepeatHeaders: settings.academicTableRepeatHeaders !== false,
    mathReadingLanguage: settings.mathLanguage === "auto"
      ? /[\u3400-\u9fff]/.test(text) ? "chinese" : "english"
      : settings.mathLanguage,
  };
}
export function buildQueue(doc, settings) {
  if (doc.complete === false) return [];
  return queueBlocks(doc, doc.blocks.map((block, index) => ({ ...block, index })), settings);
}
export function formatPreviewSample(sample, settings) {
  return queueBlocks({kind:'md', languageText:sample}, [{raw:sample,index:0,kind:'paragraph'}], settings).map(item=>item.text).join(' ');
}
export function queueBlocks(doc, blocks, settings, review) {
  const record=(reason,text)=>{if(review && review.length<50) review.push(reason+' · '+text.slice(0,160));};
  const pageOptions = new Map();
  const encodingContext = new Set();
  return blocks.flatMap(block => {
    if (settings.academic && block.kind === "code") return [];
    let raw = block.raw, rects = block.rects;
    const options = formulaOptions(settings, doc.languageText || raw);
    const page = block.pageData;
    let tableRows;
    if (block.pageData && !block.explicitSelection && block.lines?.length) {
      const lines = block.lines.filter(line => {
        if (settings.skipHeaders !== false && line.runningHeader) record('页眉页脚 / Page edge',line.text);
        else if (settings.academic && (page.paper?.get(line)?.kind === 'figure' || page.figures?.has(line))) record('图内文字 / Figure',line.text);
        else if (settings.footnoteMode === 'inline' || (settings.footnoteMode === 'footnotes' ? line.footnote : !line.footnote)) return true;
        else record('脚注范围 / Footnote filter',line.text);
        return false;
      });
      if (!lines.length) return [];
      if (lines.length !== block.lines.length) {
        raw = lines.map(line => line.text).join("\n").replace(/([A-Za-z])-\n(?=[a-z])/g, "$1");
        rects = lines.map(line => block.rects?.[block.lines.indexOf(line)]).filter(Boolean);
      }
      // A table is one source block. Never recover a row from a clipped range.
      const first = page.paper?.get(lines[0]);
      if (settings.academic && first?.kind === 'table' && first.source === raw &&
          lines.every(line => page.paper.get(line)?.source === raw)) {
        tableRows = lines.flatMap((line, i) => {
          const mark = page.paper.get(line);
          const skip = options.academicTableMode === 'skip' ||
            (options.academicTableMode === 'smart' && mark.skipSmart);
          const text = options.academicTableRepeatHeaders ? mark.text : (mark.once ?? mark.text);
          if (skip || !text) return [];
          return [{ raw: text, rects: mark.rect ? [mark.rect] : rects?.slice(i, i + 1) }];
        });
        record('表格 / Table',raw);
      }
    }
    if (block.table && !block.explicitSelection) {
      const table = core.formatTableForSpeech(block.table.headers, block.table.rows, options);
      raw = [block.table.caption, table].filter(Boolean).join('\n');
    }
    if (page && settings.academic && !tableRows) {
      if (!pageOptions.has(page)) pageOptions.set(page, {
        text: page.text, layout: page.layout, unfilteredText: page.unfilteredText,
        mathChanges: pdfMath.pdfMathChanges(page.layout, page.items || [], options, page.fonts, encodingContext, page.bars)
      });
      const before=raw;
      let prepared = pageOptions.get(page);
      // Identical text in another column or formula is not part of this selection.
      if (block.explicitSelection && block.lines?.length && prepared.mathChanges.length) {
        const positions = new Set(block.lines.map(line => line.y + ':' + line.xMin));
        prepared = { ...prepared, mathChanges: prepared.mathChanges.filter(change =>
          positions.has(change.y + ':' + change.xMin)) };
      }
      raw = pdfSpeech.preparePdfSpeech(raw,prepared,!!block.explicitSelection);
      if (review && raw!==before && prepared.mathChanges.some(c=>before.includes(c.source)))
        record('公式与符号 / Math',before);
    }
    const markdown = (doc.kind === 'md' || doc.kind === 'markdown') && !page && block.kind !== 'code';
    const sanitize = markdown ? speechText.sanitizeAcademicTextForSpeech : speechText.sanitizeExtractedTextForSpeech;
    return (tableRows || [{raw, rects}]).flatMap(part => {
      const clean = block.literal ? part.raw.trim() : sanitize(part.raw, options);
      const chunks = chunker.splitTextForSpeechChunks(clean, [240]).filter(Boolean);
      let offset = 0;
      const base = block.sourceStart ?? 0, span = (block.sourceEnd ?? 1) - base;
      return chunks.map(text => {
        offset = Math.max(offset, clean.indexOf(text, offset));
        const start = offset / clean.length;
        offset += text.length;
        const end = Math.min(1, offset / clean.length);
        const rects = part.rects;
        const partRects = rects?.slice(Math.floor(start * rects.length), Math.max(Math.floor(start * rects.length) + 1, Math.ceil(end * rects.length)));
        return { text, block: block.index, targets: [block.index], rects: partRects,
          sourceStart: base + span * start, sourceEnd: base + span * end };
      });
    });
  });
}
