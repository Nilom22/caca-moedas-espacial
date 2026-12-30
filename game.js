"use strict";

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreElement = document.getElementById("score");
const livesElement = document.getElementById("lives");
const levelElement = document.getElementById("level");
const recordElement = document.getElementById("record");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startButton = document.getElementById("startButton");
const pauseButton = document.getElementById("pauseButton");
const restartButton = document.getElementById("restartButton");
const soundButton = document.getElementById("soundButton");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const RECORD_KEY = "caca-moedas-espacial-recorde";
const SOUND_KEY = "caca-moedas-espacial-som";

const player = {
  x: WIDTH / 2,
  y: HEIGHT - 82,
  width: 58,
  height: 76,
  radius: 27,
  speed: 560,
  targetX: null,
  invulnerableUntil: 0
};

let state = "menu"; // menu, playing, paused, gameover
let score = 0;
let lives = 3;
let level = 1;
let record = Number(localStorage.getItem(RECORD_KEY) || 0);
let coins = [];
let asteroids = [];
let particles = [];
let stars = [];
let keys = new Set();
let lastTime = performance.now();
let coinTimer = 0;
let asteroidTimer = 0;
let elapsedPlaying = 0;
let soundOn = localStorage.getItem(SOUND_KEY) !== "off";
let audioContext = null;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function random(min, max) {
  return min + Math.random() * (max - min);
}

function createStars() {
  stars = Array.from({ length: 110 }, () => ({
    x: Math.random() * WIDTH,
    y: Math.random() * HEIGHT,
    radius: random(0.7, 2.4),
    speed: random(18, 85),
    alpha: random(0.35, 1)
  }));
}

function updateHud() {
  scoreElement.textContent = String(score);
  livesElement.textContent = lives > 0 ? "❤️".repeat(lives) : "💔";
  livesElement.setAttribute("aria-label", `${lives} ${lives === 1 ? "vida" : "vidas"}`);
  levelElement.textContent = String(level);
  recordElement.textContent = String(record);
}

function updateSoundButton() {
  soundButton.textContent = soundOn ? "🔊 Som ligado" : "🔇 Som desligado";
  soundButton.setAttribute("aria-pressed", String(soundOn));
}

function showOverlay(title, text, buttonText) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startButton.textContent = buttonText;
  overlay.classList.remove("hidden");
}

function hideOverlay() {
  overlay.classList.add("hidden");
}

function ensureAudio() {
  if (!soundOn) return null;
  if (!audioContext) {
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    audioContext = new AudioCtor();
  }
  if (audioContext.state === "suspended") {
    audioContext.resume();
  }
  return audioContext;
}

function playTone(frequency, duration, type = "sine", volume = 0.12, delay = 0, slideTo = null) {
  const audio = ensureAudio();
  if (!audio) return;

  const start = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();

  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  if (slideTo) {
    oscillator.frequency.exponentialRampToValueAtTime(slideTo, start + duration);
  }

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  oscillator.connect(gain);
  gain.connect(audio.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.03);
}

function playCoinSound() {
  playTone(880, 0.11, "sine", 0.13);
  playTone(1320, 0.16, "sine", 0.11, 0.07);
}

function playHitSound() {
  playTone(180, 0.28, "sawtooth", 0.14, 0, 65);
  playTone(90, 0.34, "triangle", 0.16, 0.02, 45);
}

function playGameOverSound() {
  playTone(523, 0.18, "triangle", 0.13);
  playTone(392, 0.2, "triangle", 0.13, 0.18);
  playTone(262, 0.42, "triangle", 0.14, 0.38);
}

function playStartSound() {
  playTone(392, 0.12, "triangle", 0.11);
  playTone(523, 0.12, "triangle", 0.11, 0.1);
  playTone(784, 0.2, "triangle", 0.12, 0.2);
}

function resetGame() {
  score = 0;
  lives = 3;
  level = 1;
  coins = [];
  asteroids = [];
  particles = [];
  coinTimer = 0.25;
  asteroidTimer = 1.15;
  elapsedPlaying = 0;
  player.x = WIDTH / 2;
  player.targetX = null;
  player.invulnerableUntil = 0;
  updateHud();
}

