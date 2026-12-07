// ============================================================================
// TRIPPER TRAP — barcode-scanner-triggered sound/visual installation
// ============================================================================
// A USB barcode scanner behaves as a HID keyboard: it "types" the decoded
// string then sends Enter. We listen for keydown globally, buffer characters
// until Enter, and treat the buffered string as one "scan".
// ============================================================================


// ----------------------------------------------------------------------------
// 0. VERSION — bump this on every push, so testers can confirm on the start
//    screen that they're running the latest code and not a cached copy.
// ----------------------------------------------------------------------------

const APP_VERSION = 'v0.4-spike · 2026-12-07 · 140 BPM trance wall';
document.getElementById('app-version').textContent = APP_VERSION;


// ----------------------------------------------------------------------------
// 1. CLOCK + SYNTHS (placeholders — swap for sample playback later)
// ----------------------------------------------------------------------------

// Tone.js schedules every sound 100ms in the future by default ("lookAhead"),
// which suits sequenced music but adds audible lag to live triggers. Zero it
// so a scan plays the moment it arrives.
Tone.context.lookAhead = 0;

// Must be set before building effects: tempo-relative times like '8n.' convert to seconds at construction.
Tone.Transport.bpm.value = WALL.bpm;

// Scans snap to the next step of this grid so players land on the beat (null = play instantly).
const QUANTIZE = '16n';

// Two scanners firing together interleave keystrokes; one-char codes let us split them back apart.
const MAX_SIMULTANEOUS = 4;

const master = new Tone.Limiter(-1).toDestination();
const reverb = new Tone.Reverb({ decay: 2.4, wet: 0.3 }).connect(master);
const leadDelay = new Tone.PingPongDelay({ delayTime: '8n.', feedback: 0.3, wet: 0.25 }).connect(reverb);

const kick = new Tone.MembraneSynth({
  pitchDecay: 0.03,
  octaves: 6,
  envelope: { attack: 0.001, decay: 0.35, sustain: 0 },
}).connect(master);

const hardKickDrive = new Tone.Distortion(0.5).connect(master);
const hardKick = new Tone.MembraneSynth({
  pitchDecay: 0.05,
  octaves: 8,
  envelope: { attack: 0.001, decay: 0.5, sustain: 0 },
}).connect(hardKickDrive);
hardKick.volume.value = -6;

const snareNoise = new Tone.NoiseSynth({
  noise: { type: 'white' },
  envelope: { attack: 0.001, decay: 0.18, sustain: 0 },
}).connect(master);
snareNoise.volume.value = -6;
const snareBody = new Tone.MembraneSynth({
  pitchDecay: 0.01,
  octaves: 2,
  envelope: { attack: 0.001, decay: 0.12, sustain: 0 },
}).connect(master);
snareBody.volume.value = -8;

const clapFilter = new Tone.Filter(1200, 'bandpass').connect(reverb);
const clap = new Tone.NoiseSynth({
  noise: { type: 'white' },
  envelope: { attack: 0.001, decay: 0.2, sustain: 0 },
}).connect(clapFilter);
clap.volume.value = 2;

const hatOptions = { harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5 };
const closedHat = new Tone.MetalSynth({
  ...hatOptions,
  envelope: { attack: 0.001, decay: 0.05, release: 0.01 },
}).connect(master);
closedHat.volume.value = -16;
const openHat = new Tone.MetalSynth({
  ...hatOptions,
  envelope: { attack: 0.001, decay: 0.35, release: 0.1 },
}).connect(master);
openHat.volume.value = -18;

const tom = new Tone.MembraneSynth({
  pitchDecay: 0.08,
  octaves: 2.5,
  envelope: { attack: 0.001, decay: 0.3, sustain: 0 },
}).connect(master);
tom.volume.value = -4;

const clave = new Tone.Synth({
  oscillator: { type: 'triangle' },
  envelope: { attack: 0.001, decay: 0.05, sustain: 0, release: 0.01 },
}).connect(master);
clave.volume.value = -10;

