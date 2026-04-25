const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const WORLD = { width: 3200, height: 540 };
const GRAVITY = 1820;

const keys = Object.create(null);
window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') {
    e.preventDefault();
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const intersects = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const level = {
  platforms: [
    { x: 0, y: 500, w: 460, h: 40 },
    { x: 500, y: 460, w: 220, h: 30 },
    { x: 760, y: 420, w: 220, h: 30 },
    { x: 1020, y: 470, w: 320, h: 30 },
    { x: 1400, y: 440, w: 250, h: 30 },
    { x: 1700, y: 390, w: 220, h: 30 },
    { x: 1960, y: 350, w: 220, h: 30 },
    { x: 2240, y: 500, w: 450, h: 40 },
    { x: 2740, y: 470, w: 460, h: 40 }
  ],
  hazards: [
    { x: 1160, y: 495, w: 100, h: 5 },
    { x: 2140, y: 495, w: 90, h: 5 }
  ],
  bonfires: [
    { x: 110, y: 462, lit: true },
    { x: 2300, y: 462, lit: false }
  ]
};

const player = {
  x: 80,
  y: 420,
  w: 30,
  h: 48,
  vx: 0,
  vy: 0,
  facing: 1,
  grounded: false,
  speed: 280,
  jumpPower: 680,
  hp: 120,
  maxHp: 120,
  stamina: 100,
  maxStamina: 100,
  estus: 3,
  poise: 100,
  maxPoise: 100,
  invuln: 0,
  dashTimer: 0,
  attackTimer: 0,
  attackCooldown: 0,
  healTimer: 0,
  poiseBrokenTimer: 0,
  hurtTimer: 0,
  dead: false,
  respawn: { x: 110, y: 462 }
};

const enemyTemplates = {
  hollow: {
    w: 34,
    h: 46,
    hp: 50,
    speed: 90,
    range: 50,
    damage: 14,
    windup: 0.45,
    recover: 0.6,
    poiseDamage: 24,
    color: '#8a3a3a'
  },
  knight: {
    w: 45,
    h: 58,
    hp: 210,
    speed: 70,
    range: 64,
    damage: 24,
    windup: 0.65,
    recover: 0.85,
    poiseDamage: 36,
    color: '#6f2f8f'
  }
};

function createEnemy(type, x, y, patrol = 130) {
  const t = enemyTemplates[type];
  return {
    type,
    x,
    y,
    w: t.w,
    h: t.h,
    vx: t.speed,
    dir: 1,
    hp: t.hp,
    maxHp: t.hp,
    alive: true,
    patrolMin: x - patrol,
    patrolMax: x + patrol,
    state: 'patrol',
    stateTimer: 0,
    contactCooldown: 0,
    flashTimer: 0,
    ...t
  };
}

const enemies = [
  createEnemy('hollow', 610, 414),
  createEnemy('hollow', 1510, 394),
  createEnemy('hollow', 2440, 454, 80),
  createEnemy('knight', 2900, 412, 160)
];

let cameraX = 0;
let message = 'Enciende hogueras y vence al caballero final.';

function resolveStaticCollision(body, dt) {
  body.grounded = false;
  for (const platform of level.platforms) {
    if (!intersects(body, platform)) {
      continue;
    }

    const prevX = body.x - body.vx * dt;
    const prevY = body.y - body.vy * dt;
    const fromTop = prevY + body.h <= platform.y;
    const fromBottom = prevY >= platform.y + platform.h;
    const fromLeft = prevX + body.w <= platform.x;
    const fromRight = prevX >= platform.x + platform.w;

    if (fromTop) {
      body.y = platform.y - body.h;
      body.vy = 0;
      body.grounded = true;
    } else if (fromBottom) {
      body.y = platform.y + platform.h;
      body.vy = 20;
    } else if (fromLeft) {
      body.x = platform.x - body.w;
      body.vx = 0;
    } else if (fromRight) {
      body.x = platform.x + platform.w;
      body.vx = 0;
    }
  }
}

function hitPlayer(amount, poiseDamage, knockbackDir) {
  if (player.invuln > 0 || player.dead) {
    return;
  }

  player.hp -= amount;
  player.poise -= poiseDamage;
  player.hurtTimer = 0.25;
  player.invuln = 0.6;

  if (player.poise <= 0) {
    player.poise = 0;
    player.poiseBrokenTimer = 1;
    player.vx = -knockbackDir * 360;
    player.vy = -220;
    message = 'Poise roto: quedaste vulnerable.';
  } else {
    player.vx = -knockbackDir * 220;
    player.vy = -180;
    message = 'Recibiste daño.';
  }

  if (player.hp <= 0) {
    player.dead = true;
    message = 'Has muerto...';
    setTimeout(respawnPlayer, 900);
  }
}

