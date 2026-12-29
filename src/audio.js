// Sound: a few recorded loops from the game, and the rest made on the spot.
import { settings } from './settings.js';

const KEY = 'freehaven.sound';

export class Sound {
  constructor() { this.muted = localStorage.getItem(KEY) !== '1'; }

  // returns whether the sound is now on
  toggle() {
    this.muted = !this.muted;
    localStorage.setItem(KEY, this.muted ? '0' : '1');
    if (this.muted) this.ctx?.suspend();
    else this.start();
    return !this.muted;
  }

  start() {
    if (this.muted) return;
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.out = ctx.createGain();
    this.out.gain.value = 0.7 * settings.values.volume;
    this.out.connect(ctx.destination);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const load = async (name) => ctx.decodeAudioData(await (await fetch(`/freehaven/assets/audio/${name}.wav`)).arrayBuffer());
    const loop = (buffer, volume) => {
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      src.buffer = buffer; src.loop = true; gain.gain.value = volume;
      src.connect(gain).connect(this.out); src.start();
      return { src, gain };
    };
    load('city_ambience').then((b) => loop(b, 0.35));
    load('engine_loop').then((b) => (this.engine = loop(b, 0)));
    load('footstep').then((b) => (this.step = b));
    load('body_hit').then((b) => (this.thud = b));
    load('crash_thud').then((b) => (this.crashed = b));
    // the siren: a two-tone oscillator, silent until wanted
    const osc = ctx.createOscillator(), gain = ctx.createGain(), wobble = ctx.createOscillator(), depth = ctx.createGain();
    osc.type = 'sawtooth'; osc.frequency.value = 820;
    wobble.type = 'square'; wobble.frequency.value = 0.8; depth.gain.value = 120;
    wobble.connect(depth).connect(osc.frequency);
    const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 1800;
    gain.gain.value = 0;
    osc.connect(soft).connect(gain).connect(this.out);
    osc.start(); wobble.start();
    this.siren = gain;
  }

  level(volume) { if (this.out) this.out.gain.value = 0.7 * volume; }

  pause(on) { if (this.ctx && !this.muted) on ? this.ctx.suspend() : this.ctx.resume(); }

  // `turning`: how fast the engine turns, as a share of the fastest it can
  drive(speed, throttle, inside, note = 1, turning = null) {
    if (!this.engine || this.muted) return;
    const t = this.ctx.currentTime;
    this.engine.gain.gain.setTargetAtTime(inside ? 0.22 + Math.abs(throttle) * 0.14 : 0, t, 0.08);
    // a note that climbs through each gear
    const gear = Math.min(5, Math.floor(speed / 9));
    this.engine.src.playbackRate.setTargetAtTime((turning != null ? 0.5 + turning * 1.15 : 0.65 + (speed / 9 - gear) * 0.75 + gear * 0.12) * note, t, turning != null ? 0.03 : 0.06);
  }

  // a train overhead: a low roll with the knock of the joints in it
  rumble(level, quick) {
    if (!this.ctx || this.muted || !this.noise) return;
    if (!this.train) {
      if (level < 0.01) return;
      const ctx = this.ctx, src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gain = ctx.createGain(), knock = ctx.createOscillator(), depth = ctx.createGain();
      src.buffer = this.noise; src.loop = true;
      low.type = 'lowpass'; low.frequency.value = 240; low.Q.value = 1.4;
      knock.type = 'sawtooth'; knock.frequency.value = 3; depth.gain.value = 0;
      knock.connect(depth).connect(gain.gain);
      gain.gain.value = 0;
      src.connect(low).connect(gain).connect(this.out);
      src.start(); knock.start();
      this.train = { low, gain, knock, depth };
    }
    const t = this.ctx.currentTime, { low, gain, knock, depth } = this.train;
    gain.gain.setTargetAtTime(level * 1.1, t, 0.12);
    depth.gain.setTargetAtTime(level * 0.45 * quick, t, 0.12);
    knock.frequency.setTargetAtTime(1 + quick * 3.4, t, 0.2);
    low.frequency.setTargetAtTime(160 + 620 * level + 220 * quick, t, 0.15);
  }

