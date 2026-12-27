// The city's time. One second played is one minute there, so a day lasts
// twenty-four minutes. Sleeping, classes and shifts jump it forward.
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export class Clock {
  constructor(saved = {}) {
    this.minutes = saved.minutes ?? 9 * 60;      // since midnight
    this.day = saved.day ?? 0;
  }

  get hour() { return this.minutes / 60; }
  get weekday() { return this.day % 7; }
  get workday() { return this.weekday < 5; }
  // counts on for ever, for things that need to know how long ago
  get total() { return this.day * 1440 + this.minutes; }

  update(dt) { this.skip(dt); }

  skip(minutes) {
    this.minutes += minutes;
    while (this.minutes >= 1440) { this.minutes -= 1440; this.day++; }
  }

  // forward to the next time it is that hour
  until(hour) {
    const gap = (hour * 60 - this.minutes + 1440) % 1440 || 1440;
    this.skip(gap);
    return gap;
  }

  text() {
    const h = Math.floor(this.hour), m = Math.floor(this.minutes % 60);
    return `${DAYS[this.weekday]} ${String(h).padStart(2, '0')}:${String(m - m % 5).padStart(2, '0')}`;
  }
}
