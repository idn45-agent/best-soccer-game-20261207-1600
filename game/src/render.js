// Rendering: draws the whole scene each frame — pitch and goals, crowd
// strips, players sorted by depth, the ball with its height shadow, the
// persistent scoreboard with big readable score and clock, stamina and
// shot-charge bars, goal and restart banners, and the title, pause and
// full-time screens. All art is drawn in code; nothing is loaded.

import { PITCH, TEAMS, TUNING, VIEW } from './config.js';
import { drawPitch } from './pitch.js';
import { drawBall } from './ball.js';
import { drawPlayer } from './player.js';
import { createCrowd, drawCrowd } from './crowd.js';
import { clockText, HUMAN_TEAM } from './match.js';
import { supportRunnerFor, supportRunTarget } from './team-ai.js';

const FONT = 'system-ui, "Segoe UI", Arial, sans-serif';

export function drawScene(ctx, state) {
  drawPitch(ctx);
  drawCrowd(ctx, crowdFor(state), state);

  const players = [...state.teams[0].players, ...state.teams[1].players]
    .sort((a, b) => a.y - b.y);
  for (const p of players) {
    drawPlayer(ctx, p, {
      controlled: p === state.controlled && state.phase === 'play',
      pressing: p === state.pressingPlayer && state.phase === 'play',
      time: state.time,
    });
  }
  drawBall(ctx, state.ball);
  if (state.phase === 'play') {
    drawPassTarget(ctx, state);
    drawSupportRun(ctx, state);
  }
  if (state.charging && state.ball.owner) drawShotCharge(ctx, state);
  if (state.phase === 'goal') drawGoalEffects(ctx, state);
  drawFloodlightVignette(ctx);

  drawScoreboard(ctx, state);
  drawControlsStrip(ctx, state);
  if (state.banner) drawBanner(ctx, state);
  if (state.phase === 'title') drawTitleScreen(ctx, state);
  if (state.phase === 'paused') drawPausedScreen(ctx, state);
  if (state.phase === 'fulltime') drawFullTimeScreen(ctx, state);
}

// The crowd layout is built once per match seed and reused every frame.
let crowdCache = null;
let crowdSeed = null;
function crowdFor(state) {
  if (crowdSeed !== state.seed) {
    crowdCache = createCrowd(state.seed);
    crowdSeed = state.seed;
  }
  return crowdCache;
}

