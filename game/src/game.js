// Granite & Ice — a complete top-down curling game: aim, weight, curl, sweeping,
// take-outs and draws, ends, hammer and scoring against a computer skip.
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const hud = document.getElementById('hud'), msg = document.getElementById('msg');
const powerEl = document.getElementById('power');
const W = 1120, H = 600, SHEET = { x: 40, y: 70, w: 1040, h: 460 };
const HOUSE = { x: 920, y: 300, r: 118 };          // the house (target rings)
const HACK = { x: 130, y: 300 };                    // delivery point
const STONE_R = 17, PER_END = 4, ENDS = 4;          // 4 stones a side, 4 ends
const TEAMS = [
  { name: 'You', color: '#d93a2b', dark: '#8f1f14', cls: 'red' },
  { name: 'Rival', color: '#f2b705', dark: '#9a7300', cls: 'yel' },
];
let stones = [], trail = [], sparks = [];
let end = 1, hammer = 0, score = [0, 0], thrown = [0, 0], turn = 0;
let phase = 'aim';            // aim | charge | slide | aiWait | endDone | matchDone
let aim = 0, curl = 1, charge = 0, chargeDir = 1, sweeping = false, sound = true;
let mouse = { x: HOUSE.x, y: HOUSE.y }, lastT = performance.now(), aiTimer = 0, banner = '';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function beep(f, d = 0.08, g = 0.05) {
  if (!sound) return;
  try {
    const AC = beep.ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), gn = AC.createGain();
    o.frequency.value = f; gn.gain.setValueAtTime(g, AC.currentTime);
    gn.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + d);
    o.connect(gn).connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
  } catch (e) { /* no audio */ }
}
function newMatch() {
  end = 1; hammer = 0; score = [0, 0]; startEnd();
  banner = 'End 1 — you have the hammer';
}
function startEnd() {
  stones = []; trail = []; thrown = [0, 0];
  turn = 1 - hammer;                       // hammer team throws last
  phase = turn === 0 ? 'aim' : 'aiWait'; aiTimer = 0.9;
  updateHud();
}
function updateHud() {
  const left = t => '●'.repeat(PER_END - thrown[t]) + '○'.repeat(thrown[t]);
  hud.innerHTML = `End <b>${end}/${ENDS}</b> · Hammer: <b class="${TEAMS[hammer].cls}">${TEAMS[hammer].name}</b>` +
    ` · <b class="red">You ${score[0]}</b> ${left(0)} — ${left(1)} <b class="yel">${score[1]} Rival</b>`;
}
function say(t) { msg.textContent = t; }