function respawnPlayer() {
  player.dead = false;
  player.hp = player.maxHp;
  player.stamina = 60;
  player.poise = player.maxPoise;
  player.invuln = 1;
  player.x = player.respawn.x;
  player.y = player.respawn.y;
  player.vx = 0;
  player.vy = 0;
  message = 'Renaciste en la hoguera.';
}

function useEstus() {
  if (player.healTimer > 0 || player.estus <= 0 || player.dead) {
    return;
  }
  if (player.stamina < 14) {
    message = 'No hay stamina para beber Estus.';
    return;
  }

  player.estus -= 1;
  player.healTimer = 0.65;
  player.stamina -= 14;
  message = 'Bebiendo Estus...';
}

function doAttack() {
  if (player.attackCooldown > 0 || player.stamina < 16 || player.healTimer > 0 || player.dead) {
    return;
  }

  player.attackTimer = 0.16;
  player.attackCooldown = 0.3;
  player.stamina -= 16;

  const swing = {
    x: player.facing === 1 ? player.x + player.w : player.x - 44,
    y: player.y + 8,
    w: 44,
    h: 30
  };

  let connected = false;
  for (const enemy of enemies) {
    if (!enemy.alive) {
      continue;
    }
    if (intersects(swing, enemy)) {
      enemy.hp -= 26;
      enemy.flashTimer = 0.12;
      enemy.vx += player.facing * 160;
      connected = true;
      if (enemy.hp <= 0) {
        enemy.alive = false;
        message = enemy.type === 'knight' ? '¡Caballero derrotado!' : 'Enemigo abatido.';
      }
    }
  }

  if (!connected) {
    message = 'Golpe al aire.';
  }
}

function doDash() {
  if (player.dashTimer > 0 || player.stamina < 24 || player.dead || player.healTimer > 0) {
    return;
  }

  player.dashTimer = 0.14;
  player.invuln = Math.max(player.invuln, 0.22);
  player.stamina -= 24;
  player.vx = player.facing * 700;
  player.vy = -15;
  message = 'Dash evasivo.';
}

function handleInput(dt) {
  const left = keys.a;
  const right = keys.d;
  const jump = keys.w || keys[' '];

  if (keys.j) {
    doAttack();
    keys.j = false;
  }

  if (keys.k) {
    doDash();
    keys.k = false;
  }

  if (keys.l) {
    useEstus();
    keys.l = false;
  }

  if (keys.r) {
    window.location.reload();
  }

  if (player.poiseBrokenTimer > 0 || player.healTimer > 0) {
    return;
  }

  if (player.dashTimer <= 0) {
    if (left) {
      player.vx -= player.speed * dt * 6;
      player.facing = -1;
    }
    if (right) {
      player.vx += player.speed * dt * 6;
      player.facing = 1;
    }
    if (!left && !right) {
      player.vx *= 0.82;
    }
  }

  if (jump && player.grounded) {
    player.vy = -player.jumpPower;
    player.grounded = false;
  }
}

function updatePlayer(dt) {
  if (player.dead) {
    return;
  }

  player.invuln = Math.max(0, player.invuln - dt);
  player.dashTimer = Math.max(0, player.dashTimer - dt);
  player.attackTimer = Math.max(0, player.attackTimer - dt);
  player.attackCooldown = Math.max(0, player.attackCooldown - dt);
  player.healTimer = Math.max(0, player.healTimer - dt);
  player.poiseBrokenTimer = Math.max(0, player.poiseBrokenTimer - dt);
  player.hurtTimer = Math.max(0, player.hurtTimer - dt);

  if (player.healTimer > 0 && player.healTimer < 0.05) {
    player.hp = clamp(player.hp + 45, 0, player.maxHp);
    player.poise = clamp(player.poise + 30, 0, player.maxPoise);
    message = 'Estus recuperó salud.';
  }

  handleInput(dt);

  if (player.dashTimer <= 0) {
    player.vy += GRAVITY * dt;
    player.vx = clamp(player.vx, -370, 370);
  } else {
    player.vx = player.facing * 620;
  }

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  resolveStaticCollision(player, dt);

  player.x = clamp(player.x, 0, WORLD.width - player.w);
  if (player.y > WORLD.height + 120) {
    hitPlayer(999, 999, player.facing);
  }

  const regenFactor = player.grounded && Math.abs(player.vx) < 18 ? 1.35 : 1;
  if (player.attackTimer <= 0 && player.dashTimer <= 0 && player.healTimer <= 0) {
    player.stamina = clamp(player.stamina + 26 * regenFactor * dt, 0, player.maxStamina);
  }

  const poiseRegen = player.poiseBrokenTimer > 0 ? 6 : 14;
  player.poise = clamp(player.poise + poiseRegen * dt, 0, player.maxPoise);

  for (const fire of level.bonfires) {
    const near = Math.abs(player.x + player.w * 0.5 - fire.x) < 50 && Math.abs(player.y + player.h - fire.y) < 54;
    if (near) {
      fire.lit = true;
      player.respawn = { x: fire.x, y: fire.y };
    }
  }

  for (const hazard of level.hazards) {
    if (intersects(player, hazard)) {
      hitPlayer(28, 24, player.facing);
    }
  }
}

