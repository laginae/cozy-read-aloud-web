<img src="public/assets/cozy-cat.png" alt="CozyCat" width="80" align="right">

# CozyCat Read Aloud Web

Read Markdown, text-based PDFs, local HTML and plain text in your browser, without installing Obsidian. Optional local OCR also reads printed text from images and individual scanned PDF pages after review. Select a passage, listen, and follow its highlight in the reading view.

**[Open the web app](https://laginae.github.io/cozy-read-aloud-web/)** · [简体中文](README.zh-CN.md) · [Privacy](PRIVACY.md)

By **CozyCat Contributors** · formerly **Cozy Read Aloud Web**

**[0.8.0](RELEASE-0.8.0.md)** · Stop at a chapter boundary, keep hidden Markdown comments out of the outline and speech queue, and cancel online reading by revoking consent. Text already sent cannot be recalled.

**Full-body orange cat.** Choose the pet under Listening tools → Floating shortcuts to set size, motion, dragging and rest. In settings, preview natural pauses in prose or choose to keep punctuation or skip asides. Omitting asides can remove important information.

**OpenRouter.** Five additional presets: Qwen3 TTS, Chatterbox, Voxtral, Inworld and MAI-Voice 2.1. Refresh uses public metadata only, without keys or text. Strict filtering needs a fresh catalog (one hour). In [privacy settings](https://openrouter.ai/settings/privacy), choose ZDR only for both groups and disable content logging and sharing. [No training does not mean zero retention](https://openrouter.ai/docs/guides/features/zdr).

## Start Reading

Open **Listening tools** (repeat icon above the reader) to preview a PDF page or the selected text on your device. Select **Shadowing**, choose the repeats and pause, then press Play. For a whole selection loop, select the passage first. Up to three optional floating shortcuts can be enabled here. They stay hidden by default.

**Listening tools → Floating shortcuts → Playback button** offers static and animated cat icons and a full-body cat. It can appear on its own or beside up to three shortcuts. The default is unchanged. The animated style respects reduced motion. Only the opt-in preferences feature remembers your choice across visits.

<img src="docs/images/full-cat-demo.gif" width="336" alt="The orange cat listens, opens its eyes on pause, then rests on the book in light and dark themes">

Light and dark backgrounds, with the playback indicator on the right. The demo shortens the wait. With rest enabled, the cat settles down after 30 seconds on pause.

Shadowing is off by default and applies to one reading. New sentences may require extra initial requests. Repeats use the current in-memory audio cache; missing audio stops a loop instead of silently paying for it again. System speech uses the browser voice on each pass. Long sentences may be split. A preview never calls a voice service.

1. Open a file or paste text. The built-in sample is fictional and safe to try.
2. Press Play for the whole document. To read a passage, select text and choose **只读选中内容** (selection only) or **从选中位置继续** (continue from selection).
3. Use the outline to navigate or start at a heading/page. On desktop, the optional reading context menu provides the same selection actions.

Use the language icon in the top toolbar to switch between English and Simplified Chinese, or choose a language in Reading settings. This changes the interface only, not document text, the selected voice or playback. The choice is saved only when **Remember reading preferences** is enabled. System speech works with voices exposed by your browser/operating system; voice availability and network use vary. No API key is needed for system speech.

## Reading Controls

- **0.4.2:** Compare function, interval and table wording in the local settings preview. Changing a reading preference keeps a selection scoped; Play asks for a new selection if it is no longer valid.

- **0.4.1 tables:** **Reading settings > Repeat table headers for each row** is on by default. Disable it to hear column headings once, then row numbers and values. Smart / All / Skip remains independent; unknown PDF layouts and partial selections are not expanded. [Release notes](RELEASE-0.4.1.md).
- Markdown, PDF, HTML and TXT import; paste, drag-and-drop and up to eight open documents.
- PDF text selection and continuation use original text-item positions, including repeated passages. Selections survive zoom changes. No OCR is performed.
- Paragraph/selection highlighting, optional automatic following, outline search and chapter/page playback.
- PDF first-page preview while later pages are extracted. Reading and export wait for the complete document; Stop discards the unfinished import.
- Conservative repeated-header/footer filtering and body/footnotes/both modes. Explicit selection-only reading retains chosen headers and footnotes.
- Source-ordered following within long passages and across columns/pages. Online audio uses approximate position from elapsed audio, not word timestamps; browser speech uses boundary events when available. Manual scrolling suspends following for four seconds.
- Pause, resume, skip, adjust speed or volume, and stop after 15, 30 or 60 minutes or at the end of a chapter. Without a mapped heading, playback stops after the current segment. Optional leveling only attenuates loud online audio and never changes exports.
- PDF zoom, text size and dark appearance. Responsive desktop, tablet and phone layouts.
- Academic formula cleanup reuses the existing plugin algorithms. Complex PDF fonts/layouts can still require correction.
- Optional OpenRouter speech with explicit consent, in-memory credentials, mandatory ZDR routing and bounded session audio caching.
- Five-second backward/forward controls for online audio. Native system speech does not expose a seekable audio timeline.
- WAV audio export from the current reading scope, with separate cost confirmation, progress and cancellation. System speech cannot export audio.

## Online Speech and Export

Choose OpenRouter in settings, provide your own model ID, compatible voice ID and API key, then authorize online processing. The displayed example is not a guarantee of provider availability. The browser must be allowed to call the API using CORS. The app does not use a relay server and never embeds a shared key.

Requests include `provider.zdr: true` and `provider.data_collection: deny`. There is no weaker fallback or automatic retry. Account-level logging/sharing settings and provider policies still matter; see [Privacy](PRIVACY.md).

Optional **prepare the next segment** is off by default. When enabled, it prepares only the next segment within your chosen reading scope (at most 500 characters), with at most two requests in flight. It may reduce gaps but can incur charges for text you never listen to. Pausing, backgrounding, changing settings or stopping cancels pending work; requests already received may still be billed. Returning to the foreground does not resume automatically.

The player distinguishes waiting for a request slot, synthesis, receiving audio and preparing playback. After failure, Retry targets the current passage and reuses prepared audio where possible; a new request may incur charges. Settings also provide a local waiting-time summary: playback-event timings and request/cache counters, without text, filenames, model IDs or credentials. These are browser-event measurements, not a recording of audible speaker output.

Export is limited to **40 segments, 8,000 characters and five minutes** per operation. It reuses cached audio where available, otherwise makes sequential speech requests after confirmation. Output is a 1x, mono, 22.05 kHz PCM WAV. Canceling cannot undo charges for requests already sent. The downloaded file stays on your device.

## Current Boundaries

- This is an early web release, not full feature parity with the Obsidian plugins.
- Text files: at most 1 MiB / 250,000 characters. PDFs: at most 30 MiB / 120 pages.
- PDF code loads only when you open a PDF. Extraction is limited to 1,000,000 text characters across the document and 50,000 text-content items on one page. Over-limit documents are refused rather than partially narrated. These are post-extraction bounds, not a guarantee against every resource-heavy file.
- Stop cancels the current import and remaining files in its batch. Opening another file, switching to an existing document, or confirming pasted text prevents an older import from replacing the new document. Preview does not enable incomplete full-document reading or export.
- Optional OCR is off by default: enable it in settings, choose the scan icon, open a PDF/PNG/JPEG/WebP, recognize one page, and review the editable result. The approximately 10 MB worker/model resource pack loads only when recognition starts, is hash-checked, and never sends document pixels to a server. Recognition workers terminate after completion, cancellation or backgrounding. Online voices still send the text you read. [OCR details](docs/local-ocr.md).
- Password-protected PDFs, PDF forms, webpage-URL fetching, direct Copilot access, SAPI/OneCore/Edge executables and offline installation are not included. OCR is not precise source-image highlighting or mathematical/handwriting understanding.
- HTML is sanitized into a readable document; scripts, frames, forms, images, styling and external link targets are removed.
- Highlighting is passage-level, not word-synchronized. Complex columns, mathematical fonts and rotated text still need broader testing.
- Backgrounding the page pauses playback. Uninterrupted lock-screen playback is not promised.
- Documents, credentials and audio caches are kept in page memory. Reloading closes the session. Clear the audio cache in settings when needed.
- Remember reading preferences is optional and off by default. Only language, speed/volume, appearance, highlighting/following and reading filters are saved. Keys, documents, online permission, provider/model choices and speculative prefetch are never restored. Uncheck it to delete the saved preferences.

## Run Locally

Node.js 24 or later:

```sh
npm ci --ignore-scripts
npm test
npm run build
npm start
```

Open `http://127.0.0.1:5186`. The server listens only on this computer. Set `PORT` to use another port. PDF workers require HTTP(S), so do not open `index.html` using a `file:` URL.

Browser verification uses only generated public fixtures and mocked online speech:

```sh
npx playwright install chromium
npm run test:browser
```

The test expects the local server to be running. `BASE_URL` selects another deployment; `BROWSER_CHANNEL=msedge` uses installed Edge. GitHub Actions runs tests, builds and deploys only `dist/` to Pages. Test output, documents and credentials are never deployment inputs.

## More from CozyCat

[Obsidian desktop](https://github.com/laginae/note-reader-cosyvoice) · [Obsidian mobile](https://github.com/laginae/note-reader-mobile) · [Userscript](https://github.com/laginae/cozy-read-aloud-userscript) · [Qoder / VS Code](https://github.com/laginae/markdown-section-reader) · [CozyCat Reading Core](https://github.com/laginae/note-reader-core)

Shared source provenance is listed in [VENDORED.md](VENDORED.md). The web adapter is MIT-licensed; bundled third-party code retains its respective licenses. See [validation](VALIDATION.md) for tested and untested boundaries. Report bugs using non-sensitive examples, never private documents or API keys.