function throwStone(team, angle, power, curlDir) {
  const speed = 150 + power * 430;                       // px/s
  stones.push({
    x: HACK.x, y: HACK.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
    team, curl: curlDir, moving: true, spin: 0,
  });
  thrown[team]++; phase = 'slide'; updateHud(); beep(180, 0.12, 0.04);
}
function aiThrow() {
  // Rival skip: draw to the button, or take out your shot stone if you hold it.
  const mine = stones.filter(s => s.team === 0 && dist(s, HOUSE) < HOUSE.r + STONE_R)
                     .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE))[0];
  const theirs = stones.filter(s => s.team === 1 && dist(s, HOUSE) < HOUSE.r + STONE_R)
                       .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE))[0];
  let tx = HOUSE.x + (Math.random() - 0.5) * 40, ty = HOUSE.y + (Math.random() - 0.5) * 70;
  let power = 0.62 + Math.random() * 0.08;
  if (mine && (!theirs || dist(mine, HOUSE) < dist(theirs, HOUSE)) && Math.random() < 0.75) {
    tx = mine.x; ty = mine.y; power = 0.86 + Math.random() * 0.1;   // take-out weight
    say('Rival calls the take-out…');
  } else say('Rival draws toward the house…');
  const angle = Math.atan2(ty - HACK.y, tx - HACK.x) + (Math.random() - 0.5) * 0.012;
  throwStone(1, angle, power, Math.random() < 0.5 ? -1 : 1);
}
function physics(dt) {
  let anyMoving = false;
  for (const s of stones) {
    if (!s.moving) continue;
    anyMoving = true;
    const sp = Math.hypot(s.vx, s.vy);
    if (sp < 4) { s.vx = s.vy = 0; s.moving = false; continue; }
    const sweepHelp = (sweeping && s.team === 0) ? 0.45 : 1;      // sweeping: less friction
    const fric = 62 * sweepHelp * dt;
    const ns = Math.max(0, sp - fric);
    s.vx *= ns / sp; s.vy *= ns / sp;
    // curl: slow stones bend more; sweeping straightens the line
    const bend = s.curl * 26 * (1 - clamp(ns / 420, 0, 1)) * (sweeping && s.team === 0 ? 0.35 : 1);
    const px = -s.vy / (ns || 1), py = s.vx / (ns || 1);
    s.vx += px * bend * dt; s.vy += py * bend * dt;
    s.x += s.vx * dt; s.y += s.vy * dt; s.spin += dt * s.curl * 2;
    if (sweeping && s.team === 0 && sp > 30)
      trail.push({ x: s.x + s.vx * 0.05, y: s.y + s.vy * 0.05, life: 1 });
    if (s.x > SHEET.x + SHEET.w + 30 || s.y < SHEET.y - 10 || s.y > SHEET.y + SHEET.h + 10) {
      s.moving = false; s.out = true;
    }
  }
  // stone-on-stone collisions (elastic, equal mass)
  for (let i = 0; i < stones.length; i++) for (let j = i + 1; j < stones.length; j++) {
    const a = stones[i], b = stones[j];
    if (a.out || b.out) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < STONE_R * 2) {
      const nx = dx / d, ny = dy / d, overlap = (STONE_R * 2 - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap; b.x += nx * overlap; b.y += ny * overlap;
      const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (p > 0) {
        a.vx -= p * nx * 0.96; a.vy -= p * ny * 0.96;
        b.vx += p * nx * 0.96; b.vy += p * ny * 0.96;
        a.moving = b.moving = true; beep(90 + p, 0.07, 0.06);
        for (let k = 0; k < 8; k++) sparks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, vx: (Math.random() - .5) * 160, vy: (Math.random() - .5) * 160, life: 0.5 });
      }
    }
  }
  stones = stones.filter(s => !s.out);
  if (phase === 'slide' && !anyMoving) settle();
}
function settle() {
  if (thrown[0] >= PER_END && thrown[1] >= PER_END) return scoreEnd();
  turn = thrown[0] <= thrown[1] ? (hammer === 0 ? 1 : 0) : hammer;
  // alternate strictly: whoever has thrown fewer goes next (hammer last)
  turn = thrown[1 - hammer] <= thrown[hammer] ? 1 - hammer : hammer;
  if (turn === 0) { phase = 'aim'; say('Your stone — aim with the mouse (↑/↓ to fine-tune), hold Space or mouse to set the weight.'); }
  else { phase = 'aiWait'; aiTimer = 0.9; }
}
function scoreEnd() {
  const inHouse = stones.filter(s => dist(s, HOUSE) <= HOUSE.r + STONE_R)
                        .sort((a, b) => dist(a, HOUSE) - dist(b, HOUSE));
  let pts = 0, winner = -1;
  if (inHouse.length) {
    winner = inHouse[0].team;
    for (const s of inHouse) { if (s.team === winner) pts++; else break; }
    score[winner] += pts;
  }
  banner = winner < 0 ? `End ${end}: blank end` :
    `End ${end}: ${TEAMS[winner].name} score${winner === 0 ? '' : 's'} ${pts}`;
  if (winner >= 0) hammer = 1 - winner;
  updateHud();
  if (end >= ENDS) {
    phase = 'matchDone';
    banner += score[0] === score[1] ? ' — match tied!' :
      ` — ${score[0] > score[1] ? 'YOU WIN THE MATCH!' : 'Rival takes the match.'}`;
    say('Press New match to play again.');
  } else { phase = 'endDone'; say('Click the sheet for the next end.'); }
  beep(winner === 0 ? 660 : 330, 0.25, 0.06);
}

