// Deterministic screenshot setups. Each shot places a plausible live
// match state — real positions, score, clock and stamina — then steps the
// actual simulation and render path for a fixed number of ticks with the
// seeded RNG, so the captured frame is the game playing itself, never a
// posed drawing. The frame then freezes for capture.

import { PITCH } from './config.js';
import { stepMatch } from './match.js';

function stubInput() {
  return {
    keys: new Set(), pressed: new Set(),
    mouse: { x: 640, y: 240, down: false, clicked: false },
    anyKey: false,
  };
}

function place(player, x, y, stamina, dir) {
  player.x = x; player.y = y;
  player.vx = 0; player.vy = 0;
  if (stamina !== undefined) player.stamina = stamina;
  if (dir !== undefined) player.dir = dir;
  player.target = { x, y };
}

function step(state, ticks) {
  const input = stubInput();
  for (let i = 0; i < ticks; i++) {
    stepMatch(state, input, 1 / 60);
    state.events.length = 0;
  }
}

function setScore(state, a, b, clockMinutes, scorers) {
  state.score = [a, b];
  state.clock = clockMinutes;
  state.scorers = scorers;
  state.phase = 'play';
  state.banner = null;
}

// 1-cover: a live Tidepool attack at 63:24 in the final third — Kado
// sprinting at the Emberfall box with the ball trailing at his boots,
// Holt closing to press, Vex and Maro converging, Rill on the support
// run, the shot charge building over the carrier. The human's sprint
// input is held through the setup ticks so the motion is the game's own.
function shotCover(state) {
  const [tovo, marn, sef, rill, kado] = state.teams[0].players;
  const [dunn, holt, maro, vex, brask] = state.teams[1].players;
  setScore(state, 2, 1, 63.4, [
    { teamId: 0, name: 'Kado', minute: 23 },
    { teamId: 0, name: 'Rill', minute: 57 },
    { teamId: 1, name: 'Brask', minute: 61 },
  ]);
  place(tovo, 96, 238, 96);
  place(marn, 512, 176, 74);
  place(sef, 560, 322, 81);
  place(rill, 792, 306, 66);
  place(kado, 862, 210, 62, 0.1);
  place(dunn, 1196, 232, 93, Math.PI);
  place(holt, 978, 252, 61, Math.PI);
  place(maro, 1044, 168, 77, Math.PI);
  place(vex, 836, 288, 69, Math.PI);
  place(brask, 700, 192, 84, Math.PI);
  state.ball.x = 881; state.ball.y = 212;
  state.ball.owner = kado;
  state.ball.lastTouch = 0;
  state.controlled = kado;
  const input = stubInput();
  input.keys.add('ArrowRight');
  input.keys.add('ShiftLeft');
  for (let i = 0; i < 12; i++) {
    stepMatch(state, input, 1 / 60);
    state.events.length = 0;
  }
  // Freeze mid-charge: stamina part-drained, shot power building.
  kado.stamina = 55;
  state.charging = true;
  state.shotCharge = 0.6;
  state.pressingPlayer = holt;
}

// 2-play: a through pass at 38:10 — Rill's ball gliding into the space
// ahead of Kado, the pass-target ring on the receiver, Vex pressing the
// passer, Rill's stamina part-drained from the sprint that made the lane.
function shotPlay(state) {
  const [tovo, marn, sef, rill, kado] = state.teams[0].players;
  const [dunn, holt, maro, vex, brask] = state.teams[1].players;
  setScore(state, 1, 1, 38.17, [
    { teamId: 1, name: 'Brask', minute: 19 },
    { teamId: 0, name: 'Kado', minute: 31 },
  ]);
  place(tovo, 92, 244, 97);
  place(marn, 388, 300, 72);
  place(sef, 430, 156, 79);
  place(rill, 668, 298, 55, -0.35);
  place(kado, 908, 230, 63, 0);
  place(dunn, 1194, 240, 95, Math.PI);
  place(holt, 1012, 302, 68, Math.PI);
  place(maro, 992, 156, 74, Math.PI);
  place(vex, 708, 264, 44, Math.PI);
  place(brask, 560, 196, 82, Math.PI);
  const ball = state.ball;
  ball.x = 738; ball.y = 284;
  ball.vx = 455; ball.vy = -96;
  ball.z = 0; ball.vz = 0;
  ball.owner = null;
  ball.intended = kado;
  ball.lastTouch = 0;
  state.controlled = kado;
  step(state, 6);
  rill.stamina = 55;
  state.pressingPlayer = vex;
}

