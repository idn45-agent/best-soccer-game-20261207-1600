// Goalkeepers: they shuffle along an arc in front of their line tracking
// the ball's height, step out when the ball is far, and dive — a committed
// lunge toward the ball's path — when a shot comes in close and fast. A
// dive that reaches the ball parries it away; a shot beyond reach or
// lifted over the bar beats them.

import { PITCH, TEAMS, TUNING } from './config.js';
import { goalLineX } from './pitch.js';
import { clamp, dist } from './random.js';
import { movePlayerToward, playerSpeed } from './player.js';
import { ballSpeed } from './ball.js';

export function goalkeeperHome(state, gk) {
  const team = TEAMS[gk.teamId];
  const side = team.attacksRight ? 0 : 1;
  const lineX = goalLineX(side);
  const dir = side === 0 ? 1 : -1;
  // Step out as the ball gets closer to this goal; stay on the line when
  // play is at the far end.
  const ballDist = Math.abs(state.ball.x - lineX);
  const out = clamp(46 - ballDist * 0.045, 8, 34);
  // Track the ball's height, clamped a little beyond the posts.
  const y = clamp(
    PITCH.cy + (state.ball.y - PITCH.cy) * 0.62,
    PITCH.cy - PITCH.goalHalf - 6, PITCH.cy + PITCH.goalHalf + 6);
  return { x: lineX + dir * out, y };
}

// Commit to a dive when a fast ball is heading at this goal inside the
// reaction window. The dive moves the keeper toward the intercept point;
// whether it arrives in time is decided by distance, not a coin flip.
export function goalkeeperDive(state, gk, dt) {
  const ball = state.ball;
  const team = TEAMS[gk.teamId];
  const side = team.attacksRight ? 0 : 1;
  const lineX = goalLineX(side);
  const towardGoal = side === 0 ? ball.vx < -160 : ball.vx > 160;
  if (!towardGoal || ball.owner) return false;

  const timeToLine = Math.abs((lineX - ball.x) / ball.vx);
  if (timeToLine > state.difficulty.gkReaction + 0.34) return false;
  const interceptY = ball.y + ball.vy * timeToLine;
  if (Math.abs(interceptY - PITCH.cy) > PITCH.goalHalf + 14) return false;
  if (ball.z > PITCH.barHeight) return false;

  gk.diving = 0.42;
  gk.diveDir = interceptY < gk.y ? -1 : 1;
  const reach = 118; // dive speed: covers the mouth if started in time
  movePlayerToward(gk, gk.x, interceptY, reach * 3.1, dt);
  return true;
}

// A save: the keeper's gloves reach the ball. Parry it wide and loose so
// the rebound stays live for attackers and defenders alike.
export function goalkeeperSave(state, gk) {
  const ball = state.ball;
  const team = TEAMS[gk.teamId];
  const side = team.attacksRight ? 0 : 1;
  const away = side === 0 ? 1 : -1;
  const wide = ball.y < PITCH.cy ? -1 : 1;
  ball.vx = away * (150 + ballSpeed(ball) * 0.22);
  ball.vy = wide * (190 + state.rng() * 90);
  ball.vz = Math.max(ball.vz, 60);
  ball.owner = null;
  ball.intended = null;
  ball.lastTouch = gk.teamId;
  gk.diving = Math.max(gk.diving, 0.3);
  state.events.push({ type: 'save' });
}

export function updateGoalkeeper(state, gk, dt) {
  const ball = state.ball;
  gk.diving = Math.max(0, gk.diving - dt);

  // Holding the ball: roll it out to the most open defender.
  if (ball.owner === gk) {
    gk.holdTimer = (gk.holdTimer || 0) + dt;
    if (gk.holdTimer > 0.7) {
      gk.holdTimer = 0;
      const mates = state.teams[gk.teamId].players.filter((p) => p.role !== 'GK');
      let best = mates[0], bestScore = -Infinity;
      for (const m of mates) {
        const opp = state.teams[1 - gk.teamId].players;
        let nearest = Infinity;
        for (const o of opp) nearest = Math.min(nearest, dist(m.x, m.y, o.x, o.y));
        if (nearest > bestScore) { bestScore = nearest; best = m; }
      }
      const angle = Math.atan2(best.y - gk.y, best.x - gk.x);
      ball.vx = Math.cos(angle) * 430;
      ball.vy = Math.sin(angle) * 430;
      ball.vz = 120;
      ball.owner = null;
      ball.intended = best;
      ball.lastTouch = gk.teamId;
      state.events.push({ type: 'kick', power: 0.5 });
    }
    return;
  }

  const diving = goalkeeperDive(state, gk, dt);
  if (!diving) {
    const home = goalkeeperHome(state, gk);
    movePlayerToward(gk, home.x, home.y, playerSpeed(gk, false) * 1.06, dt);
  }

  // Claim a slow loose ball rolling into the box.
  if (!ball.owner && ball.z < 8 && ballSpeed(ball) < 240) {
    const side = TEAMS[gk.teamId].attacksRight ? 0 : 1;
    const inBox = Math.abs(ball.x - goalLineX(side)) < PITCH.boxW &&
      Math.abs(ball.y - PITCH.cy) < PITCH.boxH / 2;
    if (inBox && dist(gk.x, gk.y, ball.x, ball.y) < TUNING.controlRadius + 6) {
      ball.owner = gk;
      ball.lastTouch = gk.teamId;
      gk.holdTimer = 0;
    }
  }
}