// ---------- drawing ----------
function drawSheet() {
  const g = ctx.createLinearGradient(0, SHEET.y, 0, SHEET.y + SHEET.h);
  g.addColorStop(0, '#eef7fc'); g.addColorStop(0.5, '#d7ecf7'); g.addColorStop(1, '#c4e2f2');
  ctx.fillStyle = '#0b1d2a'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = g; ctx.fillRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  // pebble speckle (deterministic)
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  for (let i = 0; i < 700; i++) {
    const x = SHEET.x + ((i * 137.5) % SHEET.w), y = SHEET.y + ((i * 89.3) % SHEET.h);
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = '#7fb3cc'; ctx.lineWidth = 3; ctx.strokeRect(SHEET.x, SHEET.y, SHEET.w, SHEET.h);
  // centre line, hog lines, tee line
  ctx.strokeStyle = 'rgba(40,90,130,.5)'; ctx.lineWidth = 2;
  line(SHEET.x, HOUSE.y, SHEET.x + SHEET.w, HOUSE.y);
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 5;
  line(430, SHEET.y, 430, SHEET.y + SHEET.h);                    // hog line
  ctx.strokeStyle = 'rgba(40,90,130,.7)'; ctx.lineWidth = 2;
  line(HOUSE.x, SHEET.y, HOUSE.x, SHEET.y + SHEET.h);            // tee line
  line(HACK.x, SHEET.y + 190, HACK.x, SHEET.y + 270);            // hack
  // house rings: blue, white, red, button
  ring(HOUSE.r, '#2e6fb7'); ring(HOUSE.r * 0.66, '#ffffff');
  ring(HOUSE.r * 0.36, '#d93a2b'); ring(13, '#ffffff');
  ctx.fillStyle = '#33566e'; ctx.font = 'bold 15px Georgia';
  ctx.fillText('HOG LINE', 438, SHEET.y + 22);
  ctx.fillText('THE HOUSE', HOUSE.x - 42, SHEET.y + 22);
  ctx.fillText('HACK', HACK.x - 20, SHEET.y + SHEET.h - 12);
}
function line(x1, y1, x2, y2) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
function ring(r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(HOUSE.x, HOUSE.y, r, 0, 7); ctx.fill(); }
function drawStone(s) {
  ctx.save(); ctx.translate(s.x, s.y);
  ctx.fillStyle = 'rgba(20,50,80,.28)'; ctx.beginPath(); ctx.ellipse(3, 5, STONE_R, STONE_R * 0.82, 0, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(-6, -7, 3, 0, 0, STONE_R);
  g.addColorStop(0, '#f4f6f8'); g.addColorStop(0.65, '#b9c4cc'); g.addColorStop(1, '#7d8b94');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, STONE_R, 0, 7); ctx.fill();
  ctx.strokeStyle = '#5d6b73'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = TEAMS[s.team].color; ctx.beginPath(); ctx.arc(0, 0, 10.5, 0, 7); ctx.fill();
  ctx.rotate(s.spin || 0);
  ctx.strokeStyle = TEAMS[s.team].dark; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke();   // handle
  ctx.restore();
}
function draw() {
  drawSheet();
  // brush trail
  for (const t of trail) {
    ctx.fillStyle = `rgba(255,255,255,${0.75 * t.life})`;
    ctx.beginPath(); ctx.ellipse(t.x, t.y, 26, 10, 0.4, 0, 7); ctx.fill();
  }
  if (phase === 'aim' || phase === 'charge') {
    // aim guide with predicted curl bend
    ctx.strokeStyle = 'rgba(217,58,43,.75)'; ctx.lineWidth = 3; ctx.setLineDash([9, 8]);
    ctx.beginPath(); ctx.moveTo(HACK.x, HACK.y);
    const bend = curl * 46;
    ctx.quadraticCurveTo(HACK.x + Math.cos(aim) * 380, HACK.y + Math.sin(aim) * 380 + bend * 0.3,
                         HACK.x + Math.cos(aim) * 760, HACK.y + Math.sin(aim) * 760 + bend);
    ctx.stroke(); ctx.setLineDash([]);
    drawStone({ x: HACK.x, y: HACK.y, team: 0, spin: curl * 0.5 });
    ctx.fillStyle = '#8f1f14'; ctx.font = 'bold 17px Georgia';
    ctx.fillText(curl > 0 ? 'curl ↷ (→)' : 'curl ↶ (←)', HACK.x - 38, HACK.y - 34);
  }
  for (const s of stones) drawStone(s);
  for (const p of sparks) { ctx.fillStyle = `rgba(255,240,190,${p.life * 2})`; ctx.fillRect(p.x, p.y, 3, 3); }
  if (sweeping && phase === 'slide') {
    const s = stones[stones.length - 1];
    if (s && s.moving) {
      ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      line(s.x + 24, s.y - 26, s.x + 58, s.y - 62);               // brush handle
      ctx.fillStyle = '#ffd34d'; ctx.fillRect(s.x + 6, s.y - 32, 40, 13); // brush head
      ctx.fillStyle = '#8f1f14'; ctx.font = 'bold 20px Georgia';
      ctx.fillText('SWEEP! HARD!', s.x - 30, s.y - 76);
    }
  }
  if (banner && phase !== 'slide') {
    ctx.fillStyle = 'rgba(11,29,42,.82)'; ctx.fillRect(240, 16, 640, 44);
    ctx.fillStyle = '#ffd34d'; ctx.font = 'bold 24px Georgia'; ctx.textAlign = 'center';
    ctx.fillText(banner, 560, 46); ctx.textAlign = 'left';
  }
  powerEl.style.width = (phase === 'charge' ? charge * 100 : 0) + '%';
}

// ---------- input & loop ----------
cv.addEventListener('mousemove', e => {
  const r = cv.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) * W / r.width; mouse.y = (e.clientY - r.top) * H / r.height;
  if (phase === 'aim' || phase === 'charge')
    aim = clamp(Math.atan2(mouse.y - HACK.y, mouse.x - HACK.x), -0.32, 0.32);
});
function press() {
  if (phase === 'aim') { phase = 'charge'; charge = 0; chargeDir = 1; }
  else if (phase === 'slide') sweeping = true;
  else if (phase === 'endDone') { end++; banner = ''; startEnd(); say(`End ${end} — ${TEAMS[hammer].name} hold${hammer === 0 ? '' : 's'} the hammer.`); }
}
function release() {
  if (phase === 'charge') { banner = ''; throwStone(0, aim, 0.25 + charge * 0.75, curl); }
  sweeping = false;
}
cv.addEventListener('mousedown', press);
window.addEventListener('mouseup', release);
window.addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) press(); }
  if (e.key === 'ArrowLeft') curl = -1;
  if (e.key === 'ArrowRight') curl = 1;
  // Fine aim without the mouse: ↑/↓ nudge the delivery line (Shift for a bigger step).
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && (phase === 'aim' || phase === 'charge')) {
    e.preventDefault();
    const step = (e.shiftKey ? 0.012 : 0.004) * (e.key === 'ArrowUp' ? -1 : 1);
    aim = clamp(aim + step, -0.32, 0.32);
  }
  if (e.key === 's' || e.key === 'S') sweeping = true;
  if (e.key === 'm' || e.key === 'M') { sound = !sound; say(sound ? 'Sound on' : 'Sound off'); }
});
window.addEventListener('keyup', e => {
  if (e.code === 'Space') release();
  if (e.key === 's' || e.key === 'S') sweeping = false;
});
document.getElementById('newBtn').onclick = () => { newMatch(); say('New match — your stone first with the hammer in hand.'); };

