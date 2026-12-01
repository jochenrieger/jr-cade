/* Acorn Overdrive · Neon Trails – a rider that plays by the same inputs as the player.
   It skates the title screen and drives the deterministic checks. */
(function (root) {
  'use strict';
  const Sim = (typeof module !== 'undefined' && module.exports) ? require('./sim.js') : root.NeonSim;
  const P = {};

  function Bot(opts) {
    opts = opts || {};
    this.flips = opts.flips == null ? 2 : opts.flips;      // most flips it will try in one air
    this.whips = opts.whips !== false;
    this.pumpAt = opts.pumpAt == null ? 0.3 : opts.pumpAt;  // stand up once the cue is this good
    this.lanes = opts.lanes !== false;                      // steer toward the acorn
    this.airId = 0; this.plan = null; this.count = 0;
  }

  Bot.prototype.drive = function (S, inp) {
    inp.dir = 0; inp.tail = false; inp.lane = 0;
    if (S.mode === 'bail') { inp.crouch = false; return inp; }
    const p = Sim.at(S.s, P);
    if (S.air) {
      const A = S.air;
      if (this.airId !== A.id) {
        this.airId = A.id; this.count++;
        const T = 2 * Math.abs(S.w) / Sim.G;                // time until she is back at the lip
        const n = T > 1.72 ? 2 : T > 1.12 ? 1 : 0;
        this.plan = { flips: Math.min(n, this.flips), dir: this.count % 2 ? 1 : -1, whip: this.whips && T > 0.62 && this.count % 3 !== 0 };
      }
      const pl = this.plan, goal = pl.flips * 2 * Math.PI;
      if (pl.whip && A.whips === 0 && A.whipT < 0 && A.t > 0.05) inp.tail = true;
      if (pl.flips && Math.abs(A.phi) < goal - 1.0) { inp.dir = pl.dir; inp.crouch = true; }
      else inp.crouch = !pl.flips || Math.abs(Sim.wrap(A.phi)) < 0.2;
      return inp;
    }
    // ground: crouch where the ramp is straight, stand up in the curve when the legs can push
    if (p.k === 0) inp.crouch = true;
    else if (Sim.pumpCue(S) > this.pumpAt) inp.crouch = false;
    if (Math.abs(S.w) < 6.8 && p.th < 0.4) inp.dir = S.face >= 0 ? 1 : -1;
    const ac = S.acorn;
    if (this.lanes && ac && !ac.got && Math.abs(ac.z - S.z) > 0.5) inp.lane = ac.z > S.z ? 1 : -1;
    return inp;
  };

  const api = { Bot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NeonBot = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
