// =====================================================================
// JUGADOR
// =====================================================================
// El personaje NO usa LiquidFun: tiene su propia física simple contra
// la grilla de celdas (más fácil de controlar que un cuerpo de Box2D).
//   - Gravedad + propulsor (W / espacio) para "volar" por la cueva.
//   - Colisión: antes de moverse revisa si su rectángulo tocaría
//     alguna celda sólida (terrain.getCell). Se mueve de a pasos de
//     3 px por eje para no atravesar paredes finas.
//
// Dibujo: sprite del astronauta (mira hacia el cursor) + arma que rota
// apuntando al cursor. Vida, daño, regeneración y muerte.
// =====================================================================

import { Container, Sprite, Graphics } from 'pixi.js';
import { CELL_SIZE, MATERIAL } from '../terrain/config.js';
import { TEX, getWeaponTexture } from '../game/sprites.js';
import { sound } from '../audio/sound.js';
import { vfx, getAnim } from '../game/vfx.js';

// Dónde se agarra el arma (relativo al centro del colisionador)
const HAND_X = 4;
const HAND_Y = 1;

// Punto de giro del arma dentro de su textura (empuñadura)
const WEAPON_ANCHOR_X = 0.36;
const WEAPON_ANCHOR_Y = 0.62;

import {
  AppState,
  onAppStateChange
} from '../core/appState.js';

import {
  canHandleKeyboard
} from '../core/input/KeyboardPolicy.js';

const MOVEMENT_KEYS = new Set([
  'w', 'a', 's', 'd', ' ',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright'
]);

export class Player {
  constructor(x, y, terrain) {
    this.terrain = terrain;
    this.spawnX = x;
    this.spawnY = y;

    // Tamaño del rectángulo de colisión (px)
    this.width = 14;
    this.height = 30;

    this.speed = 180;        // velocidad horizontal
    this.gravity = 650;      // aceleración hacia abajo
    this.hoverForce = 1050;  // empuje hacia arriba del propulsor
    this.maxFallSpeed = 450;
    this.maxRiseSpeed = 180;

    this.maxHp = 100;

    // Teclas apretadas en este momento
    this.keys = new Set();

    // Hacia dónde apunta (coordenadas del mundo)
    this.aimX = x + 100;
    this.aimY = y;
    this.aimAngle = 0;
    this.facing = 1;

    this.buildGraphics();
    this.respawn(x, y);

    this.inputAbortController = new AbortController();

    this.bindInput();

    this.unsubscribeInputState = onAppStateChange(
      state => {
        if (state !== AppState.PLAYING) {
          this.keys.clear();
        }
      }
    );
  }

  // ---------------------------------------------------------------
  // INPUT
  // ---------------------------------------------------------------

  bindInput() {

    const options = {
      signal: this.inputAbortController.signal
    };

    window.addEventListener('keydown', event => {

      const key = event.key.toLowerCase();

      if (!MOVEMENT_KEYS.has(key)) return;

      if (!canHandleKeyboard(event, {
        allowRepeat: true
      })) return;

      event.preventDefault();

      this.keys.add(key);

    }, options);

    window.addEventListener('keyup', event => {

      this.keys.delete(event.key.toLowerCase());

    }, options);

    window.addEventListener('blur', () => {

      this.keys.clear();

    }, options);
  }

  destroyInput() {

    this.inputAbortController.abort();

    this.unsubscribeInputState?.();

    this.unsubscribeInputState = null;

    this.keys.clear();
  }


  buildGraphics() {
    this.graphic = new Container();

    // Llama del propulsor (detrás del cuerpo): animación pixelfx con
    // humo y chispas; si las animaciones están apagadas, un triángulo
    this.jet = new Sprite();
    this.jet.visible = false;
    this.jetTime = 0;
    this.graphic.addChild(this.jet);

    this.flame = new Graphics();
    this.graphic.addChild(this.flame);

    this.body = new Sprite(TEX.player_side_a);
    this.body.anchor.set(0.5, 1);
    this.graphic.addChild(this.body);

    this.weapon = new Sprite(TEX.weapon);
    this.weapon.anchor.set(WEAPON_ANCHOR_X, WEAPON_ANCHOR_Y);
    this.graphic.addChild(this.weapon);

    // Fogonazo en la boca del arma
    this.muzzle = new Graphics();
    this.graphic.addChild(this.muzzle);

    this.walkFrames = [TEX.player_walk1, TEX.player_side_a, TEX.player_walk2, TEX.player_side_a];
  }