// The pass target: while a pass travels, a dashed lane from the ball to
// its receiver and a pulsing ring around that receiver, so a still frame
// shows where the ball is going and who it is for.
export function drawPassTarget(ctx, state) {
  const ball = state.ball;
  const receiver = ball.intended;
  if (!receiver || ball.owner) return;
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2.4;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(ball.x, ball.y);
  ctx.lineTo(receiver.x, receiver.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const pulse = 1 + Math.sin(state.time * 8) * 0.08;
  ctx.strokeStyle = '#ffd83d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(receiver.x, receiver.y, (TUNING.playerRadius + 8) * pulse, 0, Math.PI * 2);
  ctx.stroke();
}

// The support-run cue: a short arrow ahead of the team-mate sprinting
// into space, pointing where the run is headed. Depth, drawn.
export function drawSupportRun(ctx, state) {
  const runner = supportRunnerFor(state);
  if (!runner) return;
  const target = supportRunTarget(state, runner);
  const angle = Math.atan2(target.y - runner.y, target.x - runner.x);
  const r = TUNING.playerRadius;
  const x0 = runner.x + Math.cos(angle) * (r + 4);
  const y0 = runner.y + Math.sin(angle) * (r + 4);
  const x1 = runner.x + Math.cos(angle) * (r + 26);
  const y1 = runner.y + Math.sin(angle) * (r + 26);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.moveTo(x1 + Math.cos(angle) * 7, y1 + Math.sin(angle) * 7);
  ctx.lineTo(x1 + Math.cos(angle + 2.5) * 6, y1 + Math.sin(angle + 2.5) * 6);
  ctx.lineTo(x1 + Math.cos(angle - 2.5) * 6, y1 + Math.sin(angle - 2.5) * 6);
  ctx.closePath();
  ctx.fill();
}

// Goal effects: the net ripples where the ball struck it and confetti
// falls over the goalmouth while the terrace surges.
function drawGoalEffects(ctx, state) {
  const scoring = state.kickoffTeam !== undefined ? 1 - state.kickoffTeam : 0;
  const right = TEAMS[scoring].attacksRight;
  const lineX = right ? PITCH.x1 : PITCH.x0;
  const dir = right ? 1 : -1;
  const top = PITCH.cy - PITCH.goalHalf, bottom = PITCH.cy + PITCH.goalHalf;

  // Net ripple: wavy cords bulging with the impact.
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 4; i++) {
    const fx = lineX + dir * (4 + i * 5);
    ctx.beginPath();
    for (let y = top; y <= bottom; y += 6) {
      const bulge = Math.sin((y - top) / 9 + state.time * 14 + i) * 2.4;
      const px = fx + dir * bulge * (1 - i * 0.18);
      if (y === top) ctx.moveTo(px, y); else ctx.lineTo(px, y);
    }
    ctx.stroke();
  }

  // Confetti over the goalmouth, deterministic from the match clock.
  const colours = [TEAMS[scoring].kit.main, '#ffd83d', '#ffffff', TEAMS[scoring].kit.stripe];
  for (let i = 0; i < 42; i++) {
    const fall = (state.time * 95 + i * 37) % 160;
    const x = lineX - dir * 30 + ((i * 53) % 130) - 65 + Math.sin(state.time * 3 + i * 1.3) * 7;
    const y = top - 26 + fall;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.time * 4 + i);
    ctx.fillStyle = colours[i % colours.length];
    ctx.fillRect(-3, -1.6, 6, 3.2);
    ctx.restore();
  }
}

