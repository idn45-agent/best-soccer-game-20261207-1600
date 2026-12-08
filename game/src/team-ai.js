// Team AI: formation anchors that shift with the ball so the whole side
// moves as a block, support runs that offer the carrier a forward option,
// loose goal-side marking, pressing (the nearest defender hunts the ball
// carrier), and the carrier's own decisions — dribble into space, pass
// under pressure, shoot in range. This is what makes building an attack
// pay more than chasing the ball.

import { PITCH, TEAMS, TUNING } from './config.js';
import { anchorToCanvas, goalLineX } from './pitch.js';
import { clamp, dist, angleTo, rngChance } from './random.js';
import { movePlayerToward, playerSpeed } from './player.js';
import { kickBall, passBallTo } from './ball.js';

// Where a player wants to stand: their formation anchor, dragged toward
// the ball so the team compresses around play, then pushed up or dropped
// deep depending on who has possession.
export function formationAnchor(state, player) {
  const team = TEAMS[player.teamId];
  const base = anchorToCanvas(team, player.ax, player.ay);
  const ballPull = (state.ball.x - PITCH.cx) * 0.22;
  const hasBall = state.ball.owner && state.ball.owner.teamId === player.teamId;
  const push = hasBall ? (team.attacksRight ? 26 : -26) : (team.attacksRight ? -14 : 14);
  return {
    x: clamp(base.x + ballPull + push * player.ax, PITCH.x0 + 14, PITCH.x1 - 14),
    y: clamp(base.y + (state.ball.y - PITCH.cy) * 0.18, PITCH.y0 + 12, PITCH.y1 - 12),
  };
}

