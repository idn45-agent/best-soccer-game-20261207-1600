// The match: the state machine that owns the clock, the score, possession,
// tackles, goals, kickoffs and restarts, and the human's controls. Phases
// run title -> play -> goal celebration -> kickoff, with restart labels for
// throw-ins, corners and goal kicks, and a full-time whistle at 90:00 that
// ends the match on a final-score screen. Everything else (AI, keepers,
// ball physics) is called from here once per fixed tick.

import { DIFFICULTY, MATCH, PITCH, TEAMS, TUNING } from './config.js';
import { makeRng, clamp, dist, angleTo, rngChance } from './random.js';
import { crossedGoalLine, goalLineX, postPositions } from './pitch.js';
import { createBall, stepBall, ballSpeed, kickBall, passBallTo, bounceOffPost } from './ball.js';
import { createTeamPlayers, resetToFormation, movePlayerBy, movePlayerToward, playerSpeed, updateStamina } from './player.js';
import { updateTeamAI, choosePassTarget, chooseThroughTarget, nearestPlayer } from './team-ai.js';
import { updateGoalkeeper, goalkeeperSave } from './goalkeeper.js';
import { keyDown, keyPressed, moveVector } from './input.js';

export const HUMAN_TEAM = 0;

export function createMatch(seed, difficultyId) {
  const rng = makeRng(seed);
  const state = {
    rng,
    seed,
    difficulty: DIFFICULTY[difficultyId || 0],
    teams: TEAMS.map((t) => ({ info: t, players: createTeamPlayers(t, rng) })),
    ball: createBall(),
    score: [0, 0],
    scorers: [],
    clock: 0,               // match minutes, 0..90
    time: 0,                // simulation seconds, for animation
    phase: 'title',
    phaseTimer: 0,
    controlled: null,
    shotCharge: 0,
    charging: false,
    pressBoost: 0,
    banner: null,           // { text, sub, timer, kind }
    events: [],             // sound/crowd cues drained by main each frame
    crowdExcitement: 0.25,
    lastShooter: null,
    pressingPlayer: null,
    restart: null,          // { kind, teamId, x, y }
    demo: false,            // both teams AI (test mode)
    tick: 0,                // play ticks elapsed; alternates AI update order
    mouseSeen: false,
    winnerText: '',
  };
  resetToKickoff(state, HUMAN_TEAM);
  return state;
}

