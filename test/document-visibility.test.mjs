import test from 'node:test';
import assert from 'node:assert/strict';
import core from '@laginae/note-reader-core';
import { markdownHtml, pdfPageLayout, selectionQueue } from '../src/documents.js';
import { buildQueue, formatPreviewSample, queueBlocks } from '../src/speech-queue.js';
import { mapPdfItems } from '../src/pdf-selection.js';

const settings = { academic: true, mathMode: 'smart', mathLanguage: 'auto', tableMode: 'all' };
const speech = queue => queue.map(item => item.text).join(' ');

test('Markdown masks complete private spans before headings, tables and paragraphs are parsed', () => {
  const source = ['\uFEFF---', '# OMIT', 'title: OMIT', '...', '# Visible', 'Intro %% OMIT',
    '', '## OMIT', '', '| OMIT | X |', '| --- | --- |', '| OMIT | 4 |',
    '%%', '', '<!--', '## OMIT', '-->', 'End. %% OMIT'].join('\r\n');
  const html = markdownHtml(source);
  assert.doesNotMatch(html, /OMIT|<h2|<table/);
  assert.match(html, /<h1>Visible<\/h1>/);
  assert.match(html, /Intro[\s\S]*End\./);
  assert.equal(markdownHtml('---\ntitle: OMIT\n# OMIT'), '');
  assert.doesNotMatch(markdownHtml('Start. <!-- OMIT\n\n# OMIT'), /OMIT/);
  assert.match(markdownHtml('A %%12345%% B'), /A {11}B/);
  assert.match(markdownHtml('%% OMIT %% # Heading'), /<h1>Heading<\/h1>/);
  assert.match(markdownHtml('%% OMIT\nOMIT %% Tail.'), /<p>Tail\.<\/p>/);
  assert.match(markdownHtml('    Actual code'), /<pre><code>Actual code/);
});

test('Markdown protects math escapes and footnote text through Marked and formats preview as Markdown', () => {
  const html = markdownHtml('Value \\(x < y\\) and $a_i+b_i$[^1].\n\n[^1]: Example.');
  assert.match(html, /\\\(x &lt; y\\\) and \$a_i\+b_i\$/);
  assert.match(html, /Example\.<\/p>/);
  assert.doesNotMatch(html, /href=|<em>/);
  assert.equal(formatPreviewSample('A %% OMIT %% $x > 0$.[^1]\n\n[^1]: Note.', settings),
    'A x greater than 0.\nNote.');
  assert.match(formatPreviewSample('条件是 \\(x > 0\\)。', settings), /x 大于 0/);
});

test('extracted document types retain literal comment markers, YAML and the following text', () => {
  for (const kind of ['web', 'html', 'pdf', 'txt', 'ocr']) {
    for (const raw of ['100%% done.', '<!-- literal', '---\nname: visible\n---', '~~~']) {
      const text = raw + '\nAlways audible.';
      const doc = { kind, blocks: [{raw:text}] };
      assert.equal(speech(buildQueue(doc, settings)), text);
      const selected = queueBlocks(doc, [{raw:text, index:3, explicitSelection:true, sourceStart:.25, sourceEnd:.75}], settings);
      assert.equal(speech(selected), text);
      assert.equal(selected[0].sourceStart, .25);
      assert.equal(selected.at(-1).sourceEnd, .75);
    }
  }
});

const item = (str,x,y,size=10) => ({str,width:40,height:size,transform:[size,0,0,size,x,y]});
const ops = {constructPath:1, moveTo:2, lineTo:3};
const viewport = {width:400,height:600};
function analyze(items, rules) {
  const base = core.extractPdfTextLayout(items, { viewport });
  const list = {fnArray:rules.map(()=>1),argsArray:rules.map(coords=>[[2,3],coords])};
  return pdfPageLayout(items, viewport, 1, base, list, ops);
}

test('PDF table settings reformat complete rows, not a selected cell or its rectangle', () => {
  const items = [item('Table 2',20,360),item('City',20,330),item('Count',130,330),
    item('West',20,300),item('17',130,300),item('East',20,270),item('53',130,270)];
  const data = analyze(items, [350,320,250].map(y=>[15,y,235,y]));
  const pageData = { ...data, items, text:data.layout.text };
  const lines = data.layout.lines.slice(1);
  const raw = lines.map(line=>line.text).join('\n');
  const doc = {id:'sample',kind:'pdf',blocks:[{pageData, lines, raw}]};
  const rows = buildQueue(doc, settings);
  assert.match(speech(rows), /City: West; Count: 17/);
  assert.deepEqual(rows[1].rects, [[15,285,235,320]]);
  assert.match(speech(buildQueue(doc, {...settings,academicTableRepeatHeaders:false})), /Row 1\. West; 17/);
  assert.deepEqual(buildQueue(doc, {...settings,tableMode:'skip'}), []);
  mapPdfItems(doc, pageData);
  const rects = [[21,300,58,309]];
  const snapshot = {docId:doc.id,text:'West',parts:[{block:0,itemIndex:3,start:0,end:4,rects}]};
  const selected = selectionQueue(doc, snapshot, {...settings,tableMode:'skip'});
  assert.equal(speech(selected), 'West');
  assert.deepEqual(selected[0].rects, rects);
  snapshot.parts[0].end = 100;
  assert.throws(()=>selectionQueue(doc, snapshot, settings, true), /失效/);
});

test('a short separator establishes a small footnote without suppressing neighboring body text', () => {
  const items = [item('Ordinary body.',20,400),item('Closing line.',20,110),item('1 Example note.',20,95,9.2)];
  const {layout} = analyze(items, [[20,102,90,102]]);
  assert.deepEqual(layout.lines.filter(l=>l.footnote).map(l=>l.text), ['1 Example note.']);
  assert.ok(!analyze(items, []).layout.lines.some(l=>l.footnote));
});