export function nearestPlayer(players, x, y, filter) {
  let best = null, bestD = Infinity;
  for (const p of players) {
    if (filter && !filter(p)) continue;
    const d = dist(p.x, p.y, x, y);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

// The opponent a defender loosely marks: the nearest attacker, stayed
// goal-side of so passes have to beat them, not just reach a shirt.
export function markOpponent(state, defender) {
  const opponents = state.teams[1 - defender.teamId].players
    .filter((p) => p.role !== 'GK');
  const mark = nearestPlayer(opponents, defender.x, defender.y);
  if (!mark) return formationAnchor(state, defender);
  const ownGoalX = goalLineX(TEAMS[defender.teamId].attacksRight ? 0 : 1);
  const gx = mark.x + (ownGoalX - mark.x) * 0.22;
  const gy = mark.y + (PITCH.cy - mark.y) * 0.08;
  return { x: gx, y: gy };
}

// A support run: the best-placed team-mate without the ball sprints into
// the space ahead of the carrier so a through pass has somewhere to go.
export function supportRunTarget(state, runner) {
  const team = TEAMS[runner.teamId];
  const dir = team.attacksRight ? 1 : -1;
  const ahead = state.ball.x + dir * 150;
  const lane = runner.ay < 0.5 ? PITCH.y0 + PITCH.h * 0.24 : PITCH.y0 + PITCH.h * 0.76;
  return {
    x: clamp(ahead, PITCH.x0 + 30, PITCH.x1 - 30),
    y: clamp(lane + (state.ball.y - PITCH.cy) * 0.25, PITCH.y0 + 20, PITCH.y1 - 20),
  };
}

// The support runner to highlight: the team-mate sprinting into space
// for the side in possession — the AI's chosen runner while a carrier
// dribbles, or the furthest-forward free team-mate while a pass travels.
// Render draws the cue; the AI's movement already sends this player.
export function supportRunnerFor(state) {
  const ball = state.ball;
  const anchor = ball.owner || ball.intended;
  if (!anchor) return null;
  const team = TEAMS[anchor.teamId];
  const dir = team.attacksRight ? 1 : -1;
  let best = null, bestScore = -Infinity;
  for (const p of state.teams[anchor.teamId].players) {
    if (p === ball.owner || p === ball.intended || p.role === 'GK') continue;
    const score = (p.x - ball.x) * dir + (p.role === 'FW' ? 40 : 0);
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

// Pick the pass receiver: score every team-mate by alignment with the
// passer's aim (or facing), openness, and forward progress, then take the
// best. Used by the human's pass button and by AI carriers alike.
export function choosePassTarget(state, passer, aimAngle) {
  const team = TEAMS[passer.teamId];
  const dir = team.attacksRight ? 1 : -1;
  let best = null, bestScore = -Infinity;
  for (const mate of state.teams[passer.teamId].players) {
    if (mate === passer || mate.role === 'GK') continue;
    const d = dist(passer.x, passer.y, mate.x, mate.y);
    if (d < 26) continue;
    const toMate = angleTo(passer.x, passer.y, mate.x, mate.y);
    let align = Math.cos(toMate - aimAngle);
    const forward = ((mate.x - passer.x) * dir) / PITCH.w;
    const nearestOpp = nearestPlayer(
      state.teams[1 - passer.teamId].players, mate.x, mate.y);
    const openness = nearestOpp ? Math.min(1, dist(mate.x, mate.y, nearestOpp.x, nearestOpp.y) / 90) : 1;
    const score = align * 2.2 + forward * 1.1 + openness * 0.9 - d / 900;
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  return best;
}

// A through pass leads the best forward runner into space instead of
// playing to feet.
export function chooseThroughTarget(state, passer) {
  const team = TEAMS[passer.teamId];
  const dir = team.attacksRight ? 1 : -1;
  let best = null, bestScore = -Infinity;
  for (const mate of state.teams[passer.teamId].players) {
    if (mate === passer || mate.role === 'GK') continue;
    const ahead = (mate.x - passer.x) * dir;
    if (ahead < 10) continue;
    const score = ahead + (mate.role === 'FW' ? 60 : 0);
    if (score > bestScore) { bestScore = score; best = mate; }
  }
  if (!best) return null;
  return {
    receiver: best,
    x: clamp(best.x + dir * 95, PITCH.x0 + 24, PITCH.x1 - 24),
    y: clamp(best.y + (PITCH.cy - best.y) * 0.2, PITCH.y0 + 18, PITCH.y1 - 18),
  };
}

// The presser: nearest outfield defender to the opposing carrier. The
// second-nearest holds the passing lane instead of both diving in.
export function choosePresser(state, defendingTeamId) {
  const carrier = state.ball.owner;
  if (!carrier) return null;
  return nearestPlayer(
    state.teams[defendingTeamId].players, carrier.x, carrier.y,
    (p) => p.role !== 'GK');
}

// One AI decision tick for a carrier: shoot in range, pass when pressed,
// otherwise dribble toward goal, veering away from the nearest defender.
export function decideCarrierAction(state, carrier, dt) {
  const team = TEAMS[carrier.teamId];
  const dir = team.attacksRight ? 1 : -1;
  const goalX = goalLineX(team.attacksRight ? 1 : 0);
  const distGoal = Math.abs(goalX - carrier.x);
  const presser = nearestPlayer(
    state.teams[1 - carrier.teamId].players, carrier.x, carrier.y,
    (p) => p.role !== 'GK');
  const pressDist = presser ? dist(carrier.x, carrier.y, presser.x, presser.y) : 999;

  carrier.thinkTimer -= dt;
  if (carrier.thinkTimer <= 0) {
    carrier.thinkTimer = state.difficulty.aiThink * (0.7 + state.rng() * 0.6);
    if (distGoal < 270 && Math.abs(carrier.y - PITCH.cy) < 150) {
      shootAtGoal(state, carrier);
      return;
    }
    if (pressDist < 62 || rngChance(state.rng, 0.3)) {
      const through = distGoal < 520 && rngChance(state.rng, 0.35)
        ? chooseThroughTarget(state, carrier) : null;
      if (through) {
        passBallTo(state.ball, through.x, through.y, carrier, through.receiver);
        state.events.push({ type: 'kick', power: 0.5 });
        return;
      }
      const aim = Math.atan2(PITCH.cy - carrier.y, (goalX - carrier.x));
      const target = choosePassTarget(state, carrier, aim);
      if (target) {
        passBallTo(state.ball, target.x + target.vx * 0.18, target.y + target.vy * 0.18, carrier, target);
        state.events.push({ type: 'kick', power: 0.45 });
        return;
      }
    }
  }

  // Dribble: head for goal, swerve from the presser, sprint in open field.
  let tx = goalX, ty = PITCH.cy + (carrier.y - PITCH.cy) * 0.35;
  if (presser && pressDist < 95) {
    ty += (carrier.y < presser.y ? -1 : 1) * 55;
    tx = carrier.x + dir * 60;
  }
  carrier.sprinting = pressDist > 110 && carrier.stamina > 25;
  movePlayerToward(carrier, tx, ty,
    playerSpeed(carrier, true) * state.difficulty.aiSpeed, dt);
}

// Aim at the far corner from the goalkeeper, with difficulty-based error,
// and lift harder shots so they can beat a dive or clear the bar.
export function shootAtGoal(state, shooter) {
  const team = TEAMS[shooter.teamId];
  const goalX = goalLineX(team.attacksRight ? 1 : 0);
  const gk = state.teams[1 - shooter.teamId].players[0];
  const cornerY = gk.y < PITCH.cy
    ? PITCH.cy + PITCH.goalHalf * 0.72
    : PITCH.cy - PITCH.goalHalf * 0.72;
  const err = (state.rng() * 2 - 1) * state.difficulty.aiShotError * 60;
  const angle = angleTo(shooter.x, shooter.y, goalX, cornerY + err);
  const power = 0.55 + state.rng() * 0.45;
  const speed = TUNING.shotMinSpeed + power * (TUNING.shotMaxSpeed - TUNING.shotMinSpeed);
  kickBall(state.ball, angle, speed, power * 300, shooter);
  state.events.push({ type: 'kick', power: 0.6 + power * 0.4 });
  state.lastShooter = shooter;
}

// Move every AI player of one team for this tick. The human's controlled
// player and the goalkeepers are handled elsewhere.
export function updateTeamAI(state, teamId, dt, controlledPlayer) {
  const ball = state.ball;
  const carrier = ball.owner;
  const myBall = carrier && carrier.teamId === teamId;
  const presser = !myBall && carrier ? choosePresser(state, teamId) : null;
  const runner = myBall
    ? nearestPlayer(state.teams[teamId].players, ball.x, ball.y,
        (p) => p.role === 'FW' || p.role === 'MF')
    : null;

  for (const p of state.teams[teamId].players) {
    if (p.role === 'GK' || p === controlledPlayer) continue;
    p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);

    if (carrier === p) {
      decideCarrierAction(state, p, dt);
      continue;
    }

    let target;
    let sprint = false;
    if (!carrier) {
      // Loose ball: the nearest two chase it, the rest hold shape. A
      // defender hunting the pass lane counts as pressing for the HUD cue.
      const chaser = nearestPlayer(state.teams[teamId].players, ball.x, ball.y,
        (q) => q.role !== 'GK');
      if (p === chaser || p === ball.intended) {
        target = { x: ball.x + ball.vx * 0.12, y: ball.y + ball.vy * 0.12 };
        sprint = dist(p.x, p.y, ball.x, ball.y) > 70;
        if (p === chaser && ball.lastTouch !== teamId) state.pressingPlayer = p;
      } else {
        target = formationAnchor(state, p);
      }
    } else if (myBall) {
      if (p === runner && p !== carrier) {
        target = supportRunTarget(state, p);
        sprint = true;
      } else {
        target = formationAnchor(state, p);
      }
    } else if (p === presser) {
      // Press: hunt the carrier, sprinting while stamina lasts.
      target = { x: carrier.x, y: carrier.y };
      sprint = p.stamina > 12;
      state.pressingPlayer = p;
    } else {
      target = markOpponent(state, p);
    }

    p.sprinting = sprint;
    movePlayerToward(p, target.x, target.y,
      playerSpeed(p, false) * state.difficulty.aiSpeed, dt);
  }
}