function startGame() {
  ensureAudio();
  resetGame();
  state = "playing";
  hideOverlay();
  pauseButton.disabled = false;
  pauseButton.textContent = "⏸ Pausar";
  playStartSound();
  canvas.focus({ preventScroll: true });
}

function pauseGame() {
  if (state !== "playing") return;
  state = "paused";
  pauseButton.textContent = "▶ Continuar";
  showOverlay("Jogo pausado", "Respire um pouco. Quando estiver pronto, continue a caçada.", "▶ Continuar");
}

function resumeGame() {
  if (state !== "paused") return;
  ensureAudio();
  state = "playing";
  hideOverlay();
  pauseButton.textContent = "⏸ Pausar";
  canvas.focus({ preventScroll: true });
}

function endGame() {
  state = "gameover";
  pauseButton.disabled = true;
  pauseButton.textContent = "⏸ Pausar";

  const isRecord = score > record;
  if (isRecord) {
    record = score;
    localStorage.setItem(RECORD_KEY, String(record));
  }
  updateHud();
  playGameOverSound();

  showOverlay(
    isRecord ? "Novo recorde! 🏆" : "Fim de jogo",
    isRecord
      ? `Você fez ${score} pontos e bateu seu recorde. Mandou bem, piloto!`
      : `Você fez ${score} pontos. Seu recorde é ${record}. Tente de novo!`,
    "↻ Jogar de novo"
  );
}

function spawnCoin() {
  coins.push({
    x: random(34, WIDTH - 34),
    y: -34,
    radius: 19,
    speed: random(175, 245) + level * 13,
    spin: random(0, Math.PI * 2),
    spinSpeed: random(4, 7)
  });
}

function spawnAsteroid() {
  const radius = random(24, 43);
  const points = [];
  const sides = 9;
  for (let i = 0; i < sides; i += 1) {
    points.push(random(0.72, 1.08));
  }

  asteroids.push({
    x: random(radius + 8, WIDTH - radius - 8),
    y: -radius - 12,
    radius,
    speed: random(165, 245) + level * 22,
    drift: random(-42, 42),
    rotation: random(0, Math.PI * 2),
    rotationSpeed: random(-1.5, 1.5),
    points
  });
}

function burst(x, y, color, amount = 16) {
  for (let i = 0; i < amount; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = random(55, 230);
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: random(2, 5),
      life: random(0.35, 0.75),
      maxLife: 0.75,
      color
    });
  }
}

function circlesCollide(a, b, shrink = 0) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const distance = Math.hypot(dx, dy);
  return distance < a.radius + b.radius - shrink;
}

function updatePlayer(dt) {
  let direction = 0;
  if (keys.has("arrowleft") || keys.has("a")) direction -= 1;
  if (keys.has("arrowright") || keys.has("d")) direction += 1;

  if (direction !== 0) {
    player.x += direction * player.speed * dt;
    player.targetX = null;
  } else if (player.targetX !== null) {
    const difference = player.targetX - player.x;
    const maxStep = player.speed * 1.55 * dt;
    player.x += clamp(difference, -maxStep, maxStep);
  }

  player.x = clamp(player.x, player.width / 2 + 4, WIDTH - player.width / 2 - 4);
}