function frame(now) {
  const dt = clamp((now - lastT) / 1000, 0, 0.033); lastT = now;
  if (phase === 'charge') {
    charge += chargeDir * dt * 0.85;
    if (charge > 1) { charge = 1; chargeDir = -1; }
    if (charge < 0) { charge = 0; chargeDir = 1; }
  }
  if (phase === 'aiWait') { aiTimer -= dt; if (aiTimer <= 0) aiThrow(); }
  if (phase === 'slide') physics(dt);
  trail = trail.filter(t => (t.life -= dt * 0.55) > 0);
  sparks = sparks.filter(p => { p.x += p.vx * dt; p.y += p.vy * dt; return (p.life -= dt) > 0; });
  draw();
  requestAnimationFrame(frame);
}

// screenshot scenes (?shot=aim|play|score) — real game states for the dossier
const shot = new URLSearchParams(location.search).get('shot');
newMatch();
if (shot === 'play' || shot === 'score') {
  score = [3, 2]; end = 3; hammer = 0; thrown = [3, 3]; updateHud();
  stones = [
    { x: 905, y: 282, vx: 0, vy: 0, team: 0, curl: 1, moving: false, spin: 0.6 },
    { x: 952, y: 330, vx: 0, vy: 0, team: 1, curl: -1, moving: false, spin: 2.1 },
    { x: 858, y: 352, vx: 0, vy: 0, team: 1, curl: 1, moving: false, spin: 1.2 },
    { x: 986, y: 258, vx: 0, vy: 0, team: 0, curl: -1, moving: false, spin: 2.8 },
    { x: 640, y: 268, vx: 260, vy: -14, team: 0, curl: 1, moving: true, spin: 0.4 },
  ];
  for (let i = 0; i < 26; i++) trail.push({ x: 430 + i * 8, y: 292 - i * 1.1, life: 0.35 + i / 40 });
  phase = 'slide'; sweeping = true; banner = 'End 3 — you hold the hammer';
  say('Sweeping hard — the stone is curling toward the button…');
} else if (shot === 'aim') {
  score = [2, 2]; end = 2; hammer = 1; thrown = [2, 2]; updateHud();
  stones = [
    { x: 930, y: 318, vx: 0, vy: 0, team: 1, curl: 1, moving: false, spin: 1.4 },
    { x: 878, y: 262, vx: 0, vy: 0, team: 0, curl: -1, moving: false, spin: 0.2 },
    { x: 820, y: 300, vx: 0, vy: 0, team: 1, curl: 1, moving: false, spin: 2.6 },
  ];
  phase = 'aim'; aim = -0.03; curl = 1; banner = 'End 2 — draw to the button';
  say('Your stone — aim with the mouse, hold to set the weight.');
} else {
  say('Your stone — aim with the mouse, hold to set the weight.');
}
requestAnimationFrame(frame);
