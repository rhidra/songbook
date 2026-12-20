/** Web Audio metronome with look-ahead scheduling, accented beat 1. */
export class Metronome {
  private ctx: AudioContext | null = null;
  private timer = 0;
  private next = 0;
  private beat = 0;
  running = false;
  constructor(
    public bpm = 90,
    public beatsPerBar = 4,
    private onBeat: (beat: number) => void = () => {},
  ) {}

  setBpm(b: number) {
    this.bpm = Math.max(30, Math.min(300, b));
  }

  start() {
    if (this.running) return;
    this.ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    void this.ctx.resume();
    this.running = true;
    this.beat = 0;
    this.next = this.ctx.currentTime + 0.06;
    const tick = () => {
      const ctx = this.ctx!;
      while (this.next < ctx.currentTime + 0.12) {
        this.click(this.next, this.beat === 0);
        const b = this.beat;
        const delay = Math.max(0, (this.next - ctx.currentTime) * 1000);
        setTimeout(() => this.running && this.onBeat(b), delay);
        this.next += 60 / this.bpm;
        this.beat = (this.beat + 1) % this.beatsPerBar;
      }
    };
    tick();
    this.timer = window.setInterval(tick, 25);
  }

  private click(at: number, accent: boolean) {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1500 : 1000;
    gain.gain.setValueAtTime(accent ? 0.6 : 0.35, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.06);
  }

  stop() {
    this.running = false;
    clearInterval(this.timer);
  }
}

export function beatsPerBar(time?: string): number {
  const m = /^(\d+)\s*\/\s*(\d+)/.exec(time ?? '');
  if (!m) return 4;
  const n = parseInt(m[1], 10);
  const d = parseInt(m[2], 10);
  return d === 8 && n % 3 === 0 ? n / 3 : n; // 6/8 feels in two
}
