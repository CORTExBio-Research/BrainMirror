// Simulated activity: noise spreading over the template's structural connections.
// This is a model for illustration. It is not measured from the viewer.
export class Activity {
  constructor(W, n) {
    this.W = W; this.n = n; this.x = new Float32Array(n); this.smooth = new Float32Array(n);
    for (let i = 0; i < 300; i++) this.step(1 / 60);
    let v = 0; for (let i = 0; i < 3000; i++) { this.step(1 / 60); for (const q of this.smooth) v += q * q; }
    this.sd = Math.sqrt(v / 3000 / n);
  }
  step(dt) {
    const { W, n, x, smooth } = this, tau = 0.45, h = dt / tau, amp = Math.sqrt(2 * h) * 0.6;
    const nx = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let s = 0; for (let j = 0; j < n; j++) s += W[i * n + j] * x[j];
      const g = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
      nx[i] = x[i] + h * (0.9 * s - x[i]) + amp * g;
    }
    this.x = nx;
    for (let i = 0; i < n; i++) smooth[i] += Math.min(1, dt / 0.12) * (nx[i] - smooth[i]);
  }
  stimulate(ids) { for (const i of ids) if (i < this.n) this.x[i] += 12 * this.sd; }
  level(i) { return i < this.n ? Math.min(1, Math.max(0, (this.smooth[i] / this.sd - 0.4) / 2)) : 0; }
}