function updateGame(dt, now) {
  elapsedPlaying += dt;
  const newLevel = Math.min(12, 1 + Math.floor(score / 120) + Math.floor(elapsedPlaying / 35));
  if (newLevel !== level) {
    level = newLevel;
    updateHud();
  }

  updatePlayer(dt);

  coinTimer -= dt;
  if (coinTimer <= 0) {
    spawnCoin();
    coinTimer = Math.max(0.42, random(0.72, 1.12) - level * 0.035);
  }

  asteroidTimer -= dt;
  if (asteroidTimer <= 0) {
    spawnAsteroid();
    asteroidTimer = Math.max(0.48, random(0.95, 1.45) - level * 0.065);
  }

  for (const coin of coins) {
    coin.y += coin.speed * dt;
    coin.spin += coin.spinSpeed * dt;
  }

  for (const asteroid of asteroids) {
    asteroid.y += asteroid.speed * dt;
    asteroid.x += asteroid.drift * dt;
    asteroid.rotation += asteroid.rotationSpeed * dt;
    if (asteroid.x < asteroid.radius || asteroid.x > WIDTH - asteroid.radius) {
      asteroid.drift *= -1;
      asteroid.x = clamp(asteroid.x, asteroid.radius, WIDTH - asteroid.radius);
    }
  }

  coins = coins.filter((coin) => {
    if (circlesCollide(player, coin, 4)) {
      score += 10;
      burst(coin.x, coin.y, "#ffd93d", 14);
      playCoinSound();
      updateHud();
      return false;
    }
    return coin.y < HEIGHT + 45;
  });

  asteroids = asteroids.filter((asteroid) => {
    const canHit = now >= player.invulnerableUntil;
    if (canHit && circlesCollide(player, asteroid, 9)) {
      lives -= 1;
      player.invulnerableUntil = now + 1400;
      burst(player.x, player.y, "#ff5964", 24);
      playHitSound();
      updateHud();
      if (lives <= 0) {
        endGame();
      }
      return false;
    }
    return asteroid.y < HEIGHT + asteroid.radius + 20;
  });
}