  respawn(x = this.spawnX, y = this.spawnY) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.hp = this.maxHp;
    this.dead = false;
    this.hurtTimer = 0;
    this.invuln = 1.5;
    this.sinceDamage = 10;
    this.walkTime = 0;
    this.stepTime = 0;
    this.grounded = false;
    this.hovering = false;
    this.flash = 0;
    this.healFlash = 0;
    this.graphic.visible = true;
    this.graphic.alpha = 1;
    this.graphic.rotation = 0;
  }

  // Elemento cargado en el arma: el tanque toma su color
  setWeaponColor(color) {
    this.weapon.texture = getWeaponTexture(color);
  }

  aimAt(x, y) {
    this.aimX = x;
    this.aimY = y;
  }

  // Punto de giro del arma en el mundo
  get handX() {
    return this.x + HAND_X * this.facing;
  }

  get handY() {
    return this.y + HAND_Y;
  }

  // Boca del arma (de dónde salen los disparos), en el mundo
  get muzzleX() {
    return this.handX + Math.cos(this.aimAngle) * 17;
  }

  get muzzleY() {
    return this.handY + Math.sin(this.aimAngle) * 17 - 2;
  }

  // ---------------------------------------------------------------
  // VIDA
  // ---------------------------------------------------------------

  // amount: puntos de vida. continuous: daño por segundo (lava,
  // ácido...) que no dispara el sonido en cada frame.
  damage(amount, { continuous = false } = {}) {
    if (this.dead || amount <= 0) return;
    if (!continuous && this.invuln > 0) return;

    this.hp = Math.max(0, this.hp - amount);
    this.sinceDamage = 0;
    this.flash = 0.15;
    this.hurtTimer = Math.min(1, this.hurtTimer + (continuous ? amount * 0.02 : 0.5));

    if (!continuous) {
      this.invuln = 0.35;
      sound.play('player_hurt');
    } else {
      sound.play('player_hurt', { volume: 0.5 });
    }

    if (this.hp <= 0) {
      this.dead = true;
      sound.play('player_death');
    }
  }

  // Curar (botiquines)
  heal(amount) {
    if (this.dead || amount <= 0) return;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    this.healFlash = 0.6;
    this.hurtTimer = 0;
  }

  // ---------------------------------------------------------------
  // COLISIONES
  // ---------------------------------------------------------------

  // ¿Hay terreno sólido en este punto (px)?
  isSolidAt(x, y) {
    const cellX = Math.floor(x / CELL_SIZE);
    const cellY = Math.floor(y / CELL_SIZE);

    return this.terrain.getCell(cellX, cellY) !== MATERIAL.EMPTY;
  }

  // ¿El rectángulo del jugador, centrado en (x, y), toca alguna celda
  // sólida? Recorre todas las celdas que cubre el rectángulo.
  collidesAt(x, y) {
    const halfW = this.width / 2;
    const halfH = this.height / 2;
    const epsilon = 0.01;

    const left = Math.floor((x - halfW) / CELL_SIZE);
    const right = Math.floor((x + halfW - epsilon) / CELL_SIZE);
    const top = Math.floor((y - halfH) / CELL_SIZE);
    const bottom = Math.floor((y + halfH - epsilon) / CELL_SIZE);

    for (let cellY = top; cellY <= bottom; cellY++) {
      for (let cellX = left; cellX <= right; cellX++) {
        if (this.terrain.getCell(cellX, cellY) !== MATERIAL.EMPTY) {
          return true;
        }
      }
    }

    return false;
  }

  // Moverse `amount` px en un eje, de a pasitos de 3 px. Si un paso
  // choca, se frena en ese eje y se queda en la última posición libre.
  moveAxis(amount, axis) {
    const steps = Math.ceil(Math.abs(amount) / 3);
    if (steps === 0) return false;

    const step = amount / steps;

    for (let i = 0; i < steps; i++) {
      const nextX = axis === 'x' ? this.x + step : this.x;
      const nextY = axis === 'y' ? this.y + step : this.y;

      if (this.collidesAt(nextX, nextY)) {
        if (axis === 'x') this.vx = 0;
        else this.vy = 0;
        return true;
      }

      this.x = nextX;
      this.y = nextY;
    }

    return false;
  }

  // Si el terreno aparece encima del jugador (celdas colocadas, roca
  // que se solidifica) lo empuja hacia el lugar libre más cercano.
  unstuck() {
    if (!this.collidesAt(this.x, this.y)) return;

    for (let r = CELL_SIZE; r <= CELL_SIZE * 6; r += CELL_SIZE) {
      for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1]]) {
        if (!this.collidesAt(this.x + dx * r, this.y + dy * r)) {
          this.x += dx * r;
          this.y += dy * r;
          return;
        }
      }
    }
  }

  // ---------------------------------------------------------------
  // ACTUALIZACIÓN (una vez por frame desde main.js)
  // ---------------------------------------------------------------

  update(dt) {
    if (this.dead) {
      this.updateDeath(dt);
      return;
    }

    const left = this.keys.has('a') || this.keys.has('arrowleft');
    const right = this.keys.has('d') || this.keys.has('arrowright');
    const hover = this.keys.has('w') ||
                  this.keys.has(' ') ||
                  this.keys.has('arrowup');
    const descend = this.keys.has('s') ||
                    this.keys.has('arrowdown');

    this.vx = (Number(right) - Number(left)) * this.speed;

    this.vy += this.gravity * dt;

    if (hover) {
      this.vy -= this.hoverForce * dt;
    }

    if (descend) {
      this.vy += 400 * dt;
    }

    this.vy = Math.max(
      -this.maxRiseSpeed,
      Math.min(this.vy, this.maxFallSpeed)
    );

    this.unstuck();

    const fallSpeed = this.vy;

    // Mover primero en X y después en Y: así se puede deslizar
    // contra una pared en lugar de quedar trabado
    this.moveAxis(this.vx * dt, 'x');
    const hitY = this.moveAxis(this.vy * dt, 'y');

    const wasGrounded = this.grounded;
    this.grounded = this.collidesAt(this.x, this.y + 1);

    if (this.grounded && !wasGrounded && hitY && fallSpeed > 200) {
      sound.play('land', { volume: Math.min(1, fallSpeed / 450) });
      // Polvo al aterrizar (más grande cuanto más rápido cae)
      vfx.spawn('land', this.x, this.y + this.height / 2, {
        scale: 0.4 + 0.4 * Math.min(1, (fallSpeed - 200) / 250)
      });
    }

    this.hovering = hover;
    sound.loop('jetpack', hover ? 1 : 0);

    // Vida: invulnerabilidad breve y regeneración lenta
    this.invuln = Math.max(0, this.invuln - dt);
    this.flash = Math.max(0, this.flash - dt);
    this.hurtTimer = Math.max(0, this.hurtTimer - dt * 1.5);
    this.sinceDamage += dt;

    if (this.sinceDamage > 4 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 5 * dt);
    }

    if (this.hp < 30) {
      sound.play('low_health', { volume: 0.6 });
    }

    this.updateGraphics(dt);
  }

  updateDeath(dt) {
    sound.loop('jetpack', 0);
    this.graphic.rotation += (this.facing * Math.PI / 2 - this.graphic.rotation) * (1 - Math.exp(-6 * dt));
    this.graphic.alpha = Math.max(0.35, this.graphic.alpha - dt * 0.5);
    this.flame.clear();
    this.muzzle.clear();
    this.jet.visible = false;
  }

  updateGraphics(dt) {
    // Mirar hacia el cursor
    const dx = this.aimX - this.x;
    this.facing = dx < 0 ? -1 : 1;
    this.aimAngle = Math.atan2(this.aimY - this.handY, this.aimX - this.handX);

    // Animación de caminar
    const walking = this.grounded && Math.abs(this.vx) > 1;

    if (walking) {
      // Caminar de espaldas al cursor anima al revés
      const backwards = Math.sign(this.vx) !== this.facing;
      this.walkTime += dt * (backwards ? -1 : 1);
      const frames = this.walkFrames;
      const index = ((Math.floor(this.walkTime * 9) % frames.length) + frames.length) % frames.length;
      this.body.texture = frames[index];

      this.stepTime += dt;
      if (this.stepTime > 0.24) {
        this.stepTime = 0;
        sound.play('step', { volume: 0.7, pitch: 0.8 + Math.random() * 0.4 });
      }
    } else if (!this.grounded) {
      // En el aire: piernas abiertas (paso)
      this.body.texture = TEX.player_walk2;
    } else {
      this.body.texture = TEX.player_side_a;
      this.walkTime = 0;
    }

    this.body.scale.x = this.facing;
    this.body.position.set(0, this.height / 2 + 2);

    // Arma: gira alrededor de la empuñadura; si apunta a la izquierda
    // se espeja en Y para no quedar dada vuelta
    this.weapon.position.set(HAND_X * this.facing, HAND_Y);
    this.weapon.rotation = this.aimAngle;
    this.weapon.scale.y = this.facing;

    // Parpadeo rojo al recibir daño, verde al curarse
    this.healFlash = Math.max(0, this.healFlash - dt);
    const tint = this.flash > 0
      ? 0xff6b6b
      : this.healFlash > 0 && Math.floor(this.healFlash * 12) % 2 === 0 ? 0xb8ffb0 : 0xffffff;
    this.body.tint = tint;
    this.weapon.tint = tint;
    this.graphic.alpha = this.invuln > 0 && this.flash <= 0 && Math.floor(this.invuln * 20) % 2 === 0 ? 0.75 : 1;

    // Llama del propulsor
    this.flame.clear();
    const jetAnim = vfx.enabled ? getAnim('jet') : null;
    this.jet.visible = this.hovering && !!jetAnim;

    if (this.jet.visible) {
      this.jetTime += dt;
      const frame = Math.floor(this.jetTime * jetAnim.fps) % jetAnim.frames;
      this.jet.texture = jetAnim.textures[frame];
      this.jet.anchor.set(jetAnim.anchorX, jetAnim.anchorY);
      this.jet.position.set(-this.facing * 6, this.height / 2 - 7);
      this.jet.scale.set(0.5 * this.facing, 0.5);
    } else if (this.hovering) {
      const fx = -this.facing * 6;
      const fy = this.height / 2 - 6;
      const len = 6 + Math.random() * 6;
      this.flame
        .moveTo(fx - 3, fy)
        .lineTo(fx, fy + len)
        .lineTo(fx + 3, fy)
        .fill({ color: 0xffa640, alpha: 0.9 })
        .moveTo(fx - 1.5, fy)
        .lineTo(fx, fy + len * 0.6)
        .lineTo(fx + 1.5, fy)
        .fill({ color: 0xfff2b0, alpha: 0.95 });
    }

    this.graphic.position.set(
      Math.round(this.x),
      Math.round(this.y)
    );
  }

  // Fogonazo de un frame (lo llama el arma al disparar)
  drawMuzzle(color, size = 1) {
    this.muzzle.clear();
    if (size <= 0) return;
    const mx = this.muzzleX - this.x;
    const my = this.muzzleY - this.y;
    const r = (2.5 + Math.random() * 2) * size;
    this.muzzle
      .circle(mx, my, r + 2)
      .fill({ color, alpha: 0.35 })
      .circle(mx, my, r)
      .fill({ color: 0xffffff, alpha: 0.8 });
  }
}
