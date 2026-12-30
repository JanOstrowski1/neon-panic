
(() => {
  "use strict";

  // ==========================================
  // NEON PANIC — Arcade Engine
  // Vanilla JavaScript / HTML Canvas
  // ==========================================

  const canvas = document.querySelector("#game");
  if (!canvas) {
    console.error("NEON PANIC: #game canvas not found.");
    return;
  }

  const ctx = canvas.getContext("2d");

  const $ = (id) => document.getElementById(id);

  const ui = {
    score: $("score"),
    best: $("best"),
    time: $("time"),
    orbCount: $("orbCount"),
    dashFill: $("dashFill"),
    gameState: $("gameState"),
    level: $("level"),
    overlay: $("overlay"),
    overlayKicker: $("overlayKicker"),
    overlayTitle: $("overlayTitle"),
    overlayText: $("overlayText"),
    startBtn: $("startBtn"),
    soundToggle: $("soundToggle")
  };

  const WIDTH = 900;
  const HEIGHT = 560;

  canvas.width = WIDTH;
  canvas.height = HEIGHT;

  const STORAGE_KEY = "neonPanicHighScore";

  const COLORS = {
    background: "#0b0b19",
    cyan: "#5cf6e7",
    pink: "#ff4e9b",
    purple: "#b44dff",
    yellow: "#f9ed75",
    white: "#f5f3ff"
  };

  // ==========================================
  // STORAGE
  // ==========================================

  function loadBestScore() {
    try {
      return Number(localStorage.getItem(STORAGE_KEY)) || 0;
    } catch (error) {
      console.warn("Local storage unavailable:", error);
      return 0;
    }
  }

  function saveBestScore(value) {
    try {
      localStorage.setItem(STORAGE_KEY, String(value));
    } catch (error) {
      console.warn("Could not save high score:", error);
    }
  }

  let bestScore = loadBestScore();

  // ==========================================
  // GAME STATE
  // ==========================================

  const keys = {};

  let player;
  let enemies = [];
  let pickups = [];
  let particles = [];

  let score = 0;
  let elapsed = 0;
  let orbCount = 0;
  let level = 1;

  let combo = 0;
  let comboTimer = 0;

  let spawnTimer = 0;
  let pickupTimer = 0;

  let lastTime = 0;
  let animationId = null;

  let gameState = "ready";
  let soundEnabled = true;

  let audioContext = null;

  const random = (min, max) =>
    Math.random() * (max - min) + min;

  const clamp = (value, min, max) =>
    Math.max(min, Math.min(max, value));

  const formatScore = (value) =>
    Math.floor(value).toString().padStart(6, "0");

  function updateBestDisplay() {
    ui.best.textContent = formatScore(bestScore);
  }

  function updateScoreDisplay() {
    ui.score.textContent = formatScore(score);
  }

  function updateTimeDisplay() {
    const minutes = Math.floor(elapsed / 60);
    const seconds = Math.floor(elapsed % 60);

    ui.time.textContent =
      String(minutes).padStart(2, "0") +
      ":" +
      String(seconds).padStart(2, "0");
  }

  // ==========================================
  // AUDIO
  // ==========================================

  function initAudio() {
    if (!audioContext) {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (AudioContextClass) {
        audioContext = new AudioContextClass();
      }
    }

    if (audioContext?.state === "suspended") {
      audioContext.resume();
    }
  }

  function playSound(frequency, duration = 0.1, type = "sine") {
    if (!soundEnabled || !audioContext) return;

    try {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();

      oscillator.type = type;
      oscillator.frequency.setValueAtTime(
        frequency,
        audioContext.currentTime
      );

      gain.gain.setValueAtTime(
        0.08,
        audioContext.currentTime
      );

      gain.gain.exponentialRampToValueAtTime(
        0.001,
        audioContext.currentTime + duration
      );

      oscillator.connect(gain);
      gain.connect(audioContext.destination);

      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn("Audio error:", error);
    }
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;

    ui.soundToggle.textContent = soundEnabled
      ? "♪ SOUND ON"
      : "♪ SOUND OFF";

    if (soundEnabled) {
      initAudio();
      playSound(650, 0.12);
    }
  }

  // ==========================================
  // PLAYER
  // ==========================================

  function createPlayer() {
    return {
      x: WIDTH / 2,
      y: HEIGHT / 2,

      size: 13,
      speed: 260,

      dashSpeed: 850,
      dashDuration: 0.16,
      dashTime: 0,
      dashCooldown: 0,
      maxDashCooldown: 1.1,

      invulnerable: 0,
      angle: 0
    };
  }

  // ==========================================
  // ENEMIES
  // ==========================================

  function spawnEnemy() {
    const side = Math.floor(random(0, 4));

    let x, y;

    if (side === 0) {
      x = random(0, WIDTH);
      y = -25;
    } else if (side === 1) {
      x = WIDTH + 25;
      y = random(0, HEIGHT);
    } else if (side === 2) {
      x = random(0, WIDTH);
      y = HEIGHT + 25;
    } else {
      x = -25;
      y = random(0, HEIGHT);
    }

    enemies.push({
      x,
      y,

      radius: random(10, 17),

      speed: random(65, 95) + elapsed * 1.5,

      color: Math.random() > 0.5
        ? COLORS.pink
        : COLORS.purple,

      rotation: random(0, Math.PI * 2)
    });
  }

  // ==========================================
  // ENERGY PICKUPS
  // ==========================================

  function spawnPickup() {
    pickups.push({
      x: random(45, WIDTH - 45),
      y: random(45, HEIGHT - 45),

      radius: 9,
      pulse: random(0, Math.PI * 2)
    });
  }

  // ==========================================
  // PARTICLES
  // ==========================================

  function explode(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = random(0, Math.PI * 2);
      const speed = random(50, 220);

      particles.push({
        x,
        y,

        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,

        life: random(0.25, 0.7),
        maxLife: 0.7,

        size: random(2, 5),
        color
      });
    }
  }

  // ==========================================
  // DASH
  // ==========================================

  function dash() {
    if (
      gameState !== "playing" ||
      player.dashCooldown > 0
    ) {
      return;
    }

    player.dashTime = player.dashDuration;
    player.dashCooldown = player.maxDashCooldown;
    player.invulnerable = 0.22;

    explode(player.x, player.y, COLORS.cyan, 20);

    playSound(420, 0.15, "sawtooth");
  }

  function updateDashUI() {
    const progress = player
      ? 1 - player.dashCooldown / player.maxDashCooldown
      : 1;

    ui.dashFill.style.transform =
      `scaleX(${clamp(progress, 0, 1)})`;
  }

  // ==========================================
  // PLAYER UPDATE
  // ==========================================

  function updatePlayer(dt) {
    let dx = 0;
    let dy = 0;

    if (keys.ArrowLeft || keys.a) dx--;
    if (keys.ArrowRight || keys.d) dx++;

    if (keys.ArrowUp || keys.w) dy--;
    if (keys.ArrowDown || keys.s) dy++;

    const length = Math.hypot(dx, dy);

    if (length > 0) {
      dx /= length;
      dy /= length;

      player.angle = Math.atan2(dy, dx);
    }

    player.dashCooldown = Math.max(
      0,
      player.dashCooldown - dt
    );

    player.dashTime = Math.max(
      0,
      player.dashTime - dt
    );

    player.invulnerable = Math.max(
      0,
      player.invulnerable - dt
    );

    const speed = player.dashTime > 0
      ? player.dashSpeed
      : player.speed;

    player.x = clamp(
      player.x + dx * speed * dt,
      player.size,
      WIDTH - player.size
    );

    player.y = clamp(
      player.y + dy * speed * dt,
      player.size,
      HEIGHT - player.size
    );

    if (player.dashTime > 0 && Math.random() > 0.4) {
      explode(player.x, player.y, COLORS.cyan, 1);
    }

    updateDashUI();
  }

  // ==========================================
  // ENEMY UPDATE
  // ==========================================

  function updateEnemies(dt) {
    for (const enemy of enemies) {
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;

      const distance = Math.hypot(dx, dy) || 1;

      enemy.x += dx / distance * enemy.speed * dt;
      enemy.y += dy / distance * enemy.speed * dt;

      enemy.rotation += dt;

      if (
        distance < player.size + enemy.radius &&
        player.invulnerable <= 0
      ) {
        endGame();
        return;
      }
    }
  }

  // ==========================================
  // PICKUP UPDATE
  // ==========================================

  function updatePickups(dt) {
    for (const pickup of pickups) {
      pickup.pulse += dt * 5;

      const distance = Math.hypot(
        player.x - pickup.x,
        player.y - pickup.y
      );

      if (
        distance <
        player.size + pickup.radius + 5
      ) {
        orbCount++;

        score += 100 + combo * 25;

        combo++;
        comboTimer = 2;

        explode(pickup.x, pickup.y, COLORS.yellow, 18);

        playSound(650 + combo * 40, 0.12);

        pickup.collected = true;

        updateScoreDisplay();
      }
    }

    pickups = pickups.filter(p => !p.collected);
  }

  // ==========================================
  // PARTICLE UPDATE
  // ==========================================

  function updateParticles(dt) {
    for (const particle of particles) {
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;

      particle.life -= dt;

      particle.vx *= 0.97;
      particle.vy *= 0.97;
    }

    particles = particles.filter(p => p.life > 0);
  }

  // ==========================================
  // DRAW BACKGROUND
  // ==========================================

  function drawBackground() {
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    ctx.strokeStyle = "rgba(92,246,231,0.055)";
    ctx.lineWidth = 1;

    for (let x = 0; x < WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }

    for (let y = 0; y < HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }

    // Arena border

    ctx.strokeStyle = "rgba(92,246,231,0.15)";
    ctx.strokeRect(1, 1, WIDTH - 2, HEIGHT - 2);
  }

  // ==========================================
  // DRAW PLAYER
  // ==========================================

  function drawPlayer() {
    if (!player) return;

    if (
      player.invulnerable > 0 &&
      Math.floor(performance.now() / 60) % 2 === 0
    ) {
      return;
    }

    ctx.save();

    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    ctx.shadowBlur = 25;
    ctx.shadowColor = COLORS.cyan;

    ctx.fillStyle = COLORS.cyan;

    ctx.beginPath();

    ctx.moveTo(19, 0);
    ctx.lineTo(-12, -12);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 12);

    ctx.closePath();
    ctx.fill();

    ctx.restore();
    ctx.shadowBlur = 0;
  }

  // ==========================================
  // DRAW ENEMIES
  // ==========================================

  function drawEnemies() {
    for (const enemy of enemies) {
      ctx.save();

      ctx.translate(enemy.x, enemy.y);
      ctx.rotate(enemy.rotation);

      ctx.shadowBlur = 20;
      ctx.shadowColor = enemy.color;
      ctx.fillStyle = enemy.color;

      ctx.beginPath();

      ctx.moveTo(enemy.radius, 0);
      ctx.lineTo(0, enemy.radius);
      ctx.lineTo(-enemy.radius, 0);
      ctx.lineTo(0, -enemy.radius);

      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    ctx.shadowBlur = 0;
  }

  // ==========================================
  // DRAW PICKUPS
  // ==========================================

  function drawPickups() {
    for (const pickup of pickups) {
      const scale = 1 + Math.sin(pickup.pulse) * 0.2;

      ctx.save();

      ctx.translate(pickup.x, pickup.y);
      ctx.scale(scale, scale);

      ctx.shadowBlur = 25;
      ctx.shadowColor = COLORS.yellow;
      ctx.fillStyle = COLORS.yellow;

      ctx.beginPath();

      ctx.moveTo(0, -pickup.radius);
      ctx.lineTo(pickup.radius, 0);
      ctx.lineTo(0, pickup.radius);
      ctx.lineTo(-pickup.radius, 0);

      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    ctx.shadowBlur = 0;
  }

  // ==========================================
  // DRAW PARTICLES
  // ==========================================

  function drawParticles() {
    for (const particle of particles) {
      ctx.globalAlpha = Math.max(
        0,
        particle.life / particle.maxLife
      );

      ctx.fillStyle = particle.color;

      ctx.beginPath();

      ctx.arc(
        particle.x,
        particle.y,
        particle.size,
        0,
        Math.PI * 2
      );

      ctx.fill();
    }

    ctx.globalAlpha = 1;
  }

  // ==========================================
  // UI
  // ==========================================

  function updateUI() {
    // Passive survival points

    score = Math.floor(elapsed * 10) +
      orbCount * 100 +
      combo * 25;

    updateScoreDisplay();
    updateTimeDisplay();

    ui.orbCount.textContent = orbCount;

    // Difficulty level

    level = Math.min(10, Math.floor(elapsed / 15) + 1);

    ui.level.textContent = String(level).padStart(2, "0");

    // Save new record in memory during the run

    if (score > bestScore) {
      bestScore = score;
      updateBestDisplay();
    }
  }

  function updateGameState(text) {
    ui.gameState.textContent = text;
  }

  // ==========================================
  // RENDER
  // ==========================================

  function render() {
    drawBackground();
    drawPickups();
    drawEnemies();
    drawParticles();
    drawPlayer();
  }

  // ==========================================
  // GAME LOOP
  // ==========================================

  function gameLoop(timestamp) {
    if (gameState !== "playing") return;

    const dt = Math.min(
      (timestamp - lastTime) / 1000,
      0.033
    );

    lastTime = timestamp;

    elapsed += dt;

    spawnTimer += dt;
    pickupTimer += dt;

    if (comboTimer > 0) {
      comboTimer -= dt;
    } else {
      combo = 0;
    }

    // Enemies become more frequent

    const spawnInterval = Math.max(
      0.35,
      1.4 - elapsed * 0.015
    );

    if (spawnTimer >= spawnInterval) {
      spawnEnemy();
      spawnTimer = 0;
    }

    if (pickupTimer >= 4) {
      spawnPickup();
      pickupTimer = 0;
    }

    updatePlayer(dt);
    updateEnemies(dt);

    if (gameState !== "playing") return;

    updatePickups(dt);
    updateParticles(dt);

    updateUI();
    render();

    animationId = requestAnimationFrame(gameLoop);
  }

  // ==========================================
  // OVERLAY
  // ==========================================

  function showOverlay(kicker, title, description, buttonText) {
    ui.overlayKicker.textContent = kicker;
    ui.overlayTitle.innerHTML = title;
    ui.overlayText.innerHTML = description;
    ui.startBtn.innerHTML = `${buttonText} <span>↗</span>`;

    ui.overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    ui.overlay.classList.add("hidden");
  }

  // ==========================================
  // START GAME
  // ==========================================

  function startGame() {
    cancelAnimationFrame(animationId);

    initAudio();

    score = 0;
    elapsed = 0;
    orbCount = 0;
    level = 1;

    combo = 0;
    comboTimer = 0;

    spawnTimer = 0;
    pickupTimer = 0;

    enemies = [];
    pickups = [];
    particles = [];

    player = createPlayer();

    gameState = "playing";

    updateGameState("LIVE");

    ui.orbCount.textContent = "0";
    ui.level.textContent = "01";

    updateScoreDisplay();
    updateTimeDisplay();
    updateDashUI();

    hideOverlay();

    render();

    lastTime = performance.now();

    animationId = requestAnimationFrame(gameLoop);
  }

  // ==========================================
  // PAUSE / RESUME
  // ==========================================

  function pauseGame() {
    if (gameState !== "playing") return;

    gameState = "paused";

    cancelAnimationFrame(animationId);

    updateGameState("PAUSED");

    showOverlay(
      "TEMPORAL DISRUPTION",
      "TAKE A<br>BREATHER.",
      "Even chaos needs a coffee break.<br>Your run is waiting.",
      "RESUME RUN"
    );
  }

  function resumeGame() {
    if (gameState !== "paused") return;

    gameState = "playing";

    updateGameState("LIVE");

    hideOverlay();

    lastTime = performance.now();

    animationId = requestAnimationFrame(gameLoop);
  }

  function togglePause() {
    if (gameState === "playing") {
      pauseGame();
    } else if (gameState === "paused") {
      resumeGame();
    }
  }

  // ==========================================
  // GAME OVER
  // ==========================================

  function endGame() {
    if (gameState !== "playing") return;

    gameState = "over";

    cancelAnimationFrame(animationId);

    explode(player.x, player.y, COLORS.pink, 40);

    render();

    // Final score

    score = Math.floor(elapsed * 10) +
      orbCount * 100 +
      combo * 25;

    updateScoreDisplay();

    const isNewRecord = score > loadBestScore();

    if (isNewRecord) {
      bestScore = score;
      saveBestScore(bestScore);

      updateBestDisplay();

      playSound(880, 0.4);
    }

    updateGameState("GAME OVER");

    const recordText = isNewRecord
      ? "<br><span style='color:#5cf6e7'>✦ NEW PERSONAL BEST!</span>"
      : "";

    showOverlay(
      "SIGNAL LOST / RUN TERMINATED",
      "GAME<br>OVER.",
      `FINAL SCORE: <strong style="color:#5cf6e7">${formatScore(score)}</strong><br>
       SURVIVED: ${Math.floor(elapsed)} SECONDS<br>
       ENERGY CELLS: ${orbCount}
       ${recordText}`,
      "TRY AGAIN"
    );

    playSound(130, 0.3, "sawtooth");
  }

  // ==========================================
  // INPUT
  // ==========================================

  window.addEventListener("keydown", event => {
    const key = event.key.length === 1
      ? event.key.toLowerCase()
      : event.key;

    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "]
        .includes(event.key)
    ) {
      event.preventDefault();
    }

    keys[key] = true;

    if (event.code === "Space" && !event.repeat) {
      dash();
    }

    if (key === "p" && !event.repeat) {
      togglePause();
    }

    if (key === "escape" && !event.repeat) {
      togglePause();
    }
  });

  window.addEventListener("keyup", event => {
    const key = event.key.length === 1
      ? event.key.toLowerCase()
      : event.key;

    keys[key] = false;
  });

  window.addEventListener("blur", () => {
    Object.keys(keys).forEach(key => {
      keys[key] = false;
    });

    if (gameState === "playing") {
      pauseGame();
    }
  });

  // ==========================================
  // BUTTONS
  // ==========================================

  ui.startBtn.addEventListener("click", () => {
    if (gameState === "paused") {
      resumeGame();
    } else {
      startGame();
    }
  });

  ui.soundToggle.addEventListener("click", toggleSound);

  // ==========================================
  // INITIALIZATION
  // ==========================================

  updateBestDisplay();

  updateGameState("AWAITING PLAYER");

  ui.score.textContent = "000000";
  ui.time.textContent = "00:00";
  ui.orbCount.textContent = "0";

  ui.soundToggle.textContent = "♪ SOUND ON";

  player = createPlayer();

  render();

  console.log(
    "%c NEON PANIC INITIALIZED ",
    "background:#5cf6e7;color:#090914;font-weight:bold;padding:6px"
  );

})();