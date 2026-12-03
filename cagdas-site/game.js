(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const frame = document.getElementById('game-frame');
  const overlay = document.getElementById('overlay');
  const playButton = document.getElementById('play-button');
  const buyButton = document.getElementById('buy-button');
  const weaponButton = document.getElementById('weapon-button');
  const weaponStatus = document.getElementById('weapon-status');
  const scoreLabel = document.getElementById('score');
  const bestLabel = document.getElementById('best-score');
  const coinLabel = document.getElementById('coin-count');
  const titleLabel = document.getElementById('overlay-title');
  const kickerLabel = document.getElementById('overlay-kicker');
  const copyLabel = document.getElementById('overlay-copy');
  const buttonLabel = document.getElementById('button-label');
  const controlHint = document.getElementById('control-hint');
  const liveHint = document.getElementById('live-hint');
  const soundChip = document.getElementById('sound-chip');
  const seasonIcon = document.getElementById('season-icon');
  const seasonName = document.getElementById('season-name');
  const touchJump = document.getElementById('touch-jump');
  const touchCrouch = document.getElementById('touch-crouch');

  const WORLD_W = 900;
  const GRAVITY = 1650;
  const JUMP_FORCE = 690;
  const SHOP_PRICE = 15;
  const SEASON_LENGTH = 24;
  const SEASON_BLEND_LENGTH = 12;
  const seasons = [
    { name: 'İlkbahar', icon: '🌱', sky: ['#9fe0f2', '#c5eff0', '#e4f4dc'], hills: ['#b3e1ba', '#91d2a9', '#74c69b'], ground: '#f1d59c', grass: '#a7dd8d', speck: '#efb8cb' },
    { name: 'Yaz', icon: '☀️', sky: ['#74d1f0', '#b1eced', '#fff0bd'], hills: ['#b8dc8c', '#91ce73', '#66b778'], ground: '#f0ca83', grass: '#8dcf6c', speck: '#fff1a8' },
    { name: 'Sonbahar', icon: '🍂', sky: ['#a8d9e5', '#f1d6af', '#f5d3a3'], hills: ['#d5b578', '#c88e67', '#b9785c'], ground: '#d9aa71', grass: '#ba895a', speck: '#e98248' },
    { name: 'Kış', icon: '❄️', sky: ['#8fc8e5', '#d4e9f4', '#edf4fa'], hills: ['#c4dce5', '#a9cbd9', '#8bb6c9'], ground: '#e6edf0', grass: '#d6e5ec', speck: '#ffffff' }
  ];

  let width = 0;
  let height = 0;
  let scale = 1;
  let WORLD_H = 405;
  let FLOOR = 330;
  let state = 'ready';
  let lastTime = 0;
  let elapsed = 0;
  let distance = 0;
  let score = 0;
  let best = readNumber('fundaBest');
  let wallet = readNumber('fundaGold');
  let weaponCharges = 0;
  let weaponBoughtThisRun = false;
  let speed = 300;
  let nextBoxAt = 0;
  let groundOffset = 0;
  let hitCooldown = 0;
  let gameOverElapsed = 0;
  let gameOverOverlayShown = false;
  let cagdasX = WORLD_W + 80;
  let soundOn = false;
  let crouchHeld = false;
  let currentSeason = 0;
  let audioContext = null;
  let boxes = [];
  let coins = [];
  let blasts = [];
  let particles = [];
  const clouds = [
    { x: 90, y: 82, s: 1, v: 9 }, { x: 380, y: 55, s: .74, v: 13 },
    { x: 700, y: 105, s: .88, v: 10 }, { x: 1010, y: 70, s: .65, v: 15 }
  ];
  const PLAYER_HOME_X = 150;
  const player = { x: PLAYER_HOME_X, y: 0, w: 35, h: 57, vy: 0, onGround: false, run: 0, jumpsLeft: 2, crouching: false };

  bestLabel.textContent = pad(best, 4);
  coinLabel.textContent = pad(wallet, 3);
  updateMarket();

  function readNumber(key) {
    try { return Number(localStorage.getItem(key)) || 0; }
    catch (_) { return 0; }
  }

  function saveNumber(key, value) {
    try { localStorage.setItem(key, String(value)); }
    catch (_) { /* The game still works if browser storage is unavailable. */ }
  }

  function pad(value, length) { return String(Math.floor(value)).padStart(length, '0'); }

  function smoothStep(value) {
    const t = Math.max(0, Math.min(1, value));
    return t * t * (3 - 2 * t);
  }

  function mixColor(from, to, amount) {
    const a = Number.parseInt(from.slice(1), 16);
    const b = Number.parseInt(to.slice(1), 16);
    const channel = shift => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * amount);
    return `#${[channel(16), channel(8), channel(0)].map(value => value.toString(16).padStart(2, '0')).join('')}`;
  }

  function getSeasonBlend() {
    const position = elapsed / SEASON_LENGTH;
    const index = Math.floor(position) % seasons.length;
    const nextIndex = (index + 1) % seasons.length;
    const withinSeason = position - Math.floor(position);
    const blendStart = 1 - SEASON_BLEND_LENGTH / SEASON_LENGTH;
    const amount = smoothStep((withinSeason - blendStart) / (1 - blendStart));
    return { index, nextIndex, amount };
  }

  function seasonColor(key, arrayIndex) {
    const blend = getSeasonBlend();
    const from = arrayIndex === undefined ? seasons[blend.index][key] : seasons[blend.index][key][arrayIndex];
    const to = arrayIndex === undefined ? seasons[blend.nextIndex][key] : seasons[blend.nextIndex][key][arrayIndex];
    return mixColor(from, to, blend.amount);
  }

  function seasonWeight(targetIndex) {
    const blend = getSeasonBlend();
    if (blend.index === targetIndex) return 1 - blend.amount;
    if (blend.nextIndex === targetIndex) return blend.amount;
    return 0;
  }

  function resize() {
    const rect = frame.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const oldFloor = FLOOR;
    width = rect.width;
    height = rect.height;
    if (!width || !height) return;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    scale = width / WORLD_W;
    WORLD_H = height / scale;
    FLOOR = WORLD_H - 105;
    const shift = FLOOR - oldFloor;
    if (boxes.length) {
      coins.forEach(coin => { coin.y += shift; });
      player.y += shift;
    }
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    draw();
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawCloud(x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = 'rgba(255,255,255,.76)';
    ctx.beginPath();
    ctx.ellipse(0, 11, 47, 17, 0, 0, Math.PI * 2);
    ctx.ellipse(-22, 4, 23, 22, 0, 0, Math.PI * 2);
    ctx.ellipse(4, -5, 28, 29, 0, 0, Math.PI * 2);
    ctx.ellipse(29, 5, 21, 19, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.restore();
  }

  function drawHill(color, baseY, amp, frequency, offset) {
    ctx.beginPath(); ctx.moveTo(0, WORLD_H);
    for (let x = 0; x <= WORLD_W; x += 8) {
      const y = baseY + Math.sin((x + offset) * frequency) * amp + Math.sin((x + offset) * frequency * .48) * amp * .38;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(WORLD_W, WORLD_H); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  }

  function drawBackground() {
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0, seasonColor('sky', 0));
    sky.addColorStop(.66, seasonColor('sky', 1));
    sky.addColorStop(1, seasonColor('sky', 2));
    ctx.fillStyle = sky; ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.fillStyle = 'rgba(255,239,171,.9)';
    ctx.beginPath(); ctx.arc(735, 83, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,247,197,.33)';
    ctx.beginPath(); ctx.arc(735, 83, 49, 0, Math.PI * 2); ctx.fill();
    clouds.forEach(cloud => drawCloud(cloud.x, cloud.y, cloud.s));
    drawHill(seasonColor('hills', 0), FLOOR - 118, 17, .012, groundOffset * .1);
    drawHill(seasonColor('hills', 1), FLOOR - 83, 20, .014, groundOffset * .18);
    drawHill(seasonColor('hills', 2), FLOOR - 48, 13, .021, groundOffset * .3);

    const ground = ctx.createLinearGradient(0, FLOOR, 0, WORLD_H);
    ground.addColorStop(0, seasonColor('grass'));
    ground.addColorStop(.1, seasonColor('ground'));
    ground.addColorStop(1, seasonColor('ground'));
    ctx.fillStyle = ground; ctx.fillRect(0, FLOOR, WORLD_W, WORLD_H - FLOOR);
    ctx.fillStyle = seasonColor('hills', 2); ctx.fillRect(0, FLOOR, WORLD_W, 5);
    for (let i = 0; i < 28; i++) {
      const x = ((i * 83 - groundOffset * .8) % (WORLD_W + 50) + WORLD_W + 50) % (WORLD_W + 50);
      const y = FLOOR + 85 + (i * 31 % 85);
      ctx.fillStyle = i % 2 ? seasonColor('speck') : seasonColor('ground');
      ctx.beginPath(); ctx.ellipse(x, y, 2 + i % 3, 1.5, 0, 0, Math.PI * 2); ctx.fill();
    }
    const autumn = seasonWeight(2);
    const winter = seasonWeight(3);
    if (autumn > .005 || winter > .005) {
      for (let i = 0; i < 12; i++) {
        const x = (i * 79 + Math.sin(elapsed * 1.4 + i) * 18 + WORLD_W) % WORLD_W;
        const y = ((i * 53 + elapsed * (18 + winter * 10)) % Math.max(1, FLOOR - 35)) + 20;
        if (autumn > .005) {
          ctx.globalAlpha = autumn * .8; ctx.fillStyle = '#e38242';
          ctx.save(); ctx.translate(x, y); ctx.rotate(elapsed * 2 + i); ctx.beginPath(); ctx.ellipse(0, 0, 3, 6, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        }
        if (winter > .005) {
          ctx.globalAlpha = winter * .8; ctx.fillStyle = '#fff';
          ctx.beginPath(); ctx.arc(x, y, 2 + i % 2, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawBox(box) {
    const x = box.x;
    const y = FLOOR - box.h;
    ctx.save();
    ctx.fillStyle = 'rgba(47,71,76,.18)';
    ctx.beginPath(); ctx.ellipse(x + box.w / 2, FLOOR + 5, box.w * .58, 6, 0, 0, Math.PI * 2); ctx.fill();
    const block = 42;
    const count = Math.round(box.h / block);
    for (let i = 0; i < count; i++) {
      const top = FLOOR - (i + 1) * block;
      const height = block;
      const width = box.w - (i % 2 ? 3 : 0);
      const left = x + (i % 2 ? 2 : 0);
      ctx.fillStyle = i % 2 ? '#b8784f' : '#c68657';
      roundRect(left, top, width, height, 5); ctx.fill();
      ctx.fillStyle = i === count - 1 ? '#edb173' : '#d89a67';
      roundRect(left, top, width, Math.min(8, height), 4); ctx.fill();
      ctx.strokeStyle = '#965f45'; ctx.lineWidth = 2;
      roundRect(left + 2, top + 2, width - 4, height - 4, 4); ctx.stroke();
      ctx.strokeStyle = '#e4b482'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(left + 7, top + 8); ctx.lineTo(left + width - 7, top + height - 8); ctx.stroke();
      ctx.fillStyle = '#f0c187'; ctx.beginPath(); ctx.arc(left + width / 2, top + height / 2, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawCoin(coin) {
    const pulse = Math.sin(elapsed * 7 + coin.phase) * 1.5;
    ctx.save(); ctx.translate(coin.x, coin.y);
    ctx.fillStyle = 'rgba(118,93,38,.15)'; ctx.beginPath(); ctx.ellipse(0, 4, 10, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffce55'; ctx.beginPath(); ctx.ellipse(0, 0, 8 + pulse * .2, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#e7a735'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 5, 6, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#fff4bd'; ctx.beginPath(); ctx.arc(-2, -3, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawFunda() {
    const bob = player.onGround && state === 'playing' ? Math.sin(player.run * 1.5) * 2 : 0;
    const x = player.x;
    const y = player.y + bob;
    const legSwing = player.onGround && state === 'playing' ? Math.sin(player.run * 1.5) * 11 : 0;
    const armSwing = player.onGround && state === 'playing' ? Math.sin(player.run * 1.5 + Math.PI) * 9 : 0;
    ctx.save();
    const impact = state === 'over' ? smoothStep((gameOverElapsed - 1.35) / .24) : 0;
    ctx.translate(x + player.w / 2, y + player.h / 2);
    ctx.rotate(impact * .65);
    ctx.translate(-(x + player.w / 2), -(y + player.h / 2));
    ctx.translate(x, y + player.h);
    if (player.crouching) ctx.scale(1, .76);
    ctx.translate(-x, -(y + player.h));
    ctx.fillStyle = 'rgba(56,75,71,.2)';
    ctx.beginPath(); ctx.ellipse(x + player.w / 2, y + player.h + 4, 20, 5, 0, 0, Math.PI * 2); ctx.fill();

    // Ponytail and hair silhouette
    ctx.strokeStyle = '#503c4c'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 23, y + 10); ctx.quadraticCurveTo(x + 38, y + 13, x + 34, y + 27 + Math.sin(player.run) * 3); ctx.stroke();
    ctx.fillStyle = '#503c4c'; ctx.beginPath(); ctx.arc(x + 17, y + 10, 10, Math.PI, Math.PI * 2); ctx.fill();

    // Face, fringe and a tiny smile
    ctx.fillStyle = '#f3bd99'; ctx.beginPath(); ctx.arc(x + 17, y + 12, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#503c4c'; ctx.beginPath(); ctx.arc(x + 15, y + 7, 8, Math.PI, Math.PI * 1.95); ctx.fill();
    ctx.fillStyle = '#3e3948'; ctx.beginPath(); ctx.arc(x + 14, y + 12, 1, 0, Math.PI * 2); ctx.arc(x + 20, y + 12, 1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a85f61'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x + 17, y + 14, 2.5, .2, 1.9); ctx.stroke();

    // Arms, bright top, skirt and running legs
    ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#f3bd99'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x + 16, y + 25); ctx.lineTo(x + 8, y + 31 + armSwing * .4); ctx.lineTo(x + 4, y + 39 + armSwing * .4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 21, y + 25); ctx.lineTo(x + 29, y + 31 - armSwing * .4); ctx.lineTo(x + 32, y + 38 - armSwing * .4); ctx.stroke();
    ctx.strokeStyle = '#ef7897'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x + 18, y + 21); ctx.lineTo(x + 18, y + 38); ctx.stroke();
    ctx.fillStyle = '#8f6ac8'; ctx.beginPath(); ctx.moveTo(x + 11, y + 36); ctx.lineTo(x + 25, y + 36); ctx.lineTo(x + 30, y + 44); ctx.lineTo(x + 8, y + 44); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3e4658'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(x + 13, y + 43); ctx.lineTo(x + 11 + legSwing, y + 52); ctx.lineTo(x + 7 + legSwing, y + 55); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 24, y + 43); ctx.lineTo(x + 25 - legSwing, y + 52); ctx.lineTo(x + 29 - legSwing, y + 55); ctx.stroke();
    ctx.strokeStyle = '#ffcf67'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + 5 + legSwing, y + 55); ctx.lineTo(x + 11 + legSwing, y + 55); ctx.moveTo(x + 27 - legSwing, y + 55); ctx.lineTo(x + 33 - legSwing, y + 55); ctx.stroke();
    ctx.restore();
  }

  function drawCagdas() {
    if (state !== 'over' || gameOverElapsed < .1) return;
    const x = cagdasX;
    const y = FLOOR - 73;
    const punch = smoothStep((gameOverElapsed - 1.22) / .2);
    const walk = gameOverElapsed < 1.03 ? Math.sin(gameOverElapsed * 17) * 7 : 0;
    ctx.save();
    ctx.fillStyle = 'rgba(56,75,71,.2)';
    ctx.beginPath(); ctx.ellipse(x + 18, FLOOR + 4, 21, 5, 0, 0, Math.PI * 2); ctx.fill();

    // Taller stick figure: blond hair, blue shirt and dark trousers.
    ctx.fillStyle = '#f1bd96'; ctx.beginPath(); ctx.arc(x + 18, y + 10, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#40566d'; ctx.font = '900 10px Trebuchet MS, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('ÇAĞDAŞ', x + 18, y - 5);
    ctx.fillStyle = '#f2ca53'; ctx.beginPath(); ctx.arc(x + 17, y + 6, 10, Math.PI, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 10, y + 8, 4, Math.PI, Math.PI * 1.5); ctx.fill();
    ctx.fillStyle = '#393b48'; ctx.beginPath(); ctx.arc(x + 15, y + 11, 1.1, 0, Math.PI * 2); ctx.arc(x + 21, y + 11, 1.1, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#4e91d1'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x + 18, y + 21); ctx.lineTo(x + 18, y + 49); ctx.stroke();
    ctx.strokeStyle = '#f1bd96'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(x + 14, y + 25); ctx.lineTo(x + 5, y + 35 + walk); ctx.lineTo(x - punch * 14, y + 34 - punch * 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 22, y + 25); ctx.lineTo(x + 29, y + 36 - walk); ctx.lineTo(x + 31, y + 43 - walk); ctx.stroke();
    ctx.strokeStyle = '#35475f'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + 13, y + 48); ctx.lineTo(x + 10 + walk, y + 66); ctx.lineTo(x + 5 + walk, y + 70); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 23, y + 48); ctx.lineTo(x + 25 - walk, y + 66); ctx.lineTo(x + 30 - walk, y + 70); ctx.stroke();
    ctx.strokeStyle = '#f3cf73'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + 3 + walk, y + 70); ctx.lineTo(x + 10 + walk, y + 70); ctx.moveTo(x + 28 - walk, y + 70); ctx.lineTo(x + 35 - walk, y + 70); ctx.stroke();
    ctx.restore();
  }

  function drawBlasts() {
    blasts.forEach(blast => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, blast.life / blast.maxLife);
      ctx.strokeStyle = '#fff5ad'; ctx.lineWidth = 7; ctx.shadowColor = '#ff9a51'; ctx.shadowBlur = 15;
      ctx.beginPath(); ctx.moveTo(blast.x1, blast.y1); ctx.lineTo(blast.x2, blast.y2); ctx.stroke();
      ctx.restore();
    });
  }

  function drawParticles() {
    particles.forEach(particle => {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color; ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  function draw() {
    if (!ctx || !width || !height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);
    drawBackground();
    boxes.forEach(drawBox);
    coins.forEach(drawCoin);
    drawBlasts();
    drawParticles();
    drawFunda();
    drawCagdas();
  }

  function resetCourse() {
    boxes = [];
    coins = [];
    blasts = [];
    particles = [];
    nextBoxAt = 710;
    hitCooldown = 0;
    player.y = FLOOR - player.h;
    player.x = PLAYER_HOME_X;
    player.vy = 0;
    player.onGround = true;
    player.jumpsLeft = 2;
    player.run = 0;
    player.crouching = false;
    crouchHeld = false;
    gameOverElapsed = 0;
    gameOverOverlayShown = false;
    cagdasX = WORLD_W + 80;
    fillCourse();
  }

  function addBox(x, boxHeight) {
    const box = { x, w: 48, h: boxHeight, bumped: false };
    boxes.push(box);
    const coinCount = 2 + Math.floor(Math.random() * 3);
    const coinStart = x - 75;
    for (let i = 0; i < coinCount; i++) {
      const highCoin = boxHeight > 42 && i === coinCount - 1;
      coins.push({ x: coinStart + i * 25, y: FLOOR - (highCoin ? boxHeight + 25 : 30) - Math.sin(i / Math.max(1, coinCount - 1) * Math.PI) * 12, phase: Math.random() * 8 });
    }
  }

  function fillCourse() {
    const difficulty = Math.min(1, elapsed / 85);
    while (nextBoxAt < WORLD_W + 560) {
      const gap = 390 - difficulty * 145 + Math.random() * 115;
      const x = nextBoxAt + gap;
      const tallChance = .18 + difficulty * .45;
      const boxHeight = Math.random() < tallChance ? 84 : 42;
      addBox(x, boxHeight);
      nextBoxAt = x + 48;
    }
  }

  function jump() {
    if (state !== 'playing' || player.jumpsLeft <= 0) return;
    player.jumpsLeft -= 1;
    player.vy = player.jumpsLeft === 1 ? -JUMP_FORCE : -JUMP_FORCE * .93;
    player.onGround = false;
    playTone(520, .07, 'triangle');
    for (let i = 0; i < 4; i++) {
      particles.push({ x: player.x + 12 + Math.random() * 16, y: player.y + player.h, vx: (Math.random() - .5) * 65, vy: -Math.random() * 90, life: .35, maxLife: .35, size: 2 + Math.random() * 2, color: '#fff1ce' });
    }
  }

  function updateWallet() {
    coinLabel.textContent = pad(wallet, 3);
    saveNumber('fundaGold', wallet);
    updateMarket();
  }

  function updateMarket() {
    if (!buyButton) return;
    buyButton.textContent = weaponCharges ? 'Çantada dolu' : weaponBoughtThisRun ? 'Bu koşuda alındı' : `Satın al · ${SHOP_PRICE}`;
    buyButton.disabled = weaponCharges > 0 || weaponBoughtThisRun || wallet < SHOP_PRICE;
    weaponStatus.textContent = weaponCharges ? '1 atış hazır · F tuşuna bas' : weaponBoughtThisRun ? 'Harcandı · yeni koşuda tekrar alabilirsin' : wallet < SHOP_PRICE ? `Bir atış için ${SHOP_PRICE} altın biriktir` : 'Bu koşuda tek satın alma hakkı';
    weaponButton.hidden = weaponCharges < 1;
  }

  function buyWeapon() {
    if (weaponCharges || weaponBoughtThisRun || wallet < SHOP_PRICE) return;
    wallet -= SHOP_PRICE;
    weaponCharges = 1;
    weaponBoughtThisRun = true;
    updateWallet();
    playTone(740, .12, 'sine');
  }

  function fireWeapon() {
    if (state !== 'playing' || weaponCharges < 1) return;
    weaponCharges = 0;
    const target = boxes.filter(box => box.x > player.x + player.w + 8).sort((a, b) => a.x - b.x)[0];
    if (target) {
      const targetY = FLOOR - target.h / 2;
      blasts.push({ x1: player.x + player.w, y1: player.y + 29, x2: target.x + target.w / 2, y2: targetY, life: .22, maxLife: .22 });
      makeBurst(target.x + target.w / 2, targetY, '#ffc15c');
      boxes = boxes.filter(box => box !== target);
    }
    updateMarket();
    playTone(340, .17, 'square');
  }

  function makeBurst(x, y, color) {
    for (let i = 0; i < 15; i++) {
      const angle = Math.random() * Math.PI * 2;
      const force = 45 + Math.random() * 180;
      particles.push({ x, y, vx: Math.cos(angle) * force, vy: Math.sin(angle) * force, life: .55 + Math.random() * .3, maxLife: .85, size: 2 + Math.random() * 4, color });
    }
  }

  function landOnBoxes(previousBottom) {
    let landing = null;
    for (const box of boxes) {
      const top = FLOOR - box.h;
      const horizontalOverlap = player.x + player.w - 5 > box.x && player.x + 5 < box.x + box.w;
      const crossedTop = previousBottom <= top + 3 && player.y + player.h >= top && player.vy >= 0;
      if (horizontalOverlap && crossedTop && (!landing || top < FLOOR - landing.h)) landing = box;
    }
    if (landing) {
      player.y = FLOOR - landing.h - player.h;
      player.vy = 0;
      player.onGround = true;
      player.jumpsLeft = 2;
      return true;
    }
    return false;
  }

  function collectCoins() {
    const px = player.x + player.w / 2;
    const py = player.y + player.h * .48;
    coins = coins.filter(coin => {
      if (Math.abs(coin.x - px) < 22 && Math.abs(coin.y - py) < 31) {
        wallet += 1;
        score += 25;
        makeBurst(coin.x, coin.y, '#ffcf55');
        playTone(850, .07, 'sine');
        updateWallet();
        return false;
      }
      return true;
    });
  }

  function endGame() {
    if (state !== 'playing') return;
    state = 'over';
    liveHint.classList.remove('visible');
    player.x = 14;
    gameOverElapsed = 0;
    gameOverOverlayShown = false;
    cagdasX = WORLD_W + 80;
    playTone(170, .25, 'sawtooth');
    if (score > best) {
      best = score;
      saveNumber('fundaBest', best);
      bestLabel.textContent = pad(best, 4);
      kickerLabel.textContent = 'YENİ REKOR!';
    } else kickerLabel.textContent = 'PARKUR BURADA BİTTİ';
    titleLabel.innerHTML = 'Bir kutu daha,<br>Funda!';
    copyLabel.textContent = `Skorun ${pad(score, 4)} · ${wallet} altının var. Kutuya çarpmak sorun değil; parkurdan kaybolmamaya çalış!`;
    buttonLabel.textContent = 'Yeniden koş';
    controlHint.innerHTML = '<kbd>SPACE</kbd> ile tekrar başla · altınların hesabında kalır';
    overlay.classList.add('hidden');
  }

  function startGame() {
    state = 'playing';
    elapsed = 0;
    distance = 0;
    score = 0;
    speed = 300;
    groundOffset = 0;
    currentSeason = 0;
    weaponBoughtThisRun = weaponCharges > 0;
    seasonIcon.textContent = seasons[0].icon;
    seasonName.textContent = seasons[0].name;
    resetCourse();
    gameOverElapsed = 0;
    gameOverOverlayShown = false;
    updateMarket();
    scoreLabel.textContent = pad(0, 4);
    overlay.classList.add('hidden');
    liveHint.classList.add('visible');
    playTone(660, .08, 'sine');
  }

  function playTone(frequency, duration, type) {
    if (!soundOn) return;
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type; oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(.05, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
      oscillator.connect(gain); gain.connect(audioContext.destination);
      oscillator.start(); oscillator.stop(audioContext.currentTime + duration);
    } catch (_) { /* Sound is optional. */ }
  }

  function update(dt) {
    clouds.forEach(cloud => {
      cloud.x -= cloud.v * dt;
      if (cloud.x < -90) cloud.x = WORLD_W + 90;
    });
    particles.forEach(particle => {
      particle.x += particle.vx * dt; particle.y += particle.vy * dt;
      particle.vy += 260 * dt; particle.life -= dt;
    });
    particles = particles.filter(particle => particle.life > 0);
    if (state === 'over') {
      gameOverElapsed += dt;
      cagdasX = Math.max(Math.max(49, player.x + 35), cagdasX - 760 * dt);
      if (gameOverElapsed >= 1.8 && !gameOverOverlayShown) {
        gameOverOverlayShown = true;
        overlay.classList.remove('hidden');
      }
      return;
    }
    if (state !== 'playing') return;

    elapsed += dt;
    const blend = getSeasonBlend();
    const seasonIndex = blend.amount < .5 ? blend.index : blend.nextIndex;
    if (seasonIndex !== currentSeason) {
      currentSeason = seasonIndex;
      seasonIcon.textContent = seasons[currentSeason].icon;
      seasonName.textContent = seasons[currentSeason].name;
    }
    speed = Math.min(650, 300 + elapsed * 5.2);
    distance += speed * dt;
    groundOffset += speed * dt;
    nextBoxAt -= speed * dt;
    player.run += dt * speed / 24;
    hitCooldown = Math.max(0, hitCooldown - dt);
    if (hitCooldown === 0 && player.x < PLAYER_HOME_X) player.x = Math.min(PLAYER_HOME_X, player.x + 25 * dt);

    const previousBottom = player.y + player.h;
    player.crouching = crouchHeld;
    const gravity = crouchHeld ? GRAVITY * 1.55 : GRAVITY;
    player.vy += gravity * dt;
    player.y += player.vy * dt;

    boxes.forEach(box => { box.x -= speed * dt; });
    coins.forEach(coin => { coin.x -= speed * dt; });
    blasts.forEach(blast => { blast.life -= dt; });
    blasts = blasts.filter(blast => blast.life > 0);
    boxes = boxes.filter(box => box.x + box.w > -20);
    coins = coins.filter(coin => coin.x > -20);

    const landed = landOnBoxes(previousBottom);
    if (!landed && player.y + player.h >= FLOOR && player.vy >= 0) {
      player.y = FLOOR - player.h;
      player.vy = 0;
      player.onGround = true;
      player.jumpsLeft = 2;
    } else if (!landed) player.onGround = false;

    const sideHit = hitCooldown === 0 && boxes.find(box => {
      const top = FLOOR - box.h;
      const horizontal = player.x + player.w - 5 > box.x && player.x + 5 < box.x + box.w;
      const vertical = player.y + player.h > top + 8 && player.y < FLOOR - 2;
      return horizontal && vertical && !box.bumped;
    });
    if (sideHit) {
      sideHit.bumped = true;
      hitCooldown = .55;
      player.x -= 54;
      player.vy = -175;
      player.onGround = false;
      player.jumpsLeft = Math.max(1, player.jumpsLeft);
      makeBurst(player.x + player.w, player.y + 22, '#fff0a8');
      playTone(210, .09, 'triangle');
    }

    collectCoins();
    score = Math.max(score, Math.floor(distance / 8));
    scoreLabel.textContent = pad(score, 4);
    fillCourse();
    if (player.x + player.w < 2 || player.y > WORLD_H + 30) endGame();
  }

  function loop(time) {
    const dt = Math.min((time - (lastTime || time)) / 1000, .04);
    lastTime = time;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  playButton.addEventListener('click', startGame);
  buyButton.addEventListener('click', buyWeapon);
  weaponButton.addEventListener('click', fireWeapon);
  frame.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    if (state === 'playing') jump();
  });
  window.addEventListener('keydown', event => {
    if (event.code === 'ArrowDown' || event.code === 'KeyS') {
      event.preventDefault(); crouchHeld = true;
      } else if (event.code === 'KeyF' || event.code === 'KeyX' || event.code === 'KeyZ') {
      event.preventDefault(); if (!event.repeat) fireWeapon();
    } else if (event.code === 'Space' || event.code === 'ArrowUp' || event.code === 'KeyW') {
      event.preventDefault();
      if (state === 'playing') { if (!event.repeat) jump(); }
      else if ((event.code === 'Space' || event.code === 'ArrowUp') && (state === 'ready' || gameOverOverlayShown)) startGame();
    }
  });
  window.addEventListener('keyup', event => {
    if (event.code === 'ArrowDown' || event.code === 'KeyS') crouchHeld = false;
  });
  window.addEventListener('blur', () => { crouchHeld = false; });
  touchJump.addEventListener('pointerdown', event => { event.preventDefault(); jump(); });
  touchCrouch.addEventListener('pointerdown', event => {
    event.preventDefault(); crouchHeld = true;
    try { touchCrouch.setPointerCapture(event.pointerId); } catch (_) { /* Optional browser feature. */ }
  });
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(name => touchCrouch.addEventListener(name, () => { crouchHeld = false; }));
  soundChip.addEventListener('click', () => {
    soundOn = !soundOn;
    soundChip.classList.toggle('on', soundOn);
    soundChip.setAttribute('aria-label', soundOn ? 'Ses açık' : 'Ses kapalı');
    soundChip.querySelector('span').textContent = soundOn ? 'SES AÇIK' : 'SESSİZ';
    if (soundOn) playTone(720, .1, 'sine');
  });

  window.addEventListener('resize', resize);
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(frame);
  resize();
  resetCourse();
  requestAnimationFrame(loop);
})();