export function clockText(state) {
  const totalSeconds = Math.min(90 * 60, Math.floor(state.clock * 60));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function resetToKickoff(state, kickoffTeamId) {
  for (const team of state.teams) {
    for (const p of team.players) resetToFormation(p);
  }
  const ball = state.ball;
  ball.x = PITCH.cx; ball.y = PITCH.cy;
  ball.vx = 0; ball.vy = 0; ball.z = 0; ball.vz = 0;
  ball.intended = null;
  ball.trail = [];
  // The kickoff team's midfielder stands over the ball at the centre spot.
  const taker = state.teams[kickoffTeamId].players[3];
  taker.x = PITCH.cx - (TEAMS[kickoffTeamId].attacksRight ? 12 : -12);
  taker.y = PITCH.cy;
  taker.dir = TEAMS[kickoffTeamId].attacksRight ? 0 : Math.PI;
  ball.owner = taker;
  ball.lastTouch = kickoffTeamId;
  state.lastShooter = null;
  updateControlled(state, true);
}

function startMatch(state) {
  state.score = [0, 0];
  state.scorers = [];
  state.clock = 0;
  state.phase = 'play';
  resetToKickoff(state, HUMAN_TEAM);
  state.events.push({ type: 'whistle' });
  showBanner(state, 'KICK OFF', `${TEAMS[0].name} v ${TEAMS[1].name}`, 1.4, 'info');
}

function showBanner(state, text, sub, seconds, kind) {
  state.banner = { text, sub, timer: seconds, kind };
}

// The human steers the outfield player nearest the ball; the carrier when
// Tidepool have it. Switching has hysteresis so control does not flicker
// between two close team-mates.
export function updateControlled(state, force) {
  if (state.demo) { state.controlled = null; return; }
  const ball = state.ball;
  if (ball.owner && ball.owner.teamId === HUMAN_TEAM) {
    state.controlled = ball.owner;
    return;
  }
  const nearest = nearestPlayer(state.teams[HUMAN_TEAM].players, ball.x, ball.y,
    (p) => p.role !== 'GK');
  if (!nearest) return;
  if (force || !state.controlled ||
      dist(nearest.x, nearest.y, ball.x, ball.y) <
      dist(state.controlled.x, state.controlled.y, ball.x, ball.y) - 24) {
    state.controlled = nearest;
  }
}

// A tackle: win the ball cleanly, or stumble past and leave the carrier
// free. Facing the carrier's run and fresh legs both help.
export function attemptTackle(state, tackler) {
  const carrier = state.ball.owner;
  if (!carrier || carrier.teamId === tackler.teamId) return false;
  if (tackler.tackleCooldown > 0) return false;
  if (dist(tackler.x, tackler.y, carrier.x, carrier.y) > TUNING.tackleRange + 4) return false;
  tackler.tackleCooldown = 0.9;
  const facing = Math.cos(carrier.dir - angleTo(carrier.x, carrier.y, tackler.x, tackler.y));
  let chance = 0.58 + facing * 0.14 + (tackler.stamina - carrier.stamina) * 0.0012;
  if (state.pressBoost > 0 && tackler.teamId === HUMAN_TEAM) chance += 0.1;
  if (rngChance(state.rng, clamp(chance, 0.15, 0.9))) {
    state.ball.owner = tackler;
    state.ball.lastTouch = tackler.teamId;
    state.ball.intended = null;
    tackler.dir = angleTo(tackler.x, tackler.y, carrier.x, carrier.y);
    state.events.push({ type: 'tackle' });
    updateControlled(state, true);
    return true;
  }
  tackler.stumble = 0.38;
  return false;
}

function humanShoot(state, carrier, input, charge) {
  const team = TEAMS[HUMAN_TEAM];
  const goalX = goalLineX(1);
  let angle;
  const mv = moveVector(input);
  if (state.mouseSeen) {
    angle = angleTo(carrier.x, carrier.y, input.mouse.x, input.mouse.y);
  } else if (mv.x !== 0 || mv.y !== 0) {
    angle = Math.atan2(mv.y, mv.x);
  } else {
    const gk = state.teams[1].players[0];
    const cornerY = gk.y < PITCH.cy ? PITCH.cy + PITCH.goalHalf * 0.7 : PITCH.cy - PITCH.goalHalf * 0.7;
    angle = angleTo(carrier.x, carrier.y, goalX, cornerY);
  }
  // Wild swings on a full charge spray the shot a little.
  angle += (state.rng() * 2 - 1) * charge * 0.045;
  const speed = TUNING.shotMinSpeed + charge * (TUNING.shotMaxSpeed - TUNING.shotMinSpeed);
  kickBall(state.ball, angle, speed, charge * 320, carrier);
  state.lastShooter = carrier;
  state.events.push({ type: 'kick', power: 0.5 + charge * 0.5 });
}

function humanControl(state, input, dt) {
  const p = state.controlled;
  if (!p) return;
  const ball = state.ball;
  const mv = moveVector(input);
  const moving = mv.x !== 0 || mv.y !== 0;
  p.sprinting = keyDown(input, 'ShiftLeft', 'ShiftRight') && p.stamina > 2 && moving;

  if (input.mouse.x !== 640 || input.mouse.y !== 240) state.mouseSeen = true;

  if (ball.owner === p) {
    // Charging a shot slows the dribble; releasing fires it.
    const shootHeld = keyDown(input, 'KeyL', 'KeyC', 'Space');
    if (shootHeld) {
      state.charging = true;
      state.shotCharge = Math.min(1, state.shotCharge + dt / TUNING.shotChargeTime);
    } else if (state.charging) {
      humanShoot(state, p, input, Math.max(0.18, state.shotCharge));
      state.charging = false;
      state.shotCharge = 0;
    }
    if (keyPressed(input, 'KeyJ', 'KeyZ')) {
      const aim = moving ? Math.atan2(mv.y, mv.x) : p.dir;
      const target = choosePassTarget(state, p, aim);
      if (target) {
        passBallTo(ball, target.x + target.vx * 0.16, target.y + target.vy * 0.16, p, target);
        state.events.push({ type: 'kick', power: 0.45 });
        state.charging = false; state.shotCharge = 0;
      }
    } else if (keyPressed(input, 'KeyK', 'KeyX')) {
      const through = chooseThroughTarget(state, p);
      if (through) {
        passBallTo(ball, through.x, through.y, p, through.receiver);
        state.events.push({ type: 'kick', power: 0.55 });
        state.charging = false; state.shotCharge = 0;
      }
    }
    const speed = playerSpeed(p, true) * (state.charging ? 0.45 : 1);
    if (moving) movePlayerBy(p, mv.x, mv.y, speed, dt);
    else { p.vx = 0; p.vy = 0; }
  } else {
    state.charging = false;
    state.shotCharge = 0;
    if (keyPressed(input, 'KeyJ', 'KeyZ', 'Space', 'KeyL', 'KeyC')) {
      attemptTackle(state, p);
    }
    if (keyPressed(input, 'KeyK', 'KeyX')) {
      // Call the press: the nearest team-mate hunts the carrier hard.
      state.pressBoost = 2.4;
      state.events.push({ type: 'press' });
    }
    if (keyPressed(input, 'Tab', 'KeyQ')) updateControlled(state, true);
    if (moving) movePlayerBy(p, mv.x, mv.y, playerSpeed(p, false), dt);
    else { p.vx = 0; p.vy = 0; }
  }
}

// Loose-ball collection and deflections: the intended receiver controls a
// firm pass; anyone else needs the ball slow, or it ricochets off them.
function resolvePossession(state) {
  const ball = state.ball;
  if (ball.owner) return;

  for (const team of state.teams) {
    const gk = team.players[0];
    const towardGoal = TEAMS[team.info.id].attacksRight ? ball.vx < -140 : ball.vx > 140;
    if (towardGoal && ball.z < PITCH.barHeight &&
        dist(gk.x, gk.y, ball.x, ball.y) < 21) {
      goalkeeperSave(state, gk);
      return;
    }
  }

  let nearest = null, nearestD = Infinity;
  for (const team of state.teams) {
    for (const p of team.players) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      if (d < nearestD) { nearestD = d; nearest = p; }
    }
  }
  if (!nearest || nearestD > TUNING.controlRadius + 3 || ball.z > 12) return;

  const speed = ballSpeed(ball);
  const isReceiver = ball.intended === nearest;
  if (isReceiver || speed < 265) {
    ball.owner = nearest;
    ball.lastTouch = nearest.teamId;
    ball.intended = null;
    ball.vx = 0; ball.vy = 0;
    if (nearest.role !== 'GK') {
      nearest.dir = angleTo(nearest.x, nearest.y,
        goalLineX(TEAMS[nearest.teamId].attacksRight ? 1 : 0), PITCH.cy);
    }
    updateControlled(state, true);
  } else if (speed >= 265) {
    // Too hot to control: it deflects off the player and stays live.
    const a = angleTo(nearest.x, nearest.y, ball.x, ball.y) + (state.rng() - 0.5) * 0.7;
    ball.vx = Math.cos(a) * speed * 0.38;
    ball.vy = Math.sin(a) * speed * 0.38;
    ball.lastTouch = nearest.teamId;
    ball.intended = null;
  }
}

