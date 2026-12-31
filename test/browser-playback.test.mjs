import test from 'node:test';
import assert from 'node:assert/strict';
import { bindSleep, volumeSupported, audioGain } from '../src/browser-playback.js';
import { ReaderPlayer } from '../src/player.js';

function fixture(t, outline = [{ block: 0 }, { block: 3 }]) {
  const select = { value: '0' }, status = {};
  const stops = [];
  const p = { status: 'playing', items: [0,1,1,2,3,4].map(block => ({ block, text:'word' })),
    index: 1, stop() { stops.push(this.index); this.status = 'idle'; } };
  const sleep = bindSleep({ select, status, current: () => p, outline: () => outline, notify() {} });
  t.after(sleep.clear);
  return { sleep, p, select, status, stops, set(value) { select.value = value; select.onchange(); } };
}

test('end of chapter stops before the next heading, including split blocks and prefetch', t => {
  const { sleep, p, set, stops, select } = fixture(t);
  set('chapter');
  assert.equal(sleep.beyond(3), false);
  assert.equal(sleep.beyond(4), true);
  assert.equal(sleep.ended(), false);
  p.index = 3;
  assert.equal(sleep.ended(), true);
  assert.deepEqual(stops, [3]);
  assert.equal(select.value,'0');
});

test('a page shortcut is not a chapter; the timer stops at the current segment', t => {
  const { sleep, status, set, stops } = fixture(t,[{ block:0, pageShortcut:true }]);
  set('chapter');
  assert.match(status.textContent,/本段/);
  assert.equal(sleep.ended(), true);
  assert.deepEqual(stops,[1]);
});

test('pending choice binds at startup; pause keeps the timer and a replacement queue cancels it', t => {
  const { sleep, p, status, set, select, stops } = fixture(t);
  p.status='ready';
  set('15');
  assert.equal(status.hidden,true);
  p.status='loading'; sleep.sync();
  assert.match(status.textContent,/15:00/);
  p.status='paused'; sleep.sync();
  assert.equal(status.hidden,false);
  p.items = [...p.items]; sleep.sync();
  assert.equal(status.hidden,true);
  assert.equal(select.value,'0');
  assert.deepEqual(stops,[]);
});

test('an expired minute timer stops before the player can issue another request', t => {
  t.mock.method(Date, 'now', () => 0);
  const { sleep, set, stops } = fixture(t);
  set('15');
  Date.now.mock.mockImplementation(() => 900001);
  assert.equal(sleep.ended(),true);
  assert.deepEqual(stops,[1]);
});

test('long PCM audio is attenuated without modifying the original, unsupported devices skip leveling', async () => {
  const bytes=Buffer.alloc(44+180000);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length-8,4); bytes.write('WAVEfmt ',8);
  bytes.writeUInt32LE(16,16); bytes.writeUInt16LE(1,20); bytes.writeUInt16LE(1,22);
  bytes.writeUInt32LE(16000,24); bytes.writeUInt32LE(32000,28);
  bytes.writeUInt16LE(2,32); bytes.writeUInt16LE(16,34); bytes.write('data',36);
  bytes.writeUInt32LE(bytes.length-44,40); bytes.fill(96,44);
  const blob=new Blob([bytes],{type:'audio/wav'});
  const value=await audioGain(blob);
  assert.ok(value > 0 && value < 1);
  assert.equal(await audioGain(blob),value);
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()),bytes);
  assert.equal(await audioGain(new Blob(['short'])),1);
  assert.equal(volumeSupported(Object.freeze({ volume:1 })),false);
  assert.equal(volumeSupported({ volume:1 }),true);
});

test('speed-independent volume changes keep the attenuation', () => {
  const p = Object.assign(Object.create(ReaderPlayer.prototype), { settings:{}, audio:{}, levelGain:0.5 });
  p.setVolume(0.8);
  assert.equal(p.settings.volume,0.8);
  assert.equal(p.audio.volume,0.4);
});
