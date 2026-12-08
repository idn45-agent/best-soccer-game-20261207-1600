// The ball: position, velocity and height. Ground balls glide with
// friction; hard shots lift (height z), travel with less friction, and
// fall back under gravity, so a charged shot visibly rises over defenders
// and can clear the bar. Drawing keeps the ball readable at speed: white
// with dark patches, a dark outline, and a shadow that grows and drifts
// as the ball climbs.

import { PITCH, TUNING } from './config.js';

export function createBall() {
  return {
    x: PITCH.cx, y: PITCH.cy,
    vx: 0, vy: 0,
    z: 0, vz: 0,
    owner: null,        // player dribbling it, or null when loose
    lastTouch: null,    // team id of the last player to touch it
    intended: null,     // receiver a pass is travelling toward
    spin: 0,
    trail: [],          // recent positions, newest first, for the motion trail
  };
}

export function ballSpeed(ball) {
  return Math.hypot(ball.vx, ball.vy);
}

export function ballIsLoose(ball) {
  return ball.owner === null;
}

// Strike the ball: angle and speed on the ground plane, lift as upward
// velocity. Ownership clears; the striker's team owns the last touch.
export function kickBall(ball, angle, speed, lift, striker) {
  ball.vx = Math.cos(angle) * speed;
  ball.vy = Math.sin(angle) * speed;
  ball.vz = lift;
  ball.owner = null;
  ball.intended = null;
  if (striker) ball.lastTouch = striker.teamId;
}

// A pass weighted to arrive at a point and die there: speed chosen from
// the distance so the ball glides in rather than rocketing past.
export function passBallTo(ball, tx, ty, passer, receiver) {
  const dx = tx - ball.x, dy = ty - ball.y;
  const d = Math.hypot(dx, dy);
  const speed = Math.min(TUNING.passMaxSpeed,
    Math.max(TUNING.passMinSpeed, d * 1.55));
  kickBall(ball, Math.atan2(dy, dx), speed, 0, passer);
  ball.intended = receiver || null;
  return speed;
}

// Record where the ball has just been, sampled by distance so the trail
// spacing reads the same at any speed. Six fading ghosts are drawn.
function recordTrail(ball) {
  const last = ball.trail[0];
  if (!last || Math.hypot(ball.x - last.x, ball.y - last.y) > 7) {
    ball.trail.unshift({ x: ball.x, y: ball.y, z: ball.z });
    if (ball.trail.length > 6) ball.trail.pop();
  }
}

export function stepBall(ball, dt) {
  if (ball.owner) {
    // Dribbled: the ball rides just ahead of the carrier's boots.
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.dir) * 22;
    ball.y = o.y + Math.sin(o.dir) * 22;
    ball.vx = o.vx; ball.vy = o.vy;
    ball.z = 0; ball.vz = 0;
    ball.spin += Math.hypot(o.vx, o.vy) * dt * 0.06;
    recordTrail(ball);
    return;
  }

  const airborne = ball.z > 0.5;
  const decay = Math.exp(-(airborne ? TUNING.ballAirFriction : TUNING.ballFriction) * dt);
  ball.vx *= decay;
  ball.vy *= decay;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += ballSpeed(ball) * dt * 0.05;

  if (ball.z > 0 || ball.vz > 0) {
    ball.z += ball.vz * dt;
    ball.vz -= TUNING.ballGravity * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      // One small bounce, then it settles and rolls.
      ball.vz = ball.vz < -140 ? -ball.vz * 0.32 : 0;
      ball.vx *= 0.82; ball.vy *= 0.82;
    }
  }
  recordTrail(ball);
}

// Bounce off a post: reflect the velocity around the post normal and
// bleed speed, the classic ping off the woodwork.
export function bounceOffPost(ball, post) {
  const dx = ball.x - post.x, dy = ball.y - post.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const nx = dx / d, ny = dy / d;
  const dot = ball.vx * nx + ball.vy * ny;
  ball.vx = (ball.vx - 2 * dot * nx) * 0.62;
  ball.vy = (ball.vy - 2 * dot * ny) * 0.62;
  ball.x = post.x + nx * (TUNING.ballRadius + 4);
  ball.y = post.y + ny * (TUNING.ballRadius + 4);
  ball.intended = null;
}

// The motion trail: fading ghosts of the ball's last positions, so a
// pass or shot reads as travelling even in a frozen frame. Ghosts shrink
// and thin with age; a slow or resting ball leaves no trail.
export function drawBallTrail(ctx, ball) {
  if (ballSpeed(ball) < 60 && !ball.owner) return;
  const ghosts = ball.trail.slice(1);
  ghosts.forEach((g, i) => {
    const age = (i + 1) / (ghosts.length + 1);
    const r = TUNING.ballRadius * (1 - age * 0.45);
    ctx.fillStyle = `rgba(255,255,255,${0.42 * (1 - age)})`;
    ctx.strokeStyle = `rgba(20,24,29,${0.5 * (1 - age)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(g.x, g.y - g.z * 0.55, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
}

export function drawBall(ctx, ball) {
  drawBallTrail(ctx, ball);
  const lift = Math.min(1, ball.z / 60);
  const r = TUNING.ballRadius * (1 + lift * 0.55);

  // Shadow: grows, softens and offsets down-right as the ball climbs, so
  // height reads even in a still frame.
  const sx = ball.x + 3 + lift * 10;
  const sy = ball.y + 5 + lift * 13;
  ctx.fillStyle = `rgba(0,0,0,${0.44 - lift * 0.14})`;
  ctx.beginPath();
  ctx.ellipse(sx, sy, r * (1 + lift * 0.55), r * 0.55 * (1 + lift * 0.45), 0, 0, Math.PI * 2);
  ctx.fill();

  const bx = ball.x, by = ball.y - ball.z * 0.55;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#14181d';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Dark patches rotating with the spin, sized to survive shrinking.
  ctx.fillStyle = '#14181d';
  for (let i = 0; i < 3; i++) {
    const a = ball.spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * r * 0.54, by + Math.sin(a) * r * 0.54, r * 0.38, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(bx, by, r * 0.33, 0, Math.PI * 2);
  ctx.fill();
}
