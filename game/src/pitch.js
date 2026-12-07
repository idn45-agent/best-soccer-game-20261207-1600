// The pitch: geometry helpers the simulation uses (where the goals are,
// whether a point is inside the lines) and the drawing of the striped
// grass, every marking, and both goals with their nets.

import { PITCH } from './config.js';

// Goal mouth centre x for a team defending that side: side 0 is the left
// goal (defended by the team attacking right), side 1 the right goal.
export function goalLineX(side) {
  return side === 0 ? PITCH.x0 : PITCH.x1;
}

export function insidePitch(x, y, margin = 0) {
  return x >= PITCH.x0 - margin && x <= PITCH.x1 + margin &&
         y >= PITCH.y0 - margin && y <= PITCH.y1 + margin;
}

// True when the ball centre has crossed a goal line between the posts.
export function crossedGoalLine(ball) {
  if (Math.abs(ball.y - PITCH.cy) > PITCH.goalHalf) return -1;
  if (ball.x < PITCH.x0) return 0;
  if (ball.x > PITCH.x1) return 1;
  return -1;
}

// The two post positions on one side, used for post bounces and saves.
export function postPositions(side) {
  const x = goalLineX(side);
  return [
    { x, y: PITCH.cy - PITCH.goalHalf },
    { x, y: PITCH.cy + PITCH.goalHalf },
  ];
}

// A normalised formation anchor (own goal 0 -> attacked goal 1) converted
// to canvas coordinates for a team.
export function anchorToCanvas(team, ax, ay) {
  const x = team.attacksRight
    ? PITCH.x0 + ax * PITCH.w
    : PITCH.x1 - ax * PITCH.w;
  return { x, y: PITCH.y0 + ay * PITCH.h };
}

export function drawPitch(ctx) {
  // Surround: dark apron so the grass and white lines carry the contrast.
  ctx.fillStyle = '#123524';
  ctx.fillRect(0, 0, 1280, 480);

  // Mowing stripes, alternating light and deep green bands.
  const stripes = 14;
  const sw = PITCH.w / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2e8b4f' : '#277a44';
    ctx.fillRect(PITCH.x0 + i * sw, PITCH.y0, sw + 1, PITCH.h);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 3;

  // Boundary, halfway line, centre circle and spot.
  ctx.strokeRect(PITCH.x0, PITCH.y0, PITCH.w, PITCH.h);
  line(ctx, PITCH.cx, PITCH.y0, PITCH.cx, PITCH.y1);
  ctx.beginPath();
  ctx.arc(PITCH.cx, PITCH.cy, PITCH.circleR, 0, Math.PI * 2);
  ctx.stroke();
  spot(ctx, PITCH.cx, PITCH.cy, 3.5);

  for (const side of [0, 1]) drawPenaltyArea(ctx, side);
  for (const [cx, cy, a0] of [
    [PITCH.x0, PITCH.y0, 0], [PITCH.x1, PITCH.y0, Math.PI / 2],
    [PITCH.x1, PITCH.y1, Math.PI], [PITCH.x0, PITCH.y1, Math.PI * 1.5],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, PITCH.cornerR, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }

  drawGoal(ctx, 0);
  drawGoal(ctx, 1);
}

function drawPenaltyArea(ctx, side) {
  const dir = side === 0 ? 1 : -1;
  const lineX = goalLineX(side);
  const boxX = side === 0 ? lineX : lineX - PITCH.boxW;
  const sixX = side === 0 ? lineX : lineX - PITCH.sixW;
  ctx.strokeRect(boxX, PITCH.cy - PITCH.boxH / 2, PITCH.boxW, PITCH.boxH);
  ctx.strokeRect(sixX, PITCH.cy - PITCH.sixH / 2, PITCH.sixW, PITCH.sixH);
  spot(ctx, lineX + dir * PITCH.spotDist, PITCH.cy, 3.5);
  // Penalty arc outside the box: radius reaches past the box edge, drawn
  // only where it lies beyond it.
  ctx.beginPath();
  const arcCx = lineX + dir * PITCH.spotDist;
  const arcHalf = Math.acos((PITCH.boxW - PITCH.spotDist) / 62);
  if (side === 0) ctx.arc(arcCx, PITCH.cy, 62, -arcHalf, arcHalf);
  else ctx.arc(arcCx, PITCH.cy, 62, Math.PI - arcHalf, Math.PI + arcHalf);
  ctx.stroke();
}

function drawGoal(ctx, side) {
  const dir = side === 0 ? -1 : 1; // net extends away from the pitch
  const lineX = goalLineX(side);
  const backX = lineX + dir * PITCH.goalDepth;
  const top = PITCH.cy - PITCH.goalHalf;
  const bot = PITCH.cy + PITCH.goalHalf;

  // Net: pale mesh so a ball inside reads against it.
  ctx.fillStyle = 'rgba(230,240,238,0.28)';
  ctx.fillRect(Math.min(lineX, backX), top, PITCH.goalDepth, PITCH.goalHalf * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const x = lineX + dir * (PITCH.goalDepth / 4) * i;
    line(ctx, x, top, x, bot);
  }
  for (let i = 1; i < 6; i++) {
    const y = top + (PITCH.goalHalf * 2 / 6) * i;
    line(ctx, Math.min(lineX, backX), y, Math.max(lineX, backX), y);
  }

  // Frame: bright posts and crossbar line, thicker than the markings.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 4;
  line(ctx, lineX, top, backX, top);
  line(ctx, lineX, bot, backX, bot);
  line(ctx, backX, top, backX, bot);
  ctx.fillStyle = '#ffffff';
  for (const p of postPositions(side)) spot(ctx, p.x, p.y, 4.5);
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function spot(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}
