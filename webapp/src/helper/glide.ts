const smooth = (t: number) => t * t * (3 - 2 * t);

/** A number that moves to its goal with a soft start and a soft end */
export class Glide {
  value: number;
  private from: number;
  private to: number;
  private time = 0;
  private seconds = 0;

  constructor(value: number) {
    this.value = this.from = this.to = value;
  }

  /** Without a time, it is there at once */
  go(to: number, seconds = 0) {
    if (to === this.to && seconds) return;
    this.from = this.value;
    this.to = to;
    this.time = 0;
    this.seconds = seconds;
    if (!seconds) this.value = to;
  }

  /** Call it with the time since the last picture. Whether it is still on its way. */
  step(delta: number): boolean {
    if (this.value === this.to) return false;
    // The first picture after a pause reports the whole pause
    this.time += Math.min(delta, 0.05);
    const part = Math.min(1, this.time / this.seconds);
    this.value = part === 1 ? this.to : this.from + (this.to - this.from) * smooth(part);
    return true;
  }
}

/** The time for a movement; none for visitors who do not want any */
export const seconds = (time: number) =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : time;