const bass = new Tone.MonoSynth({
  oscillator: { type: 'fatsawtooth', count: 2, spread: 20 },
  envelope: { attack: 0.005, decay: 0.25, sustain: 0.3, release: 0.15 },
  filterEnvelope: { attack: 0.005, decay: 0.2, sustain: 0.3, baseFrequency: 150, octaves: 3.5 },
}).connect(master);
bass.volume.value = -8;

// Single-voice synths throw if restarted at the exact same time, which happens when two players land on the same 16th.
const lastStart = new Map();
function slot(synth, t, span = 0) {
  const safe = Math.max(t, (lastStart.get(synth) ?? -Infinity) + 0.001);
  lastStart.set(synth, safe + span);
  return safe;
}

// Round-robin Synths instead of Tone.PolySynth: with lookAhead 0, PolySynth plays future notes late and unevenly.
function voicePool(size, options, destination, volume) {
  const voices = Array.from({ length: size }, () => {
    const voice = new Tone.Synth(options).connect(destination);
    voice.volume.value = volume;
    return voice;
  });
  let next = 0;
  return (note, duration, t) => {
    const voice = voices[next];
    next = (next + 1) % size;
    voice.triggerAttackRelease(note, duration, slot(voice, t));
  };
}

const playChordNote = voicePool(9, {
  oscillator: { type: 'fatsawtooth', count: 3, spread: 30 },
  envelope: { attack: 0.005, decay: 0.3, sustain: 0.2, release: 0.3 },
}, reverb, -16);

const playLead = voicePool(6, {
  oscillator: { type: 'fatsawtooth', count: 3, spread: 40 },
  envelope: { attack: 0.005, decay: 0.2, sustain: 0.35, release: 0.3 },
}, leadDelay, -14);

const DRUMS = {
  kick: (t) => kick.triggerAttackRelease('A1', '8n', slot(kick, t)),
  hardKick: (t) => hardKick.triggerAttackRelease('A1', '8n', slot(hardKick, t)),
  snare: (t) => {
    snareNoise.triggerAttackRelease('16n', slot(snareNoise, t));
    snareBody.triggerAttackRelease('G3', '16n', slot(snareBody, t));
  },
  // Three bursts a few ms apart is what makes a clap sound like hands, not hiss.
  clap: (t) => {
    const start = slot(clap, t, 0.022);
    [0, 0.011, 0.022].forEach((offset) => clap.triggerAttackRelease('32n', start + offset));
  },
  closedHat: (t) => closedHat.triggerAttackRelease(250, '32n', slot(closedHat, t)),
  openHat: (t) => openHat.triggerAttackRelease(250, '8n', slot(openHat, t)),
  lowTom: (t) => tom.triggerAttackRelease('A2', '8n', slot(tom, t)),
  midTom: (t) => tom.triggerAttackRelease('C3', '8n', slot(tom, t)),
  highTom: (t) => tom.triggerAttackRelease('E3', '8n', slot(tom, t)),
  clave: (t) => clave.triggerAttackRelease('E7', '32n', slot(clave, t)),
};

function soundFor(zone, trig) {
  if (zone.id === 'drums') return DRUMS[trig.voice];
  if (zone.id === 'chords') {
    return (t) => {
      bass.triggerAttackRelease(trig.bass, '8n', slot(bass, t));
      trig.chord.forEach((note) => playChordNote(note, '8n', t));
    };
  }
  return (t) => playLead(trig.note, '8n', t);
}


// ----------------------------------------------------------------------------
// 2. TRIGGER MAP — built from WALL in wall.js; change the wall there.
// ----------------------------------------------------------------------------

// Where each zone's flashes burst on screen, mirroring the wall left to right.
const ZONE_X = { drums: 0.2, chords: 0.5, melody: 0.8 };
const ZONE_POWER = { drums: 0.7, chords: 0.85, melody: 0.55 };

const TRIGGER_MAP = {};
for (const zone of WALL.zones) {
  const last = zone.triggers.length - 1;
  zone.triggers.forEach((trig, i) => {
    TRIGGER_MAP[trig.code] = {
      label: `${trig.label} (${zone.name})`,
      color: trig.color ?? zone.color,
      power: trig.power ?? ZONE_POWER[zone.id],
      x: ZONE_X[zone.id],
      // Higher melody notes burst higher up the screen.
      y: zone.id === 'melody' ? 0.8 - 0.6 * (i / last) : 0.5,
      sound: soundFor(zone, trig),
    };
  });
}

