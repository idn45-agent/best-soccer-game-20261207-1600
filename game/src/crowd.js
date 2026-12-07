// The crowd: two terraces of supporters along the touchlines, teal-leaning
// behind the left half and orange-leaning behind the right. They bob
// gently while play runs and surge — arms up, banners waving, bodies
// bouncing — when a goal goes in, driven by the match's excitement level
// so the reaction is part of the simulation, not a decoration.

import { VIEW } from './config.js';
import { makeRng, rngPick } from './random.js';

const NEUTRAL = ['#d9d3c3', '#b8c7d9', '#d9a06b', '#8a5a33', '#c3d9c8', '#e0b8b8', '#a8b8a0'];

export function createCrowd(seed) {
  const rng = makeRng(seed * 7919 + 13);
  const dots = [];
  for (const band of [52, 420]) {
    for (let row = 0; row < 2; row++) {
      for (let x = 66; x < 1218; x += 10) {
        const side = x < VIEW.width / 2 ? 0 : 1;
        const wearsTeam = rng() < 0.38;
        dots.push({
          x: x + rng() * 5,
          y: band + row * 7 + rng() * 2,
          side,
          colour: wearsTeam ? (side === 0 ? '#0e7c86' : '#e85d1f') : rngPick(rng, NEUTRAL),
          phase: rng() * Math.PI * 2,
          keen: rng(),          // how early this fan jumps up
        });
      }
    }
  }
  const banners = [];
  for (const band of [50, 418]) {
    for (const bx of [210, 470, 730, 990]) {
      banners.push({ x: bx, y: band, side: bx < VIEW.width / 2 ? 0 : 1, phase: rng() * 6 });
    }
  }
  return { dots, banners };
}

// A goal sends the scoring side's terrace into the air: arms raised,
// banners up. Excitement decays in the match; this just draws it.
export function drawCrowd(ctx, crowd, state) {
  ctx.fillStyle = '#0d1f16';
  ctx.fillRect(0, 48, VIEW.width, 20);
  ctx.fillRect(0, 416, VIEW.width, 20);

  const excitement = state.crowdExcitement;
  const scoringSide = state.phase === 'goal' && state.kickoffTeam !== undefined
    ? 1 - state.kickoffTeam : -1;

  for (const d of crowd.dots) {
    const mine = scoringSide === -1 || d.side === scoringSide;
    const energy = mine ? excitement : Math.max(0.15, excitement - 0.45);
    const bounce = Math.abs(Math.sin(state.time * (3 + energy * 7) + d.phase)) *
      (0.5 + energy * 3.2);
    const y = d.y - bounce;
    ctx.fillStyle = d.colour;
    ctx.beginPath();
    ctx.arc(d.x, y, 2.7, 0, Math.PI * 2);
    ctx.fill();
    // Raised arms when the surge reaches this fan.
    if (energy > 0.45 && d.keen < energy) {
      ctx.strokeStyle = d.colour;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(d.x - 1.5, y - 1); ctx.lineTo(d.x - 3.4, y - 5.2);
      ctx.moveTo(d.x + 1.5, y - 1); ctx.lineTo(d.x + 3.4, y - 5.2);
      ctx.stroke();
    }
  }

  // Banners rise with the surge on the scoring side.
  for (const b of crowd.banners) {
    const mine = scoringSide === -1 || b.side === scoringSide;
    const energy = mine ? excitement : Math.max(0.12, excitement - 0.5);
    const lift = energy * 5;
    const wave = Math.sin(state.time * 6 + b.phase) * energy * 1.6;
    ctx.fillStyle = b.side === 0 ? '#0e7c86' : '#e85d1f';
    ctx.fillRect(b.x, b.y - lift + wave, 34, 7);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(b.x + 3, b.y - lift + wave + 2.4, 28, 2);
  }
}
