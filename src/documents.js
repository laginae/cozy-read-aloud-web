import { marked } from "marked";
import DOMPurify from "dompurify";
import core from "@laginae/note-reader-core";
import markdownSyntax from "@laginae/note-reader-core/markdown-syntax";
import pdfMath from "../vendor/mobile/pdf-speech/pdf-math.js";
import pdfBars from "../vendor/mobile/pdf-speech/pdf-math-bars.js";
import { inferPdfChapters, resolvePdfBookmarks } from "./pdf-chapters.js";
export { outlineTarget } from "./pdf-chapters.js";
import { mapPdfItems, selectedPdfBlocks, singleItemLayout } from "./pdf-selection.js";
import { queueBlocks } from "./speech-queue.js";
import { readTableData, rangeReadingText } from './table-data.js';
import { loadPdfRuntime } from "./pdf-runtime.js";
import { awaitActive, countPdfText, throwIfAborted } from "./import-lifecycle.js";
import pdfHeaders from "../vendor/mobile/pdf-headers.js";
import pdfFootnotes from "../vendor/mobile/pdf-footnotes.js";
export { formulaOptions, buildQueue } from "./speech-queue.js";
const tags = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "div",
  "section",
  "article",
  "span",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "s",
  "del",
  "mark",
  "sub",
  "sup",
  "blockquote",
  "ul",
  "ol",
  "li",
  "pre",
  "code",
  "hr",
  "br",
  "table",
  "caption",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "a",
];
let serial = 0;
export function viewportRectangle(viewport, rect) {
  return [
    ...viewport.convertToViewportPoint(rect[0], rect[1]),
    ...viewport.convertToViewportPoint(rect[2], rect[3]),
  ];
}
export const SAMPLE = `# 清晨散步\n\n把脚步放慢一些，日常也会露出新的轮廓。\n\n## 出门之前\n\n清晨的街道还很安静。窗外的光落在桌面上，一杯热茶正慢慢散去水汽。今天没有需要赶上的车，也没有必须走完的路线。穿上一双舒服的鞋，就可以出门了。\n\n沿着熟悉的小路走，先不急着寻找目的地。看看路边的树影，听听远处传来的声音。有时候，注意一件很小的事，就足以让心情发生变化。\n\n## 在河边停一会儿\n\n河水把天空的颜色带到桥下。有人扶着栏杆看水，有人坐在长椅上读书。每个人都拥有自己的速度，我们不必把一天走成同一种节奏。\n\n> 停下来并不是错过，而是给正在发生的事留一点空间。\n\n继续向前时，可以换一条没走过的路。一家刚开门的小店，一扇贴着手写便签的窗，都可能成为今天记住的片段。\n\n## 带着发现回家\n\n回程的路并不比来时更短，但熟悉的景色似乎有了不同的层次。把刚才看到的一两件事写下来，不必写得完整，也不必找到结论。\n\n日子里的片刻安静，不需要特别的准备。下次走出门时，也许可以把手机留在口袋里，再多看一眼身边的世界。`;
// Mask the complete source before Marked can split a comment into separate
// headings, tables or paragraphs. Never keep the unmasked text on the document.
export function markdownHtml(source) {
  const masked = markdownSyntax.maskMarkdownNonSpeech(source, { preserveCode: true });
  // A hidden prefix must not turn the visible tail into indented code.
  // End only synthetic indentation, without shifting later UTF-16 offsets.
  const visible = masked.replace(/^[ \t]{4,}(?=\S)/gm, (indent, offset) =>
    source.startsWith(indent, offset) ? indent : indent.slice(0, -1) + "\n");
  let marker = "\uE000";
  while (visible.includes(marker)) marker += marker;
  // Marked consumes \(...\), interprets underscores and splits table pipes.
  const formulas = [];
  let input = "", cursor = 0;
  for (const { start, end } of markdownSyntax.mathRanges(visible)) {
    input += visible.slice(cursor, start) + marker + formulas.length + marker;
    formulas.push(visible.slice(start, end));
    cursor = end;
  }
  input += visible.slice(cursor);
  // Keep footnote bodies out of Marked's reference-link definitions.
  input = input.replace(/^( {0,3})\[(?=\^[^\s\[\]]{1,128}\]:)/gm, "$1&#91;");
  const html = marked.parse(input, { gfm: true, breaks: false });
  return html.replace(new RegExp(marker + "(\\d+)" + marker, "g"), (token, id) =>
    formulas[id]?.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;").replaceAll("'", "&#39;") ?? token);
}
export function sanitizedFragment(source, markdown = false) {
  return DOMPurify.sanitize(
    markdown ? markdownHtml(source) : source,
    {
      ALLOWED_TAGS: tags,
      ALLOWED_ATTR: [],
      FORBID_CONTENTS: [
        "script",
        "style",
        "iframe",
        "object",
        "embed",
        "svg",
        "math",
        "nav",
        "footer",
        "form",
        "button",
        "select",
        "textarea",
        "template",
        "noscript",
      ],
      RETURN_DOM_FRAGMENT: true,
    },
  );
}
function markdownReadingText(element) {
  if (!element.querySelector("code")) return element.textContent.trim();
  const copy = element.cloneNode(true);
  for (const code of copy.querySelectorAll("code")) {
    const text = code.textContent;
    let width = 1;
    for (const run of text.matchAll(/\x60+/g)) width = Math.max(width, run[0].length + 1);
    const ticks = "\x60".repeat(width);
    code.textContent = ticks + text + ticks;
  }
  return copy.textContent.trim();
}
export function textDocument(source, name = "未命名文字", kind = "md") {
  if (kind === "markdown") kind = "md";
  if (source.length > 250000)
    throw new Error("文本超过 250,000 字符，请分成较小文件。");
  const root = document.createElement("article");
  root.className = "prose";
  if (kind === "txt" || kind === "ocr") {
    for (const text of source.split(/\n\s*\n/)) {
      const p = document.createElement("p");
      p.textContent = text;
      root.append(p);
    }
  } else root.append(sanitizedFragment(source, kind === "md"));
  const selector =
    "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,td,th,div,section,article";
  // Preserve text beside nested blocks, such as a list label before a child list.
  for (const container of [
    root,
    ...root.querySelectorAll("div,section,article,li,blockquote,td,th"),
  ].reverse()) {
    let inline = [];
    const flush = () => {
      if (inline.some((n) => n.textContent.trim())) {
        const p = document.createElement("p");
        container.insertBefore(p, inline[0]);
        p.append(...inline);
      }
      inline = [];
    };
    for (const node of [...container.childNodes]) {
      if (node.nodeType === 1 && node.matches(selector + ",ul,ol,table,hr"))
        flush();
      else inline.push(node);
    }
    flush();
  }
  const readText = kind === "md" ? markdownReadingText : undefined;
  const tables = new Map([...root.querySelectorAll('table')].map(table => [table, readTableData(table, { readText })]).filter(([, data]) => data));
  let elements = [...root.querySelectorAll(selector + ',table')].filter(
    el => tables.has(el) || (!tables.has(el.closest('table')) && !el.querySelector(selector) && el.textContent.trim()),
  );
  if (!elements.length && root.textContent.trim()) {
    const p = document.createElement("p");
    p.textContent = root.textContent;
    root.replaceChildren(p);
    elements = [p];
  }
  const id = "doc-" + ++serial,
    blocks = elements.map((el, i) => {
      el.classList.add("read-block");
      el.dataset.block = String(i);
      const code = el.tagName === "PRE";
      const raw = readText && !code ? readText(el) : el.textContent.trim();
      return {
        raw: kind === "md" && el.closest("blockquote") ? raw.replace(/^\[![\w-]+\][+-]?[ \t]*/, "") : raw,
        el,
        kind: tables.has(el) ? 'table' : code ? "code" : "text",
        ...(tables.has(el) ? { table: tables.get(el) } : {}),
      };
    });
  const outline = blocks.flatMap((b, i) =>
    /^H[1-6]$/.test(b.el.tagName)
      ? [{ title: b.el.textContent.trim().replace(/\s+/g, " "), level: Number(b.el.tagName[1]), block: i, el: b.el }]
      : [],
  );
  return {
    id,
    name,
    kind,
    root,
    blocks,
    outline,
    dispose() {
      root.remove();
    },
  };
}
export function selectionQueue(doc, snapshot, settings, from = false) {
  if (doc.complete === false) throw new Error("PDF 仍在解析，请等待完成后朗读。");
  if (!snapshot?.text?.trim()) throw new Error("请先在正文中选中文字。");
  if (doc.kind === "pdf")
    return queueBlocks(doc, selectedPdfBlocks(doc, snapshot, from), settings);
  const range = snapshot.range;
  if (!range || range.collapsed || !doc.root.contains(range.startContainer) ||
      !doc.root.contains(range.endContainer) || (snapshot.docId != null && snapshot.docId !== doc.id))
    throw new Error("选区已失效，请重新选择。");
  const selected = [];
  for (const [i, b] of doc.blocks.entries()) {
    if (!range.intersectsNode(b.el)) continue;
    const part = b.el.ownerDocument.createRange();
    part.selectNodeContents(b.el);
    if (b.el.contains(range.startContainer))
      part.setStart(range.startContainer, range.startOffset);
    if (b.el.contains(range.endContainer))
      part.setEnd(range.endContainer, range.endOffset);
    if (!part.toString().trim()) continue;
    if (from) part.setEnd(b.el, b.el.childNodes.length);
    const prefix = part.cloneRange();
    prefix.setStart(b.el, 0);
    prefix.setEnd(part.startContainer, part.startOffset);
    const length = Math.max(1, b.el.textContent.length), start = prefix.toString().length;
    const common = part.commonAncestorContainer;
    const inlineCode = (common.nodeType === 1 ? common : common.parentElement)?.closest("code");
    const raw = doc.kind === "md" && !b.table && !inlineCode
      ? markdownReadingText(part.cloneContents()) : rangeReadingText(part);
    selected.push({ raw, index: i, explicitSelection: true, literal: !!inlineCode || b.kind === "code",
      sourceStart: start / length, sourceEnd: (start + part.toString().length) / length });
    if (from) {
      for (let j = i + 1; j < doc.blocks.length; j++) selected.push({ ...doc.blocks[j], index: j });
      break;
    }
  }
  if (!selected.length) throw new Error("选区已失效，请重新选择。");
  return queueBlocks(doc, selected, settings);
}
// Keep only text/geometry, not PDF.js operator lists (which may contain images).
// The table settings can still be changed after the document has loaded.
export function pdfPageLayout(items, viewport, pageNumber, base, operators, OPS) {
  const evidence = operators && core.pdfPageBounds(viewport) ? core.pdfDrawingEvidence(operators, OPS) : null;
  const layout = pdfFootnotes.markFootnotes(base, items, viewport, pageNumber, evidence?.rules);
  if (!evidence) return { layout };
  const bars = pdfBars.pdfBarOffsets(items, operators, OPS, evidence);
  if (!core.needsGraphics(layout)) return { layout, bars };
  const marks = (academicTableMode, academicTableRepeatHeaders) => core.paperChanges(
    layout, items, operators, OPS, { academicTableMode, academicTableRepeatHeaders }, evidence);
  const paper = marks("all", true);
  if ([...paper.values()].some(mark => mark.kind === "table")) {
    const once = marks("all", false), smart = marks("smart", true);
    for (const [line, mark] of paper) {
      if (mark.kind !== "table") continue;
      mark.once = once.get(line)?.text ?? mark.text;
      mark.skipSmart = smart.get(line)?.text === "";
    }
  }
  return { layout, bars, paper };
}
export async function readFile(file, signal, onprogress = () => {}, onpreview = () => {}) {
  throwIfAborted(signal);
  const ext = file.name.split(".").pop().toLowerCase();
  if (!["md", "markdown", "txt", "html", "htm", "pdf"].includes(ext))
    throw new Error("仅支持 Markdown、PDF、HTML 和 TXT 文件。");
  if (file.size > (ext === "pdf" ? 30 * 1024 * 1024 : 1024 * 1024))
    throw new Error("文件过大。PDF 上限 30 MiB，文本文件上限 1 MiB。");
  if (ext !== "pdf")
    return textDocument(
      await awaitActive(signal, () => file.text()),
      file.name,
      ["html", "htm"].includes(ext) ? "html" : ext === "txt" ? "txt" : "md",
    );
  const { getDocument, TextLayer, OPS } = await awaitActive(signal, loadPdfRuntime);
  const bytes = await awaitActive(signal, () => file.arrayBuffer());
  throwIfAborted(signal);
  const task = getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    cMapUrl: new URL("./cmaps/", location.href).href,
    cMapPacked: true,
    standardFontDataUrl: new URL("./standard_fonts/", location.href).href,
    wasmUrl: new URL("./wasm/", location.href).href,
  });
  let destruction;
  const disposeTask = () => destruction ||= Promise.resolve().then(() => task.destroy()).catch(() => {});
  const abort = () => { void disposeTask(); };
  signal.addEventListener("abort", abort, { once: true });
  let pdf, partial;
  try {
    pdf = await awaitActive(signal, () => task.promise);
    if (pdf.numPages > 120) throw new Error("PDF 超过 120 页，请先拆分。");
    const root = document.createElement("article");
    root.className = "pdf-pages";
    const doc = {
      id: "doc-" + ++serial,
      name: file.name,
      kind: "pdf",
      root,
      blocks: [],
      outline: [],
      pages: [],
      pdf,
      languageText: "",
      observer: null,
      TextLayer,
      complete: false,
      totalPages: pdf.numPages,
    };
    partial = doc;
    doc.dispose = () => {
      doc.epoch = (doc.epoch || 0) + 1;
      doc.observer?.disconnect();
      for (const p of doc.pages) {
        p.renderTask?.cancel();
        p.textLayer?.cancel();
      }
      root.remove();
      void disposeTask();
    };
    let characters = 0;
    for (let number = 1; number <= pdf.numPages; number++) {
      throwIfAborted(signal);
      const page = await awaitActive(signal, () => pdf.getPage(number)),
        content = await awaitActive(signal, () => page.getTextContent()),
        viewport = page.getViewport({ scale: 1 });
      characters = countPdfText(content.items, characters);
      const base = singleItemLayout(core.separateAbstract(core.extractPdfTextLayout(content.items, { viewport }), content.items), content.items);
      let data;
      if (OPS && page.getOperatorList && core.pdfPageBounds(viewport) &&
          (core.needsGraphics(base) || pdfFootnotes.needsFootnoteRules(base, viewport, number) ||
           content.items.some(i => /[\u{1d400}-\u{1d7ff}]/u.test(i.str)))) {
        try {
          const operators = await awaitActive(signal, () => page.getOperatorList());
          data = pdfPageLayout(content.items, viewport, number, base, operators, OPS);
        }
        catch(error) { if (error.name==='AbortError') throw error; }
      }
      const { layout, bars, paper } = data || pdfPageLayout(content.items, viewport, number, base);
      const fonts = pdfMath.pdfFontNames(page, content.items);
      const pageData = {
        pageNumber: number,
        sourceViewport:viewport,
        text: layout.text,
        layout,
        items: content.items,
        fonts, paper, bars,
        edgeCandidates: pdfHeaders.edgeCandidates(layout, content.items, viewport),
      };
      doc.pages.push(pageData);
      const box = document.createElement("section");
      box.className = "pdf-page";
      box.style.aspectRatio = `${viewport.width}/${viewport.height}`;
      box.style.width = `${viewport.width}px`;
      box.setAttribute("aria-label", `第 ${number} 页`);
      const loading = document.createElement("div");
      loading.className = "pdf-loading";
      loading.textContent = `第 ${number} 页`;
      box.append(loading);
      root.append(box);
      const label = document.createElement("p");
      label.className = "pdf-label";
      label.textContent = `${number} / ${pdf.numPages}`;
      root.append(label);
      const sizes = content.items
          .map((i) => Math.abs(i.height || 0))
          .filter((n) => n > 0)
          .sort((a, b) => a - b),
        lineHeight = sizes[Math.floor(sizes.length / 2)] || 12;
      const edges = new Set(pageData.edgeCandidates.map(candidate => layout.lines[candidate.index]));
      let group = [];
      const flush = () => {
        if (!group.length) return;
        const lines = group;
        group = [];
        doc.blocks.push({
          raw: lines
            .map((l) => l.text)
            .join("\n")
            .replace(/([A-Za-z])-\n(?=[a-z])/g, "$1"),
          pageData,
          page: number,
          el: box,
          lines,
          rects: lines.map((l) => [
            l.xMin,
            l.y - (l.height || lineHeight) * 0.2,
            l.xMax,
            l.y + (l.height || lineHeight),
          ]),
        });
      };
      for (const line of layout.lines) {
        const previous = group.at(-1);
        const table = paper?.get(line)?.source;
        if (table) {
          if (paper.get(previous)?.source !== table) flush();
          group.push(line);
          continue;
        }
        if (
          previous &&
          (paper?.get(previous)?.source || edges.has(previous) || edges.has(line) ||
            previous.footnote !== line.footnote ||
            Math.abs(previous.xMin - line.xMin) > 50 ||
            previous.y - line.y > lineHeight * 2 ||
            line.y > previous.y + lineHeight)
        )
          flush();
        group.push(line);
        if (
          /[。.!?！？]$/.test(line.text) ||
          group.map((l) => l.text).join("").length > 420
        )
          flush();
      }
      flush();
      mapPdfItems(doc, pageData);
      if (!doc.languageText) doc.languageText = layout.text;
      pageData.box = box;
      pageData.content = content;
      pageData.page = page;
      doc.outline.push({
        pageShortcut: true,
        title: `第 ${number} 页`,
        level: 1,
        block: Math.max(
          0,
          doc.blocks.findIndex((b) => b.page === number),
        ),
        el: box,
      });
      onprogress(number, pdf.numPages);
      onpreview(doc);
      // Yield to Stop and other input between pages, even for cached documents.
      await awaitActive(signal, () => new Promise(resolve => setTimeout(resolve, 0)));
    }
    if (!doc.blocks.some((b) => b.raw.trim()))
      throw new Error("此 PDF 没有可提取文字，可能需要先进行 OCR。");
    const repeated = pdfHeaders.recurringEdges(doc.pages);
    for (const page of doc.pages) {
      const filtered = pdfHeaders.filterPageHeaders(page, repeated);
      const retained = new Set(filtered.layout.lines);
      for (const line of page.layout.lines) line.runningHeader = !retained.has(line);
    }
    const bookmarks = await awaitActive(signal, () => resolvePdfBookmarks(pdf, signal));
    const chapters = inferPdfChapters(doc, bookmarks);
    if (chapters.length) doc.outline = chapters;
    doc.complete = true;
    throwIfAborted(signal);
    return doc;
  } catch (error) {
    partial?.dispose();
    await disposeTask();
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
export function renderPdf(doc, reader, onrender, onerror) {
  if (doc.width !== reader.clientWidth || doc.renderZoom !== (doc.zoom || 1)) {
    doc.width = reader.clientWidth;
    doc.renderZoom = doc.zoom || 1;
    doc.epoch = (doc.epoch || 0) + 1;
    doc.renderedPages = [];
    for (const p of doc.pages) {
      p.renderTask?.cancel();
      p.textLayer?.cancel();
      p.rendered = false;
      p.rendering = false;
      p.viewport = null;
      p.overlay = null;
      p.box.replaceChildren();
      p.box.style.width = `${p.page.getViewport({ scale: 1 }).width}px`;
      p.box.style.height = "";
    }
  }
  const draw = async (p) => {
    if (p.rendering || p.rendered) return;
    p.rendering = true;
    const epoch = doc.epoch;
    try {
      const padding = getComputedStyle(doc.root),
        available =
          reader.clientWidth -
          parseFloat(padding.paddingLeft) -
          parseFloat(padding.paddingRight);
      const scale =
          Math.min(1.5, available / p.page.getViewport({ scale: 1 }).width) *
          (doc.zoom || 1),
        viewport = p.page.getViewport({ scale: Math.max(0.2, scale) }),
        ratio = Math.min(2, devicePixelRatio || 1);
      p.viewport = viewport;
      p.box.style.width = `${viewport.width}px`;
      p.box.style.height = `${viewport.height}px`;
      p.box.style.setProperty("--total-scale-factor", viewport.scale);
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width * ratio);
      canvas.height = Math.ceil(viewport.height * ratio);
      const text = document.createElement("div");
      text.className = "textLayer";
      text.style.setProperty("--scale-factor", viewport.scale);
      const overlay = document.createElement("div");
      overlay.className = "pdf-overlay";
      overlay.setAttribute("aria-hidden", "true");
      p.box.replaceChildren(canvas, text, overlay);
      p.overlay = overlay;
      p.renderTask = p.page.render({
        canvasContext: canvas.getContext("2d"),
        viewport,
        transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0],
      });
      await p.renderTask.promise;
      if (epoch !== doc.epoch) return;
      p.textLayer = new doc.TextLayer({
        textContentSource: p.content,
        container: text,
        viewport,
      });
      await p.textLayer.render();
      if (epoch !== doc.epoch) return;
      const textItems = p.items
        .map((item, index) => ({ item, index }))
        .filter((r) => typeof r.item.str === "string");
      p.textLayer.textDivs.forEach((span, index) => {
        if (textItems[index])
          span.dataset.pdfItem = String(textItems[index].index);
      });
      p.rendered = true;
      doc.renderedPages.push(p);
      // Retain only a small page window; long PDFs must not accumulate canvases.
      while (doc.renderedPages.length > 4) {
        const old = doc.renderedPages.shift();
        old.textLayer?.cancel();
        old.box.replaceChildren();
        old.rendered = false;
        old.overlay = null;
      }
      onrender();
    } catch (error) {
      if (
        epoch === doc.epoch &&
        error.name !== "RenderingCancelledException" &&
        doc.root.isConnected
      )
        onerror("PDF 页面渲染失败，请重新打开该文件。");
    } finally {
      if (epoch === doc.epoch) p.rendering = false;
    }
  };
  doc.observer?.disconnect();
  doc.observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          const p = doc.pages.find((p) => p.box === e.target);
          if (p) void draw(p);
        }
    },
    { root: reader, rootMargin: "300px" },
  );
  for (const p of doc.pages) doc.observer.observe(p.box);
}