// Fallback visual/behaviour for a scanned code with no mapping entry.
const UNMAPPED = {
  label: 'Unmapped scan',
  color: '#666666',
  power: 0.25,
};


// ----------------------------------------------------------------------------
// 3. AUDIO UNLOCK (browsers require a user gesture before Tone/WebAudio runs)
// ----------------------------------------------------------------------------

const audioGate = document.getElementById('audio-gate');
const audioGateBtn = document.getElementById('audio-gate-btn');

audioGateBtn.addEventListener('click', async () => {
  await Tone.start();
  Tone.Transport.start();
  audioGate.classList.add('hidden');
});


// ----------------------------------------------------------------------------
// 4. SCAN CAPTURE — global keydown buffering
// ----------------------------------------------------------------------------

let scanBuffer = '';
let scanStart = 0; // time the first character of the current scan arrived

const devToggle = document.getElementById('dev-toggle');
const devControls = document.getElementById('dev-controls');
const devInput = document.getElementById('dev-input');
const devSendBtn = document.getElementById('dev-send-btn');

devToggle.addEventListener('change', () => {
  devControls.hidden = !devToggle.checked;
  if (devToggle.checked) devInput.focus();
});

function isIgnorableTarget(target) {
  // Don't hijack clicks on buttons/checkboxes (e.g. spacebar toggling a checkbox).
  return target.tagName === 'BUTTON' || (target.tagName === 'INPUT' && target.type === 'checkbox');
}

function submitScan(raw) {
  const code = raw.trim();
  const typingMs = scanStart ? Math.round(performance.now() - scanStart) : 0;
  scanBuffer = '';
  scanStart = 0;
  devInput.value = '';
  if (!code) return;
  handleScan(code, typingMs);
}

// Global capture: this is what a real USB scanner drives. Also fires
// naturally when typing in the dev-mode text input, since keydown bubbles
// up to document — so dev mode and real hardware share the same code path.
document.addEventListener('keydown', (e) => {
  if (isIgnorableTarget(e.target)) return;
  if (e.ctrlKey || e.altKey || e.metaKey) return;

  if (e.key === 'Enter') {
    submitScan(scanBuffer);
  } else if (e.key === 'Backspace') {
    scanBuffer = scanBuffer.slice(0, -1);
    syncDevInput();
  } else if (e.key.length === 1) {
    // Any single printable character (letters, digits, symbols).
    if (!scanBuffer) scanStart = performance.now();
    scanBuffer += e.key;
    syncDevInput();
  }
});

// Keep the visible dev-mode input in sync with the buffer, so you can watch
// characters arrive in real time when testing with the actual scanner too.
function syncDevInput() {
  if (devToggle.checked) devInput.value = scanBuffer;
}

// "Send" button simulates pressing Enter using whatever is in the text box.
devSendBtn.addEventListener('click', () => submitScan(devInput.value));


// ----------------------------------------------------------------------------
// 5. SCAN HANDLING — look up each code, schedule sound + visual on the grid
// ----------------------------------------------------------------------------

function scanTime() {
  if (!QUANTIZE || Tone.Transport.state !== 'started') return Tone.now();
  return Tone.Transport.nextSubdivision(QUANTIZE);
}

function handleScan(text, typingMs) {
  // Caps Lock flips a scanner's letters, so match case-insensitively.
  const codes = [...text.toLowerCase()];
  const allMapped = codes.length <= MAX_SIMULTANEOUS && codes.every((c) => TRIGGER_MAP[c]);

  if (!allMapped) {
    flash(UNMAPPED.color, UNMAPPED.power);
    logScan(text, false, UNMAPPED.label, typingMs);
    return;
  }

  const time = scanTime();
  for (const code of codes) {
    const mapping = TRIGGER_MAP[code];
    try {
      mapping.sound(time);
    } catch (err) {
      console.error('Trigger sound failed for', code, err);
    }
    Tone.Draw.schedule(() => flash(mapping.color, mapping.power, mapping.x, mapping.y), time);
    logScan(code, true, mapping.label, typingMs);
  }
}


