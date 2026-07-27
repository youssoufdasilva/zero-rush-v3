import type { Pole } from "./types";

type Wave = OscillatorType;

export class HorizonAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.72, this.now(), 0.02);
  }

  get isMuted(): boolean {
    return this.muted;
  }

  async unlock(): Promise<void> {
    if (!this.context) {
      this.context = new AudioContext({ latencyHint: "interactive" });
      this.master = this.context.createGain();
      this.master.gain.value = this.muted ? 0 : 0.72;
      this.master.connect(this.context.destination);
    }
    if (this.context.state === "suspended") await this.context.resume();
  }

  card(value: number, order: number): void {
    this.haptic(8);
    if (!this.ready()) return;
    const t = this.now();
    const pitch = 196 * Math.pow(2, ((value % 12) + order * 2) / 12);
    this.tone(pitch, t, 0.055, "sine", 0.08, pitch * 0.96);
    this.tone(pitch * 2.01, t + 0.012, 0.035, "triangle", 0.025);
  }

  undo(): void {
    if (!this.ready()) return;
    const t = this.now();
    this.tone(260, t, 0.06, "triangle", 0.055, 190);
  }

  arm(): void {
    if (!this.ready()) return;
    const t = this.now();
    [0, 0.055].forEach((offset, index) =>
      this.tone(300 + index * 90, t + offset, 0.08, "sine", 0.055),
    );
  }

  step(value: number, index: number, total: number): void {
    if (!this.ready()) return;
    const normalized = Math.max(0, Math.min(1, index / Math.max(1, total - 1)));
    const register = 220 + normalized * 260;
    const pitch = register * Math.pow(2, (Math.abs(value) % 7) / 18);
    this.tone(pitch, this.now(), 0.11, "sine", 0.07, pitch * 1.015);
  }

  invalid(): void {
    this.haptic([18, 35, 18]);
    if (!this.ready()) return;
    const t = this.now();
    this.tone(118, t, 0.16, "sawtooth", 0.04, 76);
  }

  record(direction: Pole): void {
    this.haptic(12);
    if (!this.ready()) return;
    const t = this.now();
    const notes = direction === "dusk" ? [330, 247, 196] : [330, 415, 554];
    notes.forEach((note, index) => this.tone(note, t + index * 0.055, 0.14, "sine", 0.07));
  }

  complete(): void {
    this.haptic([16, 45, 22, 45, 34]);
    if (!this.ready()) return;
    const t = this.now();
    const notes = [261.63, 329.63, 392, 523.25, 659.25];
    notes.forEach((note, index) => {
      this.tone(note, t + index * 0.075, 0.48 - index * 0.035, index < 3 ? "sine" : "triangle", 0.075);
      this.tone(note / 2, t + index * 0.075, 0.34, "sine", 0.025);
    });
  }

  private now(): number {
    return this.context?.currentTime ?? 0;
  }

  private ready(): boolean {
    return Boolean(this.context && this.master && !this.muted && this.context.state === "running");
  }

  private tone(
    frequency: number,
    start: number,
    duration: number,
    wave: Wave,
    volume: number,
    endFrequency = frequency,
  ): void {
    if (!this.context || !this.master) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    const filter = this.context.createBiquadFilter();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    filter.type = "lowpass";
    filter.frequency.value = 2400;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(filter).connect(gain).connect(this.master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.03);
  }

  private haptic(pattern: number | number[]): void {
    if ("vibrate" in navigator) navigator.vibrate(pattern);
  }
}
