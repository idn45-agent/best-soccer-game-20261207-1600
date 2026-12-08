// Players: creation from the formation table, movement toward a target
// point, stamina (sprinting drains it, an empty tank slows the legs), and
// the drawn figure — kit-coloured body with a direction cue, shirt number,
// head, and a soft shadow. Striped kits draw their stripes; the controlled
// player carries a bright ring so the human always knows who they steer.

import { FORMATION, TEAMS, TUNING } from './config.js';
import { anchorToCanvas } from './pitch.js';
import { clamp } from './random.js';

export function createPlayer(team, index, rng) {
  const spec = FORMATION[index];
  const who = team.players[index];
  const home = anchorToCanvas(team, spec.ax, spec.ay);
  return {
    teamId: team.id,
    index,
    role: spec.role,
    name: who.name,
    number: who.number,
    ax: spec.ax, ay: spec.ay,
    x: home.x, y: home.y,
    vx: 0, vy: 0,
    dir: team.attacksRight ? 0 : Math.PI,
    stamina: 100,
    sprinting: false,
    tackleCooldown: 0,
    thinkTimer: rng ? rng() * 0.2 : 0.1,
    target: { x: home.x, y: home.y },
    diving: 0,          // goalkeeper dive timer, 0 when upright
    diveDir: 0,
    celebrate: 0,       // arms-up timer after a goal
  };
}

export function createTeamPlayers(team, rng) {
  return FORMATION.map((_, i) => createPlayer(team, i, rng));
}

export function resetToFormation(player) {
  const team = TEAMS[player.teamId];
  const home = anchorToCanvas(team, player.ax, player.ay);
  player.x = home.x; player.y = home.y;
  player.vx = 0; player.vy = 0;
  player.dir = team.attacksRight ? 0 : Math.PI;
  player.diving = 0;
  player.target = { x: home.x, y: home.y };
}

// Speed right now: base pace, sprint boost, tired legs, dribbling drag.
export function playerSpeed(player, hasBall) {
  let speed = player.sprinting ? TUNING.sprintSpeed : TUNING.playerSpeed;
  if (player.stamina <= 1) speed *= TUNING.tiredFactor;
  else if (player.stamina < 30) speed *= 0.82;
  if (hasBall) speed *= TUNING.carrierFactor;
  return speed;
}

export function updateStamina(player, dt) {
  if (player.sprinting) player.stamina -= TUNING.staminaDrain * dt;
  else player.stamina += TUNING.staminaRegen * dt;
  player.stamina = clamp(player.stamina, 0, 100);
}

// Steer toward a point at the given speed, easing in so players settle on
// their spots instead of orbiting them.
export function movePlayerToward(player, tx, ty, speed, dt) {
  const dx = tx - player.x, dy = ty - player.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    player.vx = 0; player.vy = 0;
    return;
  }
  const step = Math.min(d, speed * dt);
  player.vx = (dx / d) * (step / dt);
  player.vy = (dy / d) * (step / dt);
  player.x += (dx / d) * step;
  player.y += (dy / d) * step;
  player.dir = Math.atan2(dy, dx);
}

export function movePlayerBy(player, mx, my, speed, dt) {
  const d = Math.hypot(mx, my);
  if (d < 0.01) {
    player.vx = 0; player.vy = 0;
    return;
  }
  player.vx = (mx / d) * speed;
  player.vy = (my / d) * speed;
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.dir = Math.atan2(my, mx);
}

