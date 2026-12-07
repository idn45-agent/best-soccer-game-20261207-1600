// TIDEBREAKER entry point: builds the match from the URL parameters
// (seed, difficulty, demo/test switches), runs the fixed-timestep
// simulation, and renders every animation frame. The fixed step keeps
// play identical at any display refresh rate, and the seeded match makes
// screenshot setups and tests replay exactly.

import { createMatch, stepMatch } from './match.js';
import { createInput, endInputTick } from './input.js';
import { drawScene } from './render.js';
import { ensureAudio, playEventSound } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 1) || 1;
const difficulty = params.get('difficulty') === 'pro' ? 1 : 0;

const state = createMatch(seed, difficulty);
const input = createInput(canvas);

// Test/demo switches: demo hands both teams to the AI; speed multiplies
// the simulation rate so a full match can be verified quickly.
if (params.get('demo') === '1') {
  state.demo = true;
  state.phase = 'play';
}
const speed = Math.min(40, Math.max(1, Number(params.get('speed') || 1) || 1));

// Screenshot mode: set up the deterministic scene, step the real
// simulation into it, then freeze on that frame for capture.
const shotName = params.get('shot');
if (shotName) applyShot(state, shotName);

const STEP = 1 / 60;
let accumulator = 0;
let last = performance.now();
let announced = '';

function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - last) / 1000;
  last = now;
  if (elapsed > 0.25) elapsed = 0.25;
  accumulator += elapsed * speed;

  let guard = 0;
  while (!state.frozen && accumulator >= STEP && guard < 2400) {
    if (input.anyKey) ensureAudio();
    stepMatch(state, input, STEP);
    endInputTick(input);
    // Match events become sound; audio starts on the first gesture.
    for (const event of state.events) playEventSound(event);
    state.events.length = 0;
    accumulator -= STEP;
    guard++;
  }
  if (guard >= 2400) accumulator = 0;

  drawScene(ctx, state);

  // Screen-reader status line follows the score and phase.
  const line = `${state.phase} ${state.score[0]}-${state.score[1]}`;
  if (line !== announced) {
    announced = line;
    status.textContent = `Tidepool ${state.score[0]}, Emberfall ${state.score[1]}, ${state.phase}`;
  }
}

requestAnimationFrame(frame);

// Exposed for local verification (Playwright tests read the live state).
window.__tidebreaker = { state, input };