function updateBackground(dt) {
  const speedBoost = state === "playing" ? level * 7 : 0;
  for (const star of stars) {
    star.y += (star.speed + speedBoost) * dt;
    if (star.y > HEIGHT + 4) {
      star.y = -4;
      star.x = Math.random() * WIDTH;
    }
  }

  for (const particle of particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 190 * dt;
    particle.life -= dt;
  }
  particles = particles.filter((particle) => particle.life > 0);
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  gradient.addColorStop(0, "#080d31");
  gradient.addColorStop(0.55, "#101955");
  gradient.addColorStop(1, "#1b0f3d");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = "#6c4cff";
  ctx.beginPath();
  ctx.ellipse(130, 115, 150, 58, -0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#00a8ff";
  ctx.beginPath();
  ctx.ellipse(690, 470, 170, 66, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  for (const star of stars) {
    ctx.save();
    ctx.globalAlpha = star.alpha;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawCoin(coin) {
  const squash = Math.max(0.22, Math.abs(Math.cos(coin.spin)));
  ctx.save();
  ctx.translate(coin.x, coin.y);
  ctx.scale(squash, 1);

  ctx.shadowColor = "rgba(255, 217, 61, 0.85)";
  ctx.shadowBlur = 16;
  ctx.fillStyle = "#ffd93d";
  ctx.strokeStyle = "#d99a00";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, coin.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(138, 98, 0, 0.65)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, coin.radius - 6, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#8a6200";
  ctx.font = "bold 20px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("$", 0, 1);
  ctx.restore();
}

function drawAsteroid(asteroid) {
  ctx.save();
  ctx.translate(asteroid.x, asteroid.y);
  ctx.rotate(asteroid.rotation);

  ctx.fillStyle = "#7d746d";
  ctx.strokeStyle = "#4d4540";
  ctx.lineWidth = 4;
  ctx.beginPath();
  asteroid.points.forEach((multiplier, index) => {
    const angle = (index / asteroid.points.length) * Math.PI * 2;
    const radius = asteroid.radius * multiplier;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(65, 56, 51, 0.55)";
  const craters = [
    [-0.32, -0.18, 0.2],
    [0.28, 0.05, 0.26],
    [-0.05, 0.38, 0.16]
  ];
  for (const [x, y, r] of craters) {
    ctx.beginPath();
    ctx.arc(x * asteroid.radius, y * asteroid.radius, r * asteroid.radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer(now) {
  const blinking = now < player.invulnerableUntil && Math.floor(now / 110) % 2 === 0;
  if (blinking) return;

  ctx.save();
  ctx.translate(player.x, player.y);

  // Fogo do foguete
  const flame = 22 + Math.sin(now / 55) * 7;
  ctx.fillStyle = "#ff9f1c";
  ctx.beginPath();
  ctx.moveTo(-13, 34);
  ctx.lineTo(0, 34 + flame);
  ctx.lineTo(13, 34);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffd93d";
  ctx.beginPath();
  ctx.moveTo(-7, 34);
  ctx.lineTo(0, 34 + flame * 0.62);
  ctx.lineTo(7, 34);
  ctx.closePath();
  ctx.fill();

  // Asas
  ctx.fillStyle = "#ff5964";
  ctx.beginPath();
  ctx.moveTo(-18, 8);
  ctx.lineTo(-38, 38);
  ctx.lineTo(-16, 34);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(18, 8);
  ctx.lineTo(38, 38);
  ctx.lineTo(16, 34);
  ctx.closePath();
  ctx.fill();

  // Corpo
  ctx.fillStyle = "#f4f6ff";
  ctx.strokeStyle = "#b9c2ff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.bezierCurveTo(22, -18, 27, 8, 22, 36);
  ctx.lineTo(-22, 36);
  ctx.bezierCurveTo(-27, 8, -22, -18, 0, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Ponta
  ctx.fillStyle = "#ff5964";
  ctx.beginPath();
  ctx.moveTo(0, -42);
  ctx.bezierCurveTo(11, -30, 17, -18, 20, -5);
  ctx.lineTo(-20, -5);
  ctx.bezierCurveTo(-17, -18, -11, -30, 0, -42);
  ctx.closePath();
  ctx.fill();

  // Janela
  ctx.fillStyle = "#35c4ff";
  ctx.strokeStyle = "#26338f";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 10, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.arc(-4, 6, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawParticles() {
  for (const particle of particles) {
    ctx.save();
    ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function draw(now) {
  drawBackground();
  for (const coin of coins) drawCoin(coin);
  for (const asteroid of asteroids) drawAsteroid(asteroid);
  drawPlayer(now);
  drawParticles();
}

function frame(now) {
  const dt = Math.min(0.033, (now - lastTime) / 1000);
  lastTime = now;

  updateBackground(dt);
  if (state === "playing") {
    updateGame(dt, now);
  }
  draw(now);
  requestAnimationFrame(frame);
}

function pointerToGameX(event) {
  const rect = canvas.getBoundingClientRect();
  return ((event.clientX - rect.left) / rect.width) * WIDTH;
}

canvas.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  canvas.setPointerCapture(event.pointerId);
  player.targetX = pointerToGameX(event);
});

canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType === "mouse" || event.buttons > 0) {
    event.preventDefault();
    player.targetX = pointerToGameX(event);
  }
});

canvas.addEventListener("touchmove", (event) => {
  event.preventDefault();
}, { passive: false });

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  const gameKeys = ["arrowleft", "arrowright", "arrowup", "arrowdown", " ", "a", "d", "p"];

  if (gameKeys.includes(key)) {
    event.preventDefault();
  }

  if (key === " " || key === "p") {
    if (event.repeat) return;
    if (state === "playing") pauseGame();
    else if (state === "paused") resumeGame();
    else startGame();
    return;
  }

  keys.add(key);
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.key.toLowerCase());
});

window.addEventListener("blur", () => {
  keys.clear();
  if (state === "playing") pauseGame();
});

startButton.addEventListener("click", () => {
  if (state === "paused") resumeGame();
  else startGame();
});

pauseButton.addEventListener("click", () => {
  if (state === "playing") pauseGame();
  else if (state === "paused") resumeGame();
});

restartButton.addEventListener("click", startGame);

soundButton.addEventListener("click", () => {
  soundOn = !soundOn;
  localStorage.setItem(SOUND_KEY, soundOn ? "on" : "off");
  updateSoundButton();
  if (soundOn) playCoinSound();
});

createStars();
updateHud();
updateSoundButton();
requestAnimationFrame(frame);