// ----------------------------------------------------------------------------
// 6. DEBUG LOG — last few raw scans, newest first
// ----------------------------------------------------------------------------

const debugLog = document.getElementById('debug-log');
const MAX_LOG_ENTRIES = 8;

// typingMs = how long the scanner took to "type" the code (first char to
// Enter). If this is large, the delay is in the scanner, not the page.
function logScan(code, matched, label, typingMs) {
  const li = document.createElement('li');
  li.className = matched ? 'matched' : 'unmapped';

  const time = document.createElement('span');
  time.className = 'scan-time';
  time.textContent = new Date().toLocaleTimeString([], { hour12: false });

  const text = document.createElement('span');
  text.className = 'scan-code';
  text.textContent = `${code}  →  ${label}  (${typingMs}ms)`;

  li.appendChild(time);
  li.appendChild(text);
  debugLog.prepend(li);

  while (debugLog.children.length > MAX_LOG_ENTRIES) {
    debugLog.removeChild(debugLog.lastChild);
  }
}


// ----------------------------------------------------------------------------
// 7. VISUAL FEEDBACK — flashes per trigger, plus a beat pulse to play along to
// ----------------------------------------------------------------------------

const canvas = document.getElementById('visual-canvas');
const ctx = canvas.getContext('2d');

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Active flashes: each is a burst that grows and fades over its lifetime.
let flashes = [];

// x, y = burst centre as a fraction of the screen.
function flash(color, power = 0.6, x = 0.5, y = 0.5) {
  flashes.push({
    color,
    power,
    x,
    y,
    start: performance.now(),
    duration: 220 + power * 380, // stronger hits linger a bit longer
  });
}

// Read straight off the clock each frame, so the pulse can't drift from the grid scans snap to.
function drawBeat() {
  const running = Tone.Transport.state === 'started';
  const beats = Tone.Transport.ticks / Tone.Transport.PPQ;
  const beat = running ? Math.floor(beats) % 4 : -1;
  const fade = running ? Math.max(0, 1 - (beats % 1) * 2.5) : 0;

  ctx.strokeStyle = `rgba(255, 255, 255, ${0.12 * fade * (beat === 0 ? 1.6 : 1)})`;
  ctx.lineWidth = 12;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);

  const spacing = 28;
  const x0 = canvas.width / 2 - spacing * 1.5;
  const y = canvas.height - 40;
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i === beat ? `rgba(255, 255, 255, ${0.35 + 0.65 * fade})` : 'rgba(255, 255, 255, 0.15)';
    ctx.beginPath();
    ctx.arc(x0 + i * spacing, y, i === 0 ? 8 : 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFrame() {
  // Re-arm first: an exception mid-draw must not freeze the visuals for the rest of the night.
  requestAnimationFrame(drawFrame);
  // Same clock as flash(): rAF's frame timestamp can predate a flash added this frame.
  const now = performance.now();

  ctx.fillStyle = 'rgba(0, 0, 0, 1)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const maxRadius = Math.hypot(canvas.width, canvas.height) / 2;

  flashes = flashes.filter((f) => now - f.start < f.duration);

  for (const f of flashes) {
    const t = (now - f.start) / f.duration; // 0 -> 1 over lifetime
    const alpha = (1 - t) * (0.35 + f.power * 0.65);
    const radius = maxRadius * (0.15 + t * (0.5 + f.power * 0.6));
    const cx = f.x * canvas.width;
    const cy = f.y * canvas.height;

    const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    gradient.addColorStop(0, withAlpha(f.color, alpha));
    gradient.addColorStop(1, withAlpha(f.color, 0));

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Full-screen tint on the initial hit, for a stronger "impact" feel.
    if (t < 0.15) {
      ctx.fillStyle = withAlpha(f.color, alpha * 0.25 * (1 - t / 0.15));
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }

  drawBeat();
}
requestAnimationFrame(drawFrame);

function withAlpha(hexColor, alpha) {
  const clamped = Math.max(0, Math.min(1, alpha));
  const r = parseInt(hexColor.slice(1, 3), 16);
  const g = parseInt(hexColor.slice(3, 5), 16);
  const b = parseInt(hexColor.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}