  // air let out of a nozzle: all breath, with a roar under it when it is the big ones
  hiss(level, roar = 0) {
    if (!this.ctx || this.muted || !this.noise) return;
    if (!this.air) {
      if (level < 0.01) return;
      const ctx = this.ctx, src = ctx.createBufferSource(), high = ctx.createBiquadFilter(), low = ctx.createBiquadFilter(), gain = ctx.createGain(), deep = ctx.createGain();
      src.buffer = this.noise; src.loop = true;
      high.type = 'bandpass'; high.frequency.value = 3200; high.Q.value = 0.5;
      low.type = 'lowpass'; low.frequency.value = 420;
      gain.gain.value = deep.gain.value = 0;
      src.connect(high).connect(gain).connect(this.out);
      src.connect(low).connect(deep).connect(this.out);
      src.start();
      this.air = { high, gain, deep };
    }
    const t = this.ctx.currentTime, { high, gain, deep } = this.air;
    gain.gain.setTargetAtTime(level * 0.5, t, 0.04);
    deep.gain.setTargetAtTime(roar * 1.2, t, 0.06);
    high.frequency.setTargetAtTime(2400 + 1500 * level, t, 0.05);
  }

  wail(level) { if (!this.muted) this.siren?.gain.setTargetAtTime(level * 0.09, this.ctx.currentTime, 0.2); }

  sample(buffer, volume, rate = 1) {
    if (!this.ctx || this.muted || !buffer || volume <= 0.01) return;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    src.buffer = buffer; src.playbackRate.value = rate; gain.gain.value = Math.min(1.2, volume);
    src.connect(gain).connect(this.out); src.start();
  }

  // near, it cracks; far off, it only rolls
  thunder(gap, outside = true) {
    const v = (outside ? 1 : 0.35) * Math.max(0.25, 1.2 - gap * 0.2);
    if (gap < 1.8) this.burst(v * 0.9, 0.25, 6000, 300);
    this.burst(v, 3.4, 420, 50);
    for (let i = 0; i < 4; i++) this.burst(v * (0.3 + Math.random() * 0.4), 1.2 + Math.random() * 1.6, 260 + Math.random() * 200, 45, 'lowpass', 0.4 + i * 0.7 + Math.random() * 0.5);
  }

  burst(volume, length, from, to, type = 'lowpass', delay = 0) {
    if (!this.ctx || this.muted || volume <= 0.01) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = this.noise;
    filter.type = type;
    filter.frequency.setValueAtTime(from, t);
    filter.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    src.connect(filter).connect(gain).connect(this.out);
    src.start(t, Math.random()); src.stop(t + length);
  }

  shot(weapon, far = 0) {
    const v = 1 / (1 + far / 14);
    const big = weapon === 'shotgun' ? 1.4 : weapon === 'rifle' ? 1.1 : 1;
    this.burst(v * 0.6 * big, weapon === 'shotgun' ? 0.45 : 0.2, weapon === 'rifle' ? 5200 : 3800, 260);
    this.tone(150 / big, v * 0.35 * big, 0.09, 45);          // the thump
    this.burst(v * 0.14 * big, 0.55 * big, 900, 120);        // and it comes back off the buildings
  }

  // a crack, the thump, the roll off the buildings and the bits coming down,
  // all late by the distance
  boom(far) {
    const v = 1 / (1 + far / 45), late = far / 343;
    this.burst(v * 1.4, 0.12, 9000, 900, 'lowpass', late);
    this.burst(v * 1.6, 2.4, 1100, 40, 'lowpass', late);
    this.tone(62, v * 1.1, 1.2, 22, late);
    this.burst(v * 0.7, 3.2, 320, 60, 'lowpass', late + 0.3);
    for (let i = 0; i < 9; i++) this.burst(v * 0.22, 0.09, 2600 + Math.random() * 2500, 700, 'bandpass', late + 0.5 + Math.random() * 1.6);
  }

  tone(freq, volume, length, to = freq, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator(), gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + length);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(this.out);
    osc.start(t); osc.stop(t + length);
  }

  ping() { this.tone(880, 0.18, 0.12); this.tone(1320, 0.18, 0.2, 1320, 0.07); }
  cash() { this.tone(1046, 0.16, 0.08); this.tone(1568, 0.16, 0.2, 1568, 0.06); }
  win() { [392, 523, 659, 784].forEach((f, i) => this.tone(f, 0.2, i === 3 ? 0.8 : 0.25, f, i * 0.16)); }
  lose() { [294, 277, 220].forEach((f, i) => this.tone(f, 0.2, 0.5, f, i * 0.25)); }
}
