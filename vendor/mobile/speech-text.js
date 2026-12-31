'use strict';
const { sanitizeAcademicTextForSpeech, sanitizeExtractedTextForSpeech } = require('@laginae/note-reader-core/text-cleaning');

function textKind(file, fallback = 'markdown') {
  const extension = String(file?.extension || '').toLowerCase();
  if (extension === 'pdf') return 'pdf';
  if (extension === 'html' || extension === 'htm') return 'html';
  if (extension === 'txt') return 'text';
  return fallback;
}

// The panel may have taken focus before the selection event fired. Capture
// editor text and coordinates together, not just the selected substring.
function editorSource(file, view, snapshot) {
  if (!file || view?.file !== file || (snapshot?.leaf && snapshot.leaf.view !== view)) return {};
  const editor = view.editor;
  const from = snapshot?.from ?? editor?.getCursor?.('from');
  return { sourceText: editor?.getValue?.(), sourceOffset: from && editor?.posToOffset?.(from) };
}

module.exports = { sanitizeAcademicTextForSpeech, sanitizeExtractedTextForSpeech, textKind, editorSource };