// A soft floodlight vignette: bright centre, gentle falloff at the
// corners, so the frame feels lit rather than flat.
function drawFloodlightVignette(ctx) {
  const g = ctx.createRadialGradient(640, 240, 320, 640, 240, 760);
  g.addColorStop(0, 'rgba(255,246,200,0.05)');
  g.addColorStop(0.7, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(3,10,8,0.3)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

// The shot-charge bar floats over the carrier while L is held, filling
// green to red, so the charge is visible where the eyes already are.
function drawShotCharge(ctx, state) {
  const carrier = state.ball.owner;
  const bw = 52, bh = 7;
  const bx = carrier.x - bw / 2, by = carrier.y - TUNING.playerRadius - 22;
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(bx - 1.5, by - 1.5, bw + 3, bh + 3);
  const g = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, '#57d977'); g.addColorStop(0.6, '#ffc93d'); g.addColorStop(1, '#ff5d3d');
  ctx.fillStyle = g;
  ctx.fillRect(bx, by, bw * state.shotCharge, bh);
}

// The persistent scoreboard: team names, big score digits and the match
// clock, sized to stay readable when the frame is shrunk to a thumbnail.
export function drawScoreboard(ctx, state) {
  ctx.fillStyle = '#0b1526';
  ctx.fillRect(0, 0, VIEW.width, 48);
  ctx.fillStyle = '#ffd83d';
  ctx.fillRect(0, 48, VIEW.width, 2);

  ctx.textBaseline = 'middle';

  // Tidepool, left.
  ctx.fillStyle = TEAMS[0].kit.main;
  roundRect(ctx, 14, 8, 196, 32, 6); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 21px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(TEAMS[0].name, 112, 25);
  ctx.font = `bold 36px ${FONT}`;
  ctx.fillText(String(state.score[0]), 248, 25);

  // Emberfall, right.
  ctx.font = `bold 36px ${FONT}`;
  ctx.fillText(String(state.score[1]), 1032, 25);
  ctx.fillStyle = TEAMS[1].kit.main;
  roundRect(ctx, 1070, 8, 196, 32, 6); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillText(TEAMS[1].name, 1168, 25);

  // Clock, centre, with the difficulty under it.
  ctx.fillStyle = '#0b1526';
  roundRect(ctx, 566, 4, 148, 40, 6); ctx.fill();
  ctx.strokeStyle = '#ffd83d';
  ctx.lineWidth = 1.6;
  roundRect(ctx, 566, 4, 148, 40, 6); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 30px ui-monospace, "Courier New", monospace`;
  ctx.fillText(clockText(state), 640, 22);
  ctx.fillStyle = '#ffd83d';
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillText(state.phase === 'fulltime' ? 'FULL TIME' : state.difficulty.label, 640, 39);

  // Scorer ticker: a small broadcast pill under the clock.
  const last = state.scorers[state.scorers.length - 1];
  if (last) {
    ctx.font = `bold 12px ${FONT}`;
    const text = `${TEAMS[last.teamId].short} · ${last.name} ${last.minute}'`;
    const w = ctx.measureText(text).width + 18;
    ctx.fillStyle = 'rgba(11,21,38,0.88)';
    roundRect(ctx, 640 - w / 2, 52, w, 17, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(text, 640, 61);
  }
}

function drawControlsStrip(ctx, state) {
  ctx.fillStyle = '#0b1526';
  ctx.fillRect(0, 438, VIEW.width, 42);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Move WASD / Arrows · Pass J · Through K · Shoot hold L (mouse aims) · Sprint Shift', 14, 452);
  ctx.fillText('Defend: Tackle J · Press K · Switch Q · Pause P · Restart R · Sound M', 14, 469);

  // Controlled player's stamina and the shot-charge bar, large on the right.
  const p = state.controlled;
  if (p && state.phase === 'play') {
    const bx = 880, bw = 180;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = `bold 11px ${FONT}`;
    ctx.fillText(`${p.name.toUpperCase()} STAMINA`, bx, 450);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(bx, 457, bw, 8);
    ctx.fillStyle = p.stamina > 60 ? '#57d977' : p.stamina > 25 ? '#ffc93d' : '#ff5d3d';
    ctx.fillRect(bx, 457, bw * (p.stamina / 100), 8);

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('SHOT POWER', bx + 210, 450);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(bx + 210, 457, 150, 8);
    if (state.charging) {
      const g = ctx.createLinearGradient(bx + 210, 0, bx + 360, 0);
      g.addColorStop(0, '#57d977'); g.addColorStop(0.6, '#ffc93d'); g.addColorStop(1, '#ff5d3d');
      ctx.fillStyle = g;
      ctx.fillRect(bx + 210, 457, 150 * state.shotCharge, 8);
    }
  }
}

function drawBanner(ctx, state) {
  const b = state.banner;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (b.kind === 'goal') {
    const pop = 1 + Math.max(0, b.timer - 2.2) * 0.6;
    ctx.fillStyle = 'rgba(6,12,20,0.55)';
    ctx.fillRect(0, 150, VIEW.width, 180);
    ctx.fillStyle = '#ffd83d';
    ctx.font = `bold ${Math.round(92 * pop)}px ${FONT}`;
    ctx.strokeStyle = '#0b1526';
    ctx.lineWidth = 8;
    ctx.strokeText('GOAL!', 640, 222);
    ctx.fillText('GOAL!', 640, 222);
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText(b.sub, 640, 292);
  } else {
    ctx.fillStyle = 'rgba(11,21,38,0.88)';
    roundRect(ctx, 490, 84, 300, 54, 8); ctx.fill();
    ctx.strokeStyle = '#ffd83d';
    ctx.lineWidth = 1.6;
    roundRect(ctx, 490, 84, 300, 54, 8); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText(b.text, 640, 104);
    ctx.fillStyle = '#ffd83d';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText(b.sub, 640, 126);
  }
}

function drawTitleScreen(ctx, state) {
  ctx.fillStyle = 'rgba(6,12,20,0.62)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#0b1526';
  roundRect(ctx, 290, 96, 700, 288, 14); ctx.fill();
  ctx.strokeStyle = '#ffd83d';
  ctx.lineWidth = 2.4;
  roundRect(ctx, 290, 96, 700, 288, 14); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 64px ${FONT}`;
  ctx.fillText('TIDEBREAKER', 640, 152);
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillStyle = TEAMS[0].kit.main;
  ctx.fillText('TIDEPOOL', 520, 196);
  ctx.fillStyle = '#ffffff';
  ctx.fillText('v', 640, 196);
  ctx.fillStyle = TEAMS[1].kit.main;
  ctx.fillText('EMBERFALL', 760, 196);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('5v5 soccer · 90 minutes in about three · build attacks, press, shoot', 640, 228);

  ctx.font = `bold 17px ${FONT}`;
  ctx.fillStyle = state.difficulty.id === 0 ? '#ffd83d' : 'rgba(255,255,255,0.6)';
  ctx.fillText('1 · AMATEUR', 540, 268);
  ctx.fillStyle = state.difficulty.id === 1 ? '#ffd83d' : 'rgba(255,255,255,0.6)';
  ctx.fillText('2 · PRO', 740, 268);

  const pulse = 0.75 + Math.sin(state.time * 4) * 0.25;
  ctx.fillStyle = `rgba(255,216,61,${pulse})`;
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText('PRESS ENTER OR CLICK TO KICK OFF', 640, 316);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = `13px ${FONT}`;
  ctx.fillText('You steer Tidepool (teal stripes). Pass J · Through K · Shoot hold L · Sprint Shift', 640, 352);
}

function drawPausedScreen(ctx, state) {
  ctx.fillStyle = 'rgba(6,12,20,0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 44px ${FONT}`;
  ctx.fillText('PAUSED', 640, 220);
  ctx.font = `16px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText('P or Enter to resume · R to restart the match', 640, 262);
}

function drawFullTimeScreen(ctx, state) {
  ctx.fillStyle = 'rgba(6,12,20,0.6)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.fillStyle = '#0b1526';
  roundRect(ctx, 300, 84, 680, 312, 14); ctx.fill();
  ctx.strokeStyle = '#ffd83d';
  ctx.lineWidth = 2.4;
  roundRect(ctx, 300, 84, 680, 312, 14); ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd83d';
  ctx.font = `bold 30px ${FONT}`;
  ctx.fillText('FULL TIME', 640, 122);

  ctx.fillStyle = TEAMS[0].kit.main;
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText(TEAMS[0].name, 470, 168);
  ctx.fillStyle = TEAMS[1].kit.main;
  ctx.fillText(TEAMS[1].name, 810, 168);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 64px ${FONT}`;
  ctx.fillText(`${state.score[0]} – ${state.score[1]}`, 640, 182);

  ctx.font = `15px ${FONT}`;
  const left = state.scorers.filter((s) => s.teamId === 0);
  const right = state.scorers.filter((s) => s.teamId === 1);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  left.slice(0, 5).forEach((s, i) => ctx.fillText(`${s.name} ${s.minute}'`, 470, 226 + i * 20));
  right.slice(0, 5).forEach((s, i) => ctx.fillText(`${s.name} ${s.minute}'`, 810, 226 + i * 20));
  if (state.scorers.length === 0) ctx.fillText('No goals — a cagey stalemate', 640, 236);

  ctx.fillStyle = '#ffd83d';
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillText(state.winnerText, 640, 338);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = `14px ${FONT}`;
  ctx.fillText('ENTER or click for a rematch', 640, 368);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