function checkPosts(state) {
  const ball = state.ball;
  if (ball.owner || ball.z > PITCH.barHeight) return;
  for (const side of [0, 1]) {
    for (const post of postPositions(side)) {
      if (dist(ball.x, ball.y, post.x, post.y) < TUNING.ballRadius + 4.5) {
        bounceOffPost(ball, post);
        state.events.push({ type: 'post' });
        return;
      }
    }
  }
}

function celebrateGoal(state, scoringTeamId, side) {
  state.score[scoringTeamId]++;
  const minute = Math.min(90, Math.floor(state.clock) + 1);
  const scorer = state.lastShooter && state.lastShooter.teamId === scoringTeamId
    ? state.lastShooter
    : nearestPlayer(state.teams[scoringTeamId].players, state.ball.x, state.ball.y,
        (p) => p.role !== 'GK');
  state.scorers.push({ teamId: scoringTeamId, name: scorer ? scorer.name : '—', minute });
  state.phase = 'goal';
  state.phaseTimer = MATCH.goalPause;
  state.crowdExcitement = 1;
  state.events.push({ type: 'goal', teamId: scoringTeamId });
  for (const p of state.teams[scoringTeamId].players) p.celebrate = MATCH.goalPause;
  showBanner(state, 'GOAL!',
    `${scorer ? scorer.name : ''} ${minute}' · ${TEAMS[0].short} ${state.score[0]}–${state.score[1]} ${TEAMS[1].short}`,
    MATCH.goalPause, 'goal');
  // Settle the ball in the net.
  const lineX = goalLineX(side);
  const dir = side === 0 ? -1 : 1;
  state.ball.x = lineX + dir * (PITCH.goalDepth - 8);
  state.ball.vx *= 0.1; state.ball.vy *= 0.1; state.ball.vz = 0;
  state.ball.owner = null;
  state.kickoffTeam = 1 - scoringTeamId;
}

