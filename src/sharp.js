// How sharp the picture is drawn. Pixels are given up only when it is the
// graphics chip that makes frames late, by as much as is needed and no more, and
// come back once there is room. Going by the frame rate alone did not work: a
// screen that shows 60 never reads much over 59, so what one stutter took away
// was never given back, and a busy processor blurred the picture for nothing.
const LEAST = 0.75, KEEP = 90, SMOOTH = 1000 / 60;

export class Sharpness {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.timer = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.gpu = 0;              // milliseconds a picture takes the chip, smoothed; 0 not known
    this.gaps = new Float32Array(KEEP).fill(16.7);
    this.n = this.beat = 0;
    this.asked = null;
    this.open = false;
    this.since = 0;            // seconds since the last change
    this.wait = 3;             // how long to be sure before asking for more
    this.screen = SMOOTH;      // milliseconds from one picture to the next at best
  }

  // round the drawing of one picture: timed now and then, and read when it is ready
  begin() {
    const { gl, timer } = this;
    if (!timer || this.asked) return;
    if (++this.beat % 10) return;
    this.asked = gl.createQuery();
    this.open = true;
    gl.beginQuery(timer.TIME_ELAPSED_EXT, this.asked);
  }

  end() {
    const { gl, timer } = this;
    if (this.open) { gl.endQuery(timer.TIME_ELAPSED_EXT); this.open = false; return; }
    if (!this.asked || !gl.getQueryParameter(this.asked, gl.QUERY_RESULT_AVAILABLE)) return;
    const took = gl.getQueryParameter(this.asked, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(this.asked);
    this.asked = null;
    // one long one is a texture arriving, not the usual cost
    if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && took > 0) this.gpu = this.gpu ? this.gpu + (Math.min(took, this.gpu * 2) - this.gpu) * 0.12 : took;
  }

  // milliseconds since the frame before
  frame(gap) { this.gaps[this.n++ % KEEP] = Math.min(gap, 100); }

  // asked about once a second: the ratio to draw at, given the one it is at now
  want(ratio, most, dt, cap = 0) {
    this.since += dt;
    const least = Math.min(LEAST, most);
    if (ratio > most) return most;
    const sorted = [...this.gaps].sort((a, b) => a - b), usual = Math.max(SMOOTH, sorted[KEEP * 0.2 | 0]);
    // sixty a second is what pixels are given up for, not more; a slower screen
    // shows itself by falling short of that with the chip at rest
    if (usual < this.screen || (this.gpu && this.gpu < usual * 0.5)) this.screen = usual;
    const share = Math.max(cap ? 1000 / cap : 0, this.screen), late = sorted.filter((g) => g > share * 1.5).length / KEEP;
    const cost = this.gpu || share * (late > 0.2 ? 1.2 : late > 0.02 ? 0.85 : 0.6);
    if (late > 0.1 && cost > share * 0.82 && ratio > least && this.since > 1.4) {
      this.#changed(true);
      return Math.max(least, Math.min(ratio - 0.05, ratio * Math.sqrt(share * 0.78 / cost)));
    }
    if (ratio < most && late < 0.06 && this.since > this.wait) {
      const room = Math.min(ratio + 0.15, ratio * Math.sqrt(share * 0.8 / cost)), next = room > most - 0.05 ? most : room;
      if (next > ratio + 0.03 || (next === most && room >= ratio)) { this.#changed(false); return next; }
    }
    return ratio;
  }

  // a rise that had to be taken back is not tried again so soon
  #changed(down) {
    if (down && this.rose && this.since < 8) this.wait = Math.min(60, this.wait * 2);
    else if (!down && this.since > 90) this.wait = 3;
    this.rose = !down;
    this.since = 0;
    this.gaps.fill(this.screen);
    // the cost is not the same at another size
    this.gpu = 0;
  }
}