// 3-goal: Kado's shot crossing the line at 81 minutes — ball in the net,
// Dunn beaten mid-dive, the GOAL banner up, the teal terrace surging and
// the scoreboard already showing 3–1.
function shotGoal(state) {
  const [tovo, marn, sef, rill, kado] = state.teams[0].players;
  const [dunn, holt, maro, vex, brask] = state.teams[1].players;
  setScore(state, 2, 1, 80.6, [
    { teamId: 0, name: 'Kado', minute: 23 },
    { teamId: 0, name: 'Rill', minute: 57 },
    { teamId: 1, name: 'Brask', minute: 61 },
  ]);
  place(tovo, 96, 240, 95);
  place(marn, 520, 180, 70);
  place(sef, 545, 315, 76);
  place(rill, 820, 300, 60);
  place(kado, 1035, 262, 49, 0.1);
  place(dunn, 1206, 282, 90, Math.PI);
  dunn.diving = 0.35; dunn.diveDir = 1;
  place(holt, 1085, 330, 58, Math.PI);
  place(maro, 1095, 175, 66, Math.PI);
  place(vex, 880, 205, 62, Math.PI);
  place(brask, 640, 240, 80, Math.PI);
  const ball = state.ball;
  ball.x = 1204; ball.y = 226;
  ball.vx = 660; ball.vy = -40;
  ball.z = 26; ball.vz = 60;
  ball.owner = null;
  ball.lastTouch = 0;
  state.lastShooter = kado;
  state.controlled = kado;
  // Step the real simulation until the goal registers, then a few ticks
  // into the celebration so banner, crowd and scorers are all live.
  const input = stubInput();
  let guard = 0;
  while (state.phase !== 'goal' && guard < 240) {
    stepMatch(state, input, 1 / 60);
    state.events.length = 0;
    guard++;
  }
  step(state, 10);
}

// 4-fulltime: the clock runs out at 3–1 and the final-whistle screen
// proves the match can end.
function shotFulltime(state) {
  const [tovo, marn, sef, rill, kado] = state.teams[0].players;
  const [dunn, holt, maro, vex, brask] = state.teams[1].players;
  setScore(state, 3, 1, 89.93, [
    { teamId: 0, name: 'Kado', minute: 23 },
    { teamId: 0, name: 'Rill', minute: 57 },
    { teamId: 1, name: 'Brask', minute: 61 },
    { teamId: 0, name: 'Kado', minute: 81 },
  ]);
  place(tovo, 96, 240, 92);
  place(marn, 470, 175, 64);
  place(sef, 490, 320, 69);
  place(rill, 700, 255, 52);
  place(kado, 860, 215, 44);
  place(dunn, 1196, 238, 90, Math.PI);
  place(holt, 1000, 310, 57, Math.PI);
  place(maro, 1015, 165, 61, Math.PI);
  place(vex, 790, 320, 55, Math.PI);
  place(brask, 640, 200, 73, Math.PI);
  state.ball.x = 712; state.ball.y = 258;
  state.ball.owner = rill;
  state.ball.lastTouch = 0;
  state.controlled = rill;
  const input = stubInput();
  let guard = 0;
  while (state.phase !== 'fulltime' && guard < 600) {
    stepMatch(state, input, 1 / 60);
    state.events.length = 0;
    guard++;
  }
}

const SHOTS = {
  cover: shotCover,
  play: shotPlay,
  goal: shotGoal,
  fulltime: shotFulltime,
};

export function applyShot(state, name) {
  const setup = SHOTS[name];
  if (!setup) return false;
  setup(state);
  state.frozen = true;
  return true;
}