function beginRestart(state, kind, teamId, x, y) {
  state.phase = 'restart';
  state.phaseTimer = MATCH.restartPause;
  state.restart = { kind, teamId, x, y };
  const label = kind === 'throw' ? 'THROW-IN' : kind === 'corner' ? 'CORNER' : 'GOAL KICK';
  showBanner(state, label, TEAMS[teamId].name, MATCH.restartPause, 'info');
  state.ball.x = x; state.ball.y = y;
  state.ball.vx = 0; state.ball.vy = 0; state.ball.z = 0; state.ball.vz = 0;
  state.ball.owner = null;
  state.ball.intended = null;
  state.events.push({ type: 'whistle' });
}

function takeRestart(state) {
  const r = state.restart;
  if (!r) return;
  if (r.kind === 'goalkick') {
    const gk = state.teams[r.teamId].players[0];
    const side = TEAMS[r.teamId].attacksRight ? 0 : 1;
    gk.x = goalLineX(side) + (side === 0 ? 26 : -26);
    gk.y = PITCH.cy;
    state.ball.owner = gk;
    gk.holdTimer = 0;
  } else {
    const taker = nearestPlayer(state.teams[r.teamId].players, r.x, r.y,
      (p) => p.role !== 'GK');
    taker.x = r.x; taker.y = r.y;
    taker.dir = angleTo(r.x, r.y, PITCH.cx, PITCH.cy);
    state.ball.owner = taker;
  }
  state.ball.lastTouch = r.teamId;
  state.restart = null;
  state.phase = 'play';
  updateControlled(state, true);
}

// Out-of-bounds and goal-line rulings, checked after the ball moves.
function checkBoundaries(state) {
  const ball = state.ball;
  if (state.phase !== 'play') return;

  const side = crossedGoalLine(ball);
  if (side !== -1) {
    if (ball.z > PITCH.barHeight) {
      // Over the bar: goal kick to the defending keeper.
      const defending = side === 0 ? 0 : 1;
      beginRestart(state, 'goalkick', defending, goalLineX(side), PITCH.cy);
      return;
    }
    celebrateGoal(state, side === 1 ? 0 : 1, side);
    return;
  }

  if (ball.y < PITCH.y0 - 4 || ball.y > PITCH.y1 + 4) {
    const teamId = ball.lastTouch === 0 ? 1 : 0;
    beginRestart(state, 'throw', teamId,
      clamp(ball.x, PITCH.x0 + 20, PITCH.x1 - 20),
      ball.y < PITCH.cy ? PITCH.y0 + 9 : PITCH.y1 - 9);
    return;
  }

  if (ball.x < PITCH.x0 - PITCH.goalDepth - 6 || ball.x > PITCH.x1 + PITCH.goalDepth + 6) {
    const outSide = ball.x < PITCH.cx ? 0 : 1;
    const attackingTeam = outSide === 1 ? 0 : 1;
    if (ball.lastTouch === attackingTeam) {
      beginRestart(state, 'goalkick', 1 - attackingTeam, goalLineX(outSide), PITCH.cy);
    } else {
      beginRestart(state, 'corner', attackingTeam,
        outSide === 0 ? PITCH.x0 + 10 : PITCH.x1 - 10,
        ball.y < PITCH.cy ? PITCH.y0 + 10 : PITCH.y1 - 10);
    }
  }
}

function endMatch(state) {
  state.phase = 'fulltime';
  state.clock = 90;
  state.events.push({ type: 'whistle' });
  state.events.push({ type: 'fulltime' });
  state.winnerText = state.score[0] === state.score[1]
    ? 'A DRAW AT THE FINAL WHISTLE'
    : `${TEAMS[state.score[0] > state.score[1] ? 0 : 1].name} WIN THE TIDE CUP`;
}

