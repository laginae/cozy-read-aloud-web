import shared from "../vendor/mobile/preparation-pool.js";
import catalog from "@laginae/note-reader-core/speech-catalog";
export const { PlaybackTimings } = shared;
const fields = ["engine", "key", "model", "onlineVoice", "consent", "strictSpeechRoutes"];
// 刷新会更换目录对象，过期时也不再接受此前的严格路由。
const routes = s => s.strictSpeechRoutes === true ? catalog.currentCatalog() : undefined;
export const onlineSnapshot = s => ({
  ...Object.fromEntries(fields.map(k => [k, s[k]])),
  routes: routes(s),
});
export const sameConfiguration = (snapshot, live) =>
  fields.every(k => snapshot[k] === live[k]) && snapshot.routes === routes(live);
export const audioKey = (text, s) => JSON.stringify([
  s.model, s.onlineVoice, text, s.strictSpeechRoutes === true, routes(s)?.get(s.model?.trim())?.tags,
]);

// Cancelled operations retain their slot until settled. No credentials in keys.
export class AudioPreparation {
  #authorization;
  constructor(settings, cache, fetcher, timings, request, validate) {
    Object.assign(this, { settings, cache, fetcher, timings, request, validate });
    this.epoch = 0;
    this.operations = new Map();
    this.speculative = new Set();
    this.failures = new Map();
    this.pool = new shared.PreparationPool({ maxEntries: 0, timings });
  }
  select(key) {
    this.selectedKey = key;
    this.pool.select(key);
    for (const [other, operation] of this.operations) if (other !== key) this.cancelOperation(other, operation);
  }
  cancelOperation(key, operation) {
    const entry = this.pool.entries.get(key);
    if (entry?.background) this.timings.count("cancelledPrefetchRequests");
    if (entry) this.pool.drop(entry);
    this.operations.delete(key);
    operation.abort.abort();
  }
  cancel() {
    this.epoch++;
    this.selectedKey = null;
    this.failures.clear();
    for (const [key, operation] of this.operations) this.cancelOperation(key, operation);
    this.pool.clear();
  }
  pause(paused) {
    this.pool.pause(paused);
    if (paused) for (const [key, operation] of this.operations)
      if (this.pool.entries.get(key)?.background) this.cancelOperation(key, operation);
  }
  clearCache() {
    this.cancel();
    this.#authorization = null;
    for (const key of this.speculative) this.timings.count("unusedPrefetchSegments");
    this.speculative.clear();
    this.cache.clear();
  }
  current() {
    return !this.#authorization || sameConfiguration(this.#authorization, this.settings);
  }
  async prepare(text, settings, background = false) {
    if (!this.current()) this.clearCache();
    const snapshot = onlineSnapshot(settings);
    this.validate(text, snapshot);
    if (!sameConfiguration(snapshot, this.settings)) throw new Error("语音设置已改变，请重新开始。");
    this.#authorization = snapshot;
    const key = audioKey(text, snapshot), epoch = this.epoch;
    if (this.failures.has(key)) throw this.failures.get(key);
    if (!background && this.speculative.delete(key)) this.timings.count("prefetchUsed");
    if (this.cache.has(key)) {
      this.timings.count("cacheHit");
      const value = this.cache.get(key);
      this.cache.delete(key); this.cache.set(key, value);
      return value;
    }
    const valid = () => epoch === this.epoch && sameConfiguration(snapshot, this.settings);
    const phase = value => { if (!background && valid() && this.selectedKey === key) this.onphase?.(value); };
    phase("queue");
    return this.pool.get(key, async () => {
      const abort = new AbortController(), operation = { abort };
      this.operations.set(key, operation);
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; abort.abort(); }, 60000);
      const started = this.timings.now();
      this.timings.count(background ? "prefetchRequests" : "foregroundRequests");
      this.timings.counts.synthesizedCharacters = (this.timings.counts.synthesizedCharacters || 0) + text.length;
      try {
        phase("request");
        if (!valid() || abort.signal.aborted) throw new DOMException("Preparation cancelled", "AbortError");
        const blob = await this.request(text, snapshot, abort.signal, this.fetcher, phase);
        if (!valid() || abort.signal.aborted) throw new DOMException("Preparation cancelled", "AbortError");
        this.timings.record("responseReady", this.timings.now() - started);
        this.cache.set(key, blob);
        if (this.pool.entries.get(key)?.background) this.speculative.add(key);
        while (this.cache.size > 8 || [...this.cache.values()].reduce((n,b) => n+b.size,0) > 20*1024*1024) {
          const oldest = this.cache.keys().next().value;
          if (this.speculative.delete(oldest)) this.timings.count("unusedPrefetchSegments");
          this.cache.delete(oldest);
        }
        return blob;
      } catch(error) {
        if (timedOut) error = new Error("语音合成等待超过 60 秒，已停止，没有自动重试。");
        if (valid() && (!abort.signal.aborted || timedOut) && background) this.failures.set(key, error);
        throw error;
      } finally {
        clearTimeout(timer);
        if (this.operations.get(key) === operation) this.operations.delete(key);
      }
    }, { background, valid });
  }
}
