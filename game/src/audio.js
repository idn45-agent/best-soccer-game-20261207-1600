// Procedural match audio, all synthesised with WebAudio — no audio files.
// A referee whistle (band-passed noise with a warble), a kick thump scaled
// by shot power, a crowd cheer that swells and decays on a goal, the ping
// off a post, and a soft parry thud for saves. The context starts on the
// first user gesture; M toggles mute.

let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}

export function isMuted() {
  return muted;
}

function noiseBuffer(seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

// Referee whistle: two short blasts for kickoff and restarts, three long
// ones at full time.
export function playWhistle(blasts = 1) {
  if (!ctx || muted) return;
  for (let i = 0; i < blasts; i++) {
    const t0 = ctx.currentTime + i * 0.22;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(0.16);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2400;
    band.Q.value = 9;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.5, t0 + 0.02);
    gain.gain.setValueAtTime(0.5, t0 + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
    src.connect(band).connect(gain).connect(master);
    src.start(t0);
    src.stop(t0 + 0.18);
  }
}

// Boot on ball: a low sine thump whose weight follows the strike power.
export function playKick(power = 0.5) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(120 + power * 60, t0);
  osc.frequency.exponentialRampToValueAtTime(48, t0 + 0.11);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.25 + power * 0.5, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + 0.14);
}

// The crowd erupting: filtered noise swelling up and settling over a few
// seconds, louder and longer for a goal than for a near miss.
export function playCheer(big = true) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const dur = big ? 3.2 : 1.4;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(dur);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(700, t0);
  filter.frequency.linearRampToValueAtTime(1100, t0 + 0.4);
  filter.frequency.linearRampToValueAtTime(600, t0 + dur);
  filter.Q.value = 0.7;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(big ? 0.55 : 0.25, t0 + 0.35);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
  src.stop(t0 + dur);
}

// Woodwork: a bright metallic ping.
export function playPost() {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = 1560;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.3, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + 0.36);
  playCheer(false);
}

// A parried shot: soft glove thud under a murmur of relief.
export function playSave() {
  if (!ctx || muted) return;
  playKick(0.25);
  playCheer(false);
}

// Route one match event to its sound.
export function playEventSound(event) {
  if (!ctx) return;
  switch (event.type) {
    case 'whistle': playWhistle(1); break;
    case 'fulltime': playWhistle(3); playCheer(true); break;
    case 'kick': playKick(event.power ?? 0.5); break;
    case 'goal': playCheer(true); playWhistle(1); break;
    case 'post': playPost(); break;
    case 'save': playSave(); break;
    case 'tackle': playKick(0.3); break;
    case 'mute': toggleMute(); break;
  }
}