function stepPlay(state, input, dt) {
  state.clock += dt * (MATCH.minutes / MATCH.realSeconds);
  if (state.clock >= 90) { endMatch(state); return; }

  state.pressBoost = Math.max(0, state.pressBoost - dt);
  state.pressingPlayer = null;

  updateControlled(state, false);
  if (!state.demo) humanControl(state, input, dt);

  // Alternate which team thinks first each tick, so neither side gets a
  // permanent last-move advantage from the update order.
  state.tick++;
  const order = state.tick % 2 === 0 ? [0, 1] : [1, 0];
  for (const teamId of order) {
    updateTeamAI(state, teamId, dt,
      teamId === HUMAN_TEAM && !state.demo ? state.controlled : null);
  }
  updateGoalkeeper(state, state.teams[0].players[0], dt);
  updateGoalkeeper(state, state.teams[1].players[0], dt);

  // AI tackles: a presser in range lunges when its cooldown allows.
  const carrier = state.ball.owner;
  if (carrier) {
    const presser = nearestPlayer(state.teams[1 - carrier.teamId].players,
      carrier.x, carrier.y, (p) => p.role !== 'GK');
    const isHumanPresser = !state.demo && presser === state.controlled;
    if (presser && !isHumanPresser &&
        dist(presser.x, presser.y, carrier.x, carrier.y) < TUNING.tackleRange) {
      attemptTackle(state, presser);
    }
  }

  for (const team of state.teams) {
    for (const p of team.players) {
      if (p.stumble > 0) { p.stumble -= dt; p.vx = 0; p.vy = 0; }
      updateStamina(p, dt);
      p.celebrate = Math.max(0, p.celebrate - dt);
      p.x = clamp(p.x, PITCH.x0 - 18, PITCH.x1 + 18);
      p.y = clamp(p.y, PITCH.y0 - 14, PITCH.y1 + 14);
    }
  }

  stepBall(state.ball, dt);
  checkPosts(state);
  resolvePossession(state);
  checkBoundaries(state);
}

export function stepMatch(state, input, dt) {
  state.time += dt;
  if (state.banner) {
    state.banner.timer -= dt;
    if (state.banner.timer <= 0) state.banner = null;
  }
  state.crowdExcitement = Math.max(0.22, state.crowdExcitement - dt * 0.16);

  if (keyPressed(input, 'KeyM')) state.events.push({ type: 'mute' });

  switch (state.phase) {
    case 'title': {
      if (keyPressed(input, 'Digit1')) state.difficulty = DIFFICULTY[0];
      if (keyPressed(input, 'Digit2')) state.difficulty = DIFFICULTY[1];
      if (keyPressed(input, 'Enter') || input.mouse.clicked) startMatch(state);
      // Gentle idle: players hold formation, ball on the spot.
      stepBall(state.ball, dt);
      break;
    }
    case 'play': {
      if (keyPressed(input, 'KeyP', 'Escape')) { state.phase = 'paused'; break; }
      if (keyPressed(input, 'KeyR')) { startMatch(state); break; }
      stepPlay(state, input, dt);
      break;
    }
    case 'goal': {
      state.phaseTimer -= dt;
      for (const team of state.teams) {
        for (const p of team.players) p.celebrate = Math.max(0, p.celebrate - dt);
      }
      stepBall(state.ball, dt);
      if (state.phaseTimer <= 0) {
        resetToKickoff(state, state.kickoffTeam ?? 1);
        state.phase = 'play';
        state.events.push({ type: 'whistle' });
      }
      break;
    }
    case 'restart': {
      state.phaseTimer -= dt;
      // Both sides drift back toward shape while the label shows.
      for (const team of state.teams) {
        for (const p of team.players) {
          if (p.role === 'GK') continue;
          movePlayerToward(p, p.x, p.y, 0, dt);
        }
      }
      if (state.phaseTimer <= 0) takeRestart(state);
      break;
    }
    case 'paused': {
      if (keyPressed(input, 'KeyP', 'Escape', 'Enter')) state.phase = 'play';
      if (keyPressed(input, 'KeyR')) startMatch(state);
      break;
    }
    case 'fulltime': {
      if (keyPressed(input, 'Enter') || input.mouse.clicked) startMatch(state);
      break;
    }
  }
}