function updateEnemy(enemy, dt) {
  if (!enemy.alive) {
    return;
  }

  enemy.flashTimer = Math.max(0, enemy.flashTimer - dt);
  enemy.contactCooldown = Math.max(0, enemy.contactCooldown - dt);
  enemy.stateTimer = Math.max(0, enemy.stateTimer - dt);

  const dx = (player.x + player.w * 0.5) - (enemy.x + enemy.w * 0.5);
  const dy = Math.abs(player.y - enemy.y);
  const inAggro = Math.abs(dx) < 260 && dy < 90;

  if (enemy.state === 'patrol') {
    enemy.x += enemy.vx * dt;
    if (enemy.x < enemy.patrolMin) {
      enemy.x = enemy.patrolMin;
      enemy.vx = Math.abs(enemy.speed);
      enemy.dir = 1;
    }
    if (enemy.x > enemy.patrolMax) {
      enemy.x = enemy.patrolMax;
      enemy.vx = -Math.abs(enemy.speed);
      enemy.dir = -1;
    }

    if (inAggro) {
      enemy.state = 'chase';
      enemy.stateTimer = 0.2;
    }
  } else if (enemy.state === 'chase') {
    enemy.dir = Math.sign(dx) || enemy.dir;
    enemy.vx = enemy.dir * enemy.speed;
    enemy.x += enemy.vx * dt;

    if (Math.abs(dx) <= enemy.range) {
      enemy.state = 'windup';
      enemy.stateTimer = enemy.windup;
    } else if (!inAggro && enemy.stateTimer <= 0) {
      enemy.state = 'patrol';
      enemy.vx = enemy.dir * enemy.speed;
    }
  } else if (enemy.state === 'windup') {
    enemy.vx = 0;
    if (enemy.stateTimer <= 0) {
      enemy.state = 'attack';
      enemy.stateTimer = 0.12;
    }
  } else if (enemy.state === 'attack') {
    const attackBox = {
      x: enemy.dir === 1 ? enemy.x + enemy.w : enemy.x - enemy.range,
      y: enemy.y + 8,
      w: enemy.range,
      h: enemy.h - 8
    };
    if (enemy.contactCooldown <= 0 && intersects(attackBox, player)) {
      hitPlayer(enemy.damage, enemy.poiseDamage, enemy.dir);
      enemy.contactCooldown = 0.75;
    }
    if (enemy.stateTimer <= 0) {
      enemy.state = 'recover';
      enemy.stateTimer = enemy.recover;
    }
  } else if (enemy.state === 'recover') {
    enemy.vx = 0;
    if (enemy.stateTimer <= 0) {
      enemy.state = 'chase';
      enemy.stateTimer = 0.2;
    }
  }

  enemy.y += GRAVITY * dt * 0.04;
  for (const platform of level.platforms) {
    const overPlatform = enemy.x + enemy.w > platform.x && enemy.x < platform.x + platform.w;
    if (overPlatform && enemy.y + enemy.h > platform.y && enemy.y + enemy.h < platform.y + 32) {
      enemy.y = platform.y - enemy.h;
    }
  }

  if (intersects(enemy, player) && enemy.contactCooldown <= 0 && enemy.state !== 'attack') {
    hitPlayer(10, 14, Math.sign(enemy.x - player.x) || 1);
    enemy.contactCooldown = 0.7;
  }
}

function update(dt) {
  updatePlayer(dt);
  enemies.forEach((enemy) => updateEnemy(enemy, dt));

  if (player.x > WORLD.width - 120 && enemies.some((enemy) => enemy.type === 'knight' && enemy.alive)) {
    message = 'El caballero custodia la salida.';
  }

  if (player.x > WORLD.width - 100 && !enemies.some((enemy) => enemy.type === 'knight' && enemy.alive)) {
    message = 'Victoria: sobreviviste al sendero.';
  }

  cameraX = clamp(player.x - canvas.width * 0.4, 0, WORLD.width - canvas.width);
}

