import timer from '@laginae/note-reader-core/sleep-timer';
import gain from '@laginae/note-reader-core/playback-gain';

const gains = new WeakMap();

export function volumeSupported(probe) {
  try {
    probe.volume = 0.5;
    return probe.volume === 0.5;
  } catch { return false; }
}

export async function audioGain(blob, Decoder = globalThis.OfflineAudioContext) {
  if (!blob?.slice) return 1;
  if (gains.has(blob)) return gains.get(blob);
  try {
    // A WAV's declared data chunk must be intact. For compressed audio the
    // decoder uses only a short prefix; never hand playback's buffer to it.
    const wave = /^audio\/(?:x-)?wav(?:e)?(?:;|$)/i.test(blob.type);
    if (wave && blob.size > 24 * 1024 * 1024) return 1;
    const bytes = await (wave ? blob : blob.slice(0, 96 * 1024)).arrayBuffer();
    const value = await gain.estimateGain(bytes, Decoder);
    gains.set(blob, value);
    return value;
  } catch { return 1; }
}

// Map the visible outline to the actual speech queue, including selections,
// omitted blocks and split sentences. Page shortcuts are not chapters.
function timelineFor(queue, outline) {
  const chunks = queue.map(item => item.text);
  const result = { chunks, segmentOnly: true };
  const indices = new Set(outline.filter(o => Number.isInteger(o.block) && !o.pageShortcut).map(o => o.block));
  if (!indices.size) return result;
  const blocks = [], ranges = [];
  let end = 0;
  for (let i = 0; i < chunks.length; i++) {
    const start = end;
    end += chunks[i].replace(/\s/g, '').length;
    ranges.push({ start, end });
    if (indices.has(queue[i].block) && queue[i - 1]?.block !== queue[i].block)
      blocks.push({ kind: 'heading', start });
  }
  if (blocks.length) result.markdownSource = { mappingValid: true, ranges, blocks };
  return result;
}

export function bindSleep({ select, status, current, outline, notify, english = () => false }) {
  let timeline, owner;
  const active = p => ['playing', 'loading', 'paused'].includes(p?.status ?? p?.state);
  const items = p => p.items ?? p.queue;
  function frame() {
    const p = current();
    if (!owner || !active(p) || items(p) !== owner) return null;
    const audio = p.audio;
    timeline.segmentOnly = !audio;
    return { id: owner, timeline, index: p.index, audio, volume: (p.settings?.volume ?? 1) * (p.levelGain ?? 1) };
  }
  function refresh() {
    status.textContent = sleep.status(!english());
    status.hidden = !status.textContent;
  }
  function clear() {
    sleep.cancel();
    owner = timeline = null;
    select.value = '0';
    refresh();
  }
  const sleep = new timer.SleepTimer(frame, () => {
    clear();
    current().stop();
    notify(english() ? 'Sleep timer ended. Reading stopped.' : '已到定时时间，朗读已停止。');
  }, refresh);

  function sync() {
    const p = current();
    if (owner && !frame()) return clear();
    if (!active(p) || !items(p)?.[p.index]) return;
    if (sleep.job) return sleep.check();
    if (select.value === '0') return;
    owner = items(p);
    timeline = select.value === 'chapter' ? timelineFor(owner, outline() || []) : {};
    sleep.start(select.value === 'chapter' ? 'chapter' : Number(select.value));
  }
  select.onchange = () => {
    sleep.cancel();
    owner = timeline = null;
    refresh();
    sync();
  };
  return { sync, clear, refresh, ended: () => sleep.check(true),
    beyond: index => Boolean(sleep.job?.target && sleep.beyond(index)) };
}
