import test from "node:test";
import assert from "node:assert/strict";
import { exportAudio, exportSummary, encodeWav } from "../src/audio-export.js";
import { audioKey } from "../src/audio-preparation.js";
import catalog from "@laginae/note-reader-core/speech-catalog";

const online = () => ({
  engine: "openrouter", key: "sample-placeholder", consent: true,
  model: "example/model", onlineVoice: "example", strictSpeechRoutes: false,
});
const items = [{ text: "First sample." }, { text: "Second sample." }];
const response = () => new Response(new Uint8Array([1]), { headers: { "content-type": "audio/mpeg" } });
class Context {
  async decodeAudioData() {
    return { duration: 1 / 22050, length: 1, sampleRate: 22050, numberOfChannels: 1,
      getChannelData: () => new Float32Array([0]) };
  }
  async close() {}
}
test("export bounds refuse empty, oversized and unconfirmed batches before networking", async () => {
  for (const items of [
    [],
    Array.from({ length: 41 }, () => ({ text: "Public." })),
    [{ text: "x".repeat(8001) }],
  ])
    assert.throws(() => exportSummary(items));
  let calls = 0;
  await assert.rejects(
    exportAudio([{ text: "Public." }], {}, { fetcher: () => calls++ }),
  );
  assert.equal(calls, 0);
});
test("WAV contains a valid PCM header and clipped samples", async () => {
  const view = new DataView(
    await encodeWav([new Float32Array([-2, 0, 2])]).arrayBuffer(),
  );
  assert.equal(view.getUint32(24, true), 22050);
  assert.equal(view.getUint32(40, true), 6);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(48, true), 32767);
});
test("cancelled export never sends a request and closes its audio context", async () => {
  const c = new AbortController();
  c.abort();
  let closed = false,
    calls = 0;
  class Context {
    async close() {
      closed = true;
    }
  }
  await assert.rejects(
    exportAudio(
      [{ text: "Public." }],
      {
        engine: "openrouter",
        key: "public-placeholder",
        consent: true,
        model: "example",
        onlineVoice: "example",
      },
      { signal: c.signal, confirmed: true, Context, fetcher: () => calls++ },
    ),
  );
  assert.equal(calls, 0);
  assert.equal(closed, true);
});

test("an export never advances or completes after a consent, key or filter change", async () => {
  for (const change of [{ consent: false }, { key: "replacement" }, { strictSpeechRoutes: true }]) {
    const settings = online();
    let calls = 0, closed = 0;
    class ChangingContext extends Context {
      async decodeAudioData() {
        Object.assign(settings, change);
        return super.decodeAudioData();
      }
      async close() { closed++; }
    }
    await assert.rejects(exportAudio(items, settings, {
      signal: new AbortController().signal, confirmed: true, Context: ChangingContext,
      fetcher: async () => { calls++; return response(); },
      onprogress: () => assert.fail("unexpected progress"),
    }), { name: "AbortError" });
    assert.equal(calls, 1);
    assert.equal(closed, 1);
  }
});

test("export cancellation aborts the transport and rejects late success, including cached audio at close", async () => {
  const settings = online(), controller = new AbortController();
  let signal, finish;
  const running = exportAudio(items, settings, {
    confirmed: true, Context, signal: controller.signal,
    fetcher: (_, init) => new Promise(resolve => { signal = init.signal; finish = resolve; }),
  });
  controller.abort();
  assert.equal(signal.aborted, true);
  finish(response());
  await assert.rejects(running, { name: "AbortError" });
  const second = new AbortController();
  const cache = new Map(items.map(({ text }) => [audioKey(text, settings), new Blob(["sample"])]));
  class ClosingContext extends Context {
    async close() { second.abort(); }
  }
  await assert.rejects(exportAudio(items, settings, {
    confirmed: true, Context: ClosingContext, signal: second.signal, cache,
    fetcher: () => assert.fail("unexpected request"),
  }), { name: "AbortError" });
  const wav = await exportAudio(items, settings, {
    confirmed: true, Context, signal: new AbortController().signal, cache,
    fetcher: () => assert.fail("unexpected request"),
  });
  assert.equal(wav.size, 48);
});

test("strict export excludes relaxed cache entries and stops when its eligible routes change", async () => {
  const settings = online();
  const refresh = tag => catalog.refreshCatalog(async url => ({
    data: url.endsWith("/zdr")
      ? [{ model_id: settings.model, status: 0, tag, safety_retention: false },
         { model_id: settings.model, status: 0, tag: "excluded", safety_retention: true }]
      : [{ id: settings.model, supported_voices: [settings.onlineVoice] }],
  }));
  const cache = new Map([[audioKey(items[0].text, settings), new Blob(["sample"])]]);
  await refresh("sample-route");
  settings.strictSpeechRoutes = true;
  const sent = [];
  await assert.rejects(exportAudio(items, settings, {
    confirmed: true, Context, signal: new AbortController().signal, cache,
    fetcher: async (_, init) => {
      sent.push(JSON.parse(init.body));
      await refresh("different-route");
      return response();
    },
  }), { name: "AbortError" });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].input, items[0].text);
  assert.deepEqual(sent[0].provider, { zdr: true, data_collection: "deny", only: ["sample-route"] });
});

test("a bad cached export segment is removed without retrying or dropping good segments", async () => {
  const settings = online(), cache = new Map();
  for (const { text } of items) cache.set(audioKey(text, settings), new Blob(["sample"]));
  let calls = 0;
  const options = { confirmed: true, signal: new AbortController().signal, cache,
    fetcher: async () => { calls++; return response(); } };
  class BrokenContext extends Context {
    async decodeAudioData() { throw new Error("sample decoder details"); }
  }
  await assert.rejects(exportAudio(items, settings, { ...options, Context: BrokenContext }), /无法解码/);
  assert.equal(calls, 0);
  assert.deepEqual([...cache.keys()], [audioKey(items[1].text, settings)]);
  const wav = await exportAudio(items, settings, { ...options, Context });
  assert.equal(wav.size, 48);
  assert.equal(calls, 1);
});
