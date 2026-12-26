import core from "@laginae/note-reader-core/practice";

// One run owns its timers. Audio never enters this object, and repeating is
// permitted only while the host can still supply the prepared unit.
export class ListeningPractice extends core.Practice {
  constructor(options, selection = false) {
    super(options, selection);
    if (options?.mode === "selection" && !selection)
      throw Error("请先选择只读选中内容。 / Choose selection only.");
    this.visited = new Set();
  }
  plan(items, index = 0) {
    if (!this.sentences) return { items, index };
    let first = 0;
    const queue = [];
    items.forEach((item, i) => {
      if (i === index) first = queue.length;
      const sentences = core.practiceSentences(item.text);
      let cursor = 0;
      for (const text of sentences) {
        const start = item.text.indexOf(text, cursor);
        cursor = start + text.length;
        const unit = { ...item, text, originalIndex: i };
        const scale=(item.sourceEnd ?? 1)-(item.sourceStart || 0);
        unit.sourceStart=(item.sourceStart || 0)+scale*start/item.text.length;
        unit.sourceEnd=(item.sourceStart || 0)+scale*cursor/item.text.length;
        if (item.rects?.length && sentences.length > 1) {
          const scale = item.rects.length / item.text.length;
          unit.rects = item.rects.slice(Math.floor(start * scale), Math.ceil(cursor * scale));
        }
        queue.push(unit);
      }
    });
    return { items: queue, index: first };
  }
  began(index) {
    this.visited.add(index);
    this.since = Date.now();
    this.ms = 0;
  }
  pause(value) {
    super.pause(value);
    if (this.waiting) return;
    if (value && this.since != null) {
      this.ms += Date.now() - this.since;
      this.since = null;
    } else if (!value && this.since == null) this.since = Date.now();
  }
  move() {
    this.interrupt();
    this.pass=1;
    this.since=null;
  }
  async after(index, items, ready, changed, duration) {
    const measured = this.ms + (this.since == null ? 0 : Date.now() - this.since);
    this.since=null;
    const ms = Number.isFinite(duration) && duration>0 ? duration : measured;
    if (this.mode === "selection") {
      this.selectionMs += ms;
      if (index === items.length-1) {
        let missing = false;
        const again = await this.repeatSelection(() => items.every((_,i)=>this.visited.has(i) && ready(i)), () => { missing=true; }, changed);
        if (missing) throw Error(missingAudio);
        return again ? 0 : items.length;
      }
    } else if (this.sentences && this.pass<this.count) {
      const gap=this.wait(this.gapMs(ms));
      changed();
      if (await gap) {
        if (!ready(index)) throw Error(missingAudio);
        this.pass++;
        return index;
      }
    }
    this.pass=1;
    return index+1;
  }
}
export const missingAudio = "练习音频已清理，已停止，未重新合成。 / Practice audio unavailable. Stopped without resending.";