export function drawPlayer(ctx, player, opts) {
  const team = TEAMS[player.teamId];
  const kit = team.kit;
  const r = TUNING.playerRadius;
  const diving = player.diving > 0;
  const stretch = diving ? 1.55 : 1;

  // Shadow: a firm ellipse under the boots.
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath();
  ctx.ellipse(player.x + 2, player.y + r * 0.9, r * 1.0 * stretch, r * 0.46, 0, 0, Math.PI * 2);
  ctx.fill();

  // Controlled-player ring.
  if (opts.controlled) {
    ctx.strokeStyle = '#ffd83d';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(player.x, player.y, r + 5.5, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Pressing indicator: a pulsing chevron over the presser.
  if (opts.pressing) {
    ctx.fillStyle = '#ff5d3d';
    const bob = Math.sin(opts.time * 10) * 1.8;
    ctx.beginPath();
    ctx.moveTo(player.x - 8, player.y - r - 15 + bob);
    ctx.lineTo(player.x + 8, player.y - r - 15 + bob);
    ctx.lineTo(player.x, player.y - r - 6 + bob);
    ctx.closePath();
    ctx.fill();
  }

  ctx.save();
  ctx.translate(player.x, player.y);
  if (diving) ctx.rotate(player.diveDir > 0 ? 0.5 : -0.5);

  // Body: kit disc, striped for Tidepool, solid for Emberfall.
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = kit.main;
  ctx.fill();
  if (team.striped) {
    ctx.save();
    ctx.clip();
    ctx.fillStyle = kit.stripe;
    for (const sx of [-r * 0.66, 0, r * 0.66]) {
      ctx.fillRect(sx - r * 0.28, -r, r * 0.56, r * 2);
    }
    ctx.restore();
  }
  ctx.strokeStyle = 'rgba(10,14,18,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // Shorts band across the lower body, clipped to the disc.
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = kit.shorts;
  ctx.fillRect(-r, r * 0.38, r * 2, r * 0.62);
  ctx.restore();

  // Boots: two dark dots at the base, alternating with the stride.
  const stride = Math.sin(opts.time * 9 + player.index * 1.7) *
    Math.min(1, Math.hypot(player.vx, player.vy) / 120) * 2.4;
  ctx.fillStyle = '#14181d';
  ctx.beginPath();
  ctx.arc(-r * 0.38, r * 0.92 + stride, 2.8, 0, Math.PI * 2);
  ctx.arc(r * 0.38, r * 0.92 - stride, 2.8, 0, Math.PI * 2);
  ctx.fill();

  // Direction cue: a small nose wedge toward facing.
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(10,14,18,0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const nx = Math.cos(player.dir) * r, ny = Math.sin(player.dir) * r;
  ctx.arc(nx * 0.94, ny * 0.94, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Head with hair, offset toward facing.
  ctx.fillStyle = kit.skin;
  ctx.beginPath();
  ctx.arc(Math.cos(player.dir) * 3.2, Math.sin(player.dir) * 3.2 - 1.4, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = kit.hair;
  ctx.beginPath();
  ctx.arc(Math.cos(player.dir) * 3.2, Math.sin(player.dir) * 3.2 - 3, 4.4, Math.PI, Math.PI * 2);
  ctx.fill();

  // Shirt number, bold with a dark outline so it survives shrinking
  // on either kit.
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(10,14,18,0.85)';
  ctx.lineWidth = 3.4;
  ctx.strokeText(String(player.number), 0, r * 0.3);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(player.number), 0, r * 0.3);

  // Celebration arms.
  if (player.celebrate > 0) {
    ctx.strokeStyle = kit.skin;
    ctx.lineWidth = 2.4;
    const up = Math.sin(opts.time * 12 + player.index) * 2;
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -2); ctx.lineTo(-r * 1.25, -r - 3 + up);
    ctx.moveTo(r * 0.8, -2); ctx.lineTo(r * 1.25, -r - 3 - up);
    ctx.stroke();
  }
  ctx.restore();

  // Stamina bar under every player: green, amber, then red as it empties.
  const bw = 28, bh = 4.2;
  const bx = player.x - bw / 2, by = player.y + r + 4.5;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = player.stamina > 60 ? '#57d977' : player.stamina > 25 ? '#ffc93d' : '#ff5d3d';
  ctx.fillRect(bx, by, bw * (player.stamina / 100), bh);
}
