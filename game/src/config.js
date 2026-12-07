// TIDEBREAKER configuration: canvas and pitch geometry, the two original
// teams with their kits and 5v5 formations, difficulty levels, and the
// tuning constants the simulation shares. Everything visual or numeric
// that more than one module needs lives here so the match, AI and render
// code agree on one set of numbers.

export const VIEW = { width: 1280, height: 480 };

// The marked playing rectangle inside the canvas. Goals sit on the left and
// right lines and extend GOAL_DEPTH pixels beyond them.
export const PITCH = {
  x0: 56, x1: 1224, y0: 70, y1: 410,
  goalHalf: 47,        // half the goal mouth height
  goalDepth: 24,       // net depth beyond each goal line
  boxW: 152, boxH: 196,      // penalty box
  sixW: 58, sixH: 112,       // six-yard box
  spotDist: 104,             // penalty spot distance from the line
  circleR: 57,               // centre circle radius
  cornerR: 13,               // corner arc radius
  barHeight: 46,             // a lifted ball above this height flies over
};
PITCH.cx = (PITCH.x0 + PITCH.x1) / 2;
PITCH.cy = (PITCH.y0 + PITCH.y1) / 2;
PITCH.w = PITCH.x1 - PITCH.x0;
PITCH.h = PITCH.y1 - PITCH.y0;

// Formation anchors in normalised pitch space: x runs from a team's own
// goal (0) to the goal it attacks (1), y from the top touchline (0) to the
// bottom one (1). Roles: GK goalkeeper, DF defender, MF midfielder, FW forward.
export const FORMATION = [
  { role: 'GK', ax: 0.035, ay: 0.50 },
  { role: 'DF', ax: 0.24, ay: 0.28 },
  { role: 'DF', ax: 0.24, ay: 0.72 },
  { role: 'MF', ax: 0.47, ay: 0.50 },
  { role: 'FW', ax: 0.70, ay: 0.50 },
];

// Two invented clubs. Tidepool wear teal-and-white vertical stripes and
// attack the right goal; Emberfall wear solid ember orange with black
// shorts and attack the left goal. Kits are far apart in hue and pattern so
// both teams read at a glance, even shrunk.
export const TEAMS = [
  {
    id: 0, name: 'TIDEPOOL', short: 'TID', attacksRight: true,
    kit: { main: '#0e7c86', stripe: '#eef7f4', shorts: '#0a3f4a', socks: '#eef7f4', skin: '#d9a06b', hair: '#2c1c10' },
    striped: true,
    players: [
      { name: 'Tovo', number: 1 },
      { name: 'Marn', number: 4 },
      { name: 'Sef', number: 5 },
      { name: 'Rill', number: 8 },
      { name: 'Kado', number: 9 },
    ],
  },
  {
    id: 1, name: 'EMBERFALL', short: 'EMB', attacksRight: false,
    kit: { main: '#e85d1f', stripe: '#1c1c20', shorts: '#1c1c20', socks: '#e85d1f', skin: '#8a5a33', hair: '#0d0d0f' },
    striped: false,
    players: [
      { name: 'Dunn', number: 1 },
      { name: 'Holt', number: 3 },
      { name: 'Maro', number: 6 },
      { name: 'Vex', number: 10 },
      { name: 'Brask', number: 11 },
    ],
  },
];

export const DIFFICULTY = [
  { id: 0, label: 'AMATEUR', aiSpeed: 0.9, aiThink: 0.34, aiShotError: 0.16, gkReaction: 0.30 },
  { id: 1, label: 'PRO', aiSpeed: 1.0, aiThink: 0.2, aiShotError: 0.07, gkReaction: 0.18 },
];

// A 90:00 match clock played over about three real minutes.
export const MATCH = {
  realSeconds: 180,
  minutes: 90,
  goalPause: 2.6,      // celebration seconds before the kickoff
  restartPause: 1.1,   // label seconds before a restart is taken
};

export const TUNING = {
  playerSpeed: 152,        // px/s at full stamina, not sprinting
  sprintSpeed: 218,
  carrierFactor: 0.93,     // dribbling slows the carrier a little
  staminaDrain: 24,        // per second of sprinting
  staminaRegen: 9,         // per second otherwise
  tiredFactor: 0.58,       // speed multiplier on an empty tank
  playerRadius: 12.5,
  controlRadius: 13,       // a loose ball this close can be collected
  tackleRange: 19,
  passMinSpeed: 300,
  passMaxSpeed: 560,
  shotMinSpeed: 470,
  shotMaxSpeed: 850,
  shotChargeTime: 0.75,    // seconds to a full-power shot
  ballFriction: 0.85,      // exponential decay per second on the ground
  ballAirFriction: 0.18,
  ballGravity: 620,        // px/s^2 pulling a lifted ball back down
  ballRadius: 7.2,
};