function drawBar(x, y, width, height, ratio, label, color) {
  ctx.fillStyle = '#151515';
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, width * clamp(ratio, 0, 1), height);
  ctx.strokeStyle = '#000';
  ctx.strokeRect(x, y, width, height);
  ctx.fillStyle = '#ddd';
  ctx.font = '12px system-ui';
  ctx.fillText(label, x + 6, y + height - 5);
}

function drawWorld() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#181820';
  for (let i = 0; i < 16; i += 1) {
    const x = (i * 280 - cameraX * 0.24) % (canvas.width + 280);
    const y = 260 + (i % 4) * 26;
    ctx.fillRect(x, y, 180, 180);
  }

  ctx.save();
  ctx.translate(-cameraX, 0);

  for (const platform of level.platforms) {
    ctx.fillStyle = '#2d2d34';
    ctx.fillRect(platform.x, platform.y, platform.w, platform.h);
    ctx.fillStyle = '#3a3a44';
    ctx.fillRect(platform.x, platform.y, platform.w, 6);
  }

  for (const hazard of level.hazards) {
    ctx.fillStyle = '#7a2020';
    ctx.fillRect(hazard.x, hazard.y, hazard.w, hazard.h);
    for (let x = hazard.x; x < hazard.x + hazard.w; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, hazard.y);
      ctx.lineTo(x + 5, hazard.y - 12);
      ctx.lineTo(x + 10, hazard.y);
      ctx.fill();
    }
  }

  for (const fire of level.bonfires) {
    ctx.fillStyle = '#4a3b2a';
    ctx.fillRect(fire.x - 8, fire.y - 16, 16, 16);
    ctx.fillStyle = fire.lit ? '#ff9b42' : '#666';
    ctx.beginPath();
    ctx.arc(fire.x, fire.y - 20, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const enemy of enemies) {
    if (!enemy.alive) {
      continue;
    }

    const color = enemy.flashTimer > 0 ? '#ffaaaa' : enemy.color;
    ctx.fillStyle = color;
    ctx.fillRect(enemy.x, enemy.y, enemy.w, enemy.h);

    if (enemy.state === 'windup') {
      ctx.fillStyle = '#ffd34d';
      ctx.fillRect(enemy.x, enemy.y - 10, enemy.w, 5);
    }

    ctx.fillStyle = '#101010';
    ctx.fillRect(enemy.x, enemy.y - 8, enemy.w, 4);
    ctx.fillStyle = '#d14b4b';
    ctx.fillRect(enemy.x, enemy.y - 8, enemy.w * (enemy.hp / enemy.maxHp), 4);
  }

  const blink = player.invuln > 0 && Math.floor(player.invuln * 24) % 2 === 0;
  ctx.fillStyle = blink ? '#f7f7ff' : player.hurtTimer > 0 ? '#ff7676' : '#6f7cff';
  ctx.fillRect(player.x, player.y, player.w, player.h);

  if (player.attackTimer > 0) {
    const sx = player.facing === 1 ? player.x + player.w : player.x - 44;
    ctx.fillStyle = 'rgba(220,220,255,0.6)';
    ctx.fillRect(sx, player.y + 8, 44, 30);
  }

  if (player.healTimer > 0) {
    ctx.strokeStyle = 'rgba(100,255,170,0.8)';
    ctx.beginPath();
    ctx.arc(player.x + player.w / 2, player.y + player.h / 2, 26, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();

  drawBar(20, 18, 300, 18, player.hp / player.maxHp, `HP ${Math.ceil(player.hp)}/${player.maxHp}`, '#e24a4a');
  drawBar(20, 42, 300, 14, player.stamina / player.maxStamina, `ST ${Math.ceil(player.stamina)}/${player.maxStamina}`, '#6df58b');
  drawBar(20, 62, 300, 12, player.poise / player.maxPoise, `POISE ${Math.ceil(player.poise)}/${player.maxPoise}`, '#7ac7ff');

  ctx.fillStyle = '#ddd';
  ctx.font = '14px system-ui';
  ctx.fillText(`Estus: ${player.estus} (tecla L)`, 20, 92);
  ctx.fillStyle = '#b6b6c2';
  ctx.fillText(message, 20, 112);
}

let previous = performance.now();
function loop(now) {
  const dt = Math.min((now - previous) / 1000, 1 / 30);
  previous = now;

  update(dt);
  drawWorld();
  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
