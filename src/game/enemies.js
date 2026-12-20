import { translate } from '../i18n/i18n.js';

// =====================================================================
// ENEMIGOS
// =====================================================================
// Criaturas de la cueva que aparecen sin parar (máximo MAX_ENEMIES a la
// vez), buscan al jugador con A* (pathfinding.js), le disparan cuando lo
// ven y lo muerden si lo alcanzan. Hay 3 tipos (ENEMY_TYPES):
//   criatura            la original: escupe ácido
//   escarabajo de ácido lento y duro, bolas de ácido, inmune al ácido
//   levitador celeste   flota, frágil, mantiene distancia, esquirlas de
//                       hielo; no se congela y el fuego le hace el doble
// Desde la consola: game.enemies.spawn(x, y, null, 'beetle' | 'levitator')
//
// REACCIONES A LOS ELEMENTOS
// Cada frame se revisan las partículas de LiquidFun que tocan a cada
// enemigo y, según el elemento (tabla REACTIONS), reciben daño y un
// ESTADO con su efecto visual y de sonido:
//   agua        MOJADO      más lento, lo empuja, apaga el fuego,
//                           se congela 3 veces más rápido
//   lava/metal  QUEMÁNDOSE  mucho daño, corre en pánico, larga fuego real
//   fuego       QUEMÁNDOSE
//   ácido       CORROÍDO    daño continuo, burbujas
//   petróleo    PEGAJOSO    muy lento; si se prende fuego arde el doble
//   arena/ceniza CEGADO     no puede disparar y camina sin rumbo
//   sal         ¡ARDE!      mucho daño (como a una babosa), tiembla
//   vapor       ESCALDADO
//   CO2         ATONTADO    lento y dispara menos
//   hidrógeno   FLOTA       lo levanta
//   frío        CONGELADO   (rayo de frío o partículas heladas) quieto
//                           y recibe +50% de daño
// Además cualquier partícula muy caliente quema y una muy fría enfría.
// =====================================================================

import { Container, Sprite, Graphics, Text } from 'pixi.js';
import { Box2D, METER } from '../physics/world.js';
import { view, spawnParticle, decodeTemp } from '../fluids/particles.js';
import { byId } from '../elements/elements.js';
import { CELL_SIZE } from '../terrain/config.js';
import { TEX } from './sprites.js';
import { findPath, lineOfSight } from './pathfinding.js';
import { sound } from '../audio/sound.js';
import { vfx } from './vfx.js';

// Tope total: la suma de los topes de cada tipo (ENEMY_TYPES[...].max):
// 5 criaturas + 3 escarabajos + 3 levitadores
export const MAX_ENEMIES = 11;
const SPAWN_INTERVAL = 4.5;
const FIRST_SPAWN = 3;

// Colisionador (mitad de ancho / alto)
const HW = 9;
const HH = 11;
const TOUCH = 5;             // margen para contar partículas que lo tocan

const MAX_HP = 100;
const BASE_SPEED = 72;

const SHOOT_RANGE = 340;
const SPIT_SPEED = 300;
const SPIT_GRAVITY = 260;
const SPIT_DAMAGE = 12;
const BITE_DAMAGE = 14;

// ---------------------------------------------------------------------
// TABLA DE REACCIONES
// ---------------------------------------------------------------------
// dps: daño por segundo con contacto pleno (≥ 4 partículas)
// status/dur: estado que aplica y cuánto dura
// push: cuánto lo empuja el chorro

const REACTIONS = {
    water:        { dps: 2,  status: 'wet', dur: 3.5, push: 1 },
    brine:        { dps: 7,  status: 'wet', dur: 3.5, push: 1 },
    lava:         { dps: 45, status: 'burn', dur: 4, push: 0.4 },
    molten_iron:  { dps: 50, status: 'burn', dur: 4, push: 0.5 },
    molten_glass: { dps: 38, status: 'burn', dur: 4, push: 0.4 },
    fire:         { dps: 12, status: 'burn', dur: 3 },
    acid:         { dps: 16, status: 'corrode', dur: 4, push: 0.6 },
    acid_gas:     { dps: 6,  status: 'corrode', dur: 2 },
    oil:          { dps: 0,  status: 'sticky', dur: 6, push: 0.5 },
    sand:         { dps: 4,  status: 'blind', dur: 2.5, push: 0.5 },
    ash:          { dps: 1,  status: 'blind', dur: 3, push: 0.2 },
    smoke:        { dps: 0,  status: 'blind', dur: 1.5 },
    salt:         { dps: 24, status: 'salted', dur: 1.5, push: 0.3 },
    steam:        { dps: 12, status: 'scald', dur: 1.5 },
    co2:          { dps: 0,  status: 'drowsy', dur: 3.5 },
    hydrogen:     { dps: 0,  status: 'float', dur: 3 }
};

// Texto, color y sonido de cada estado
const STATUS_INFO = {
    wet:     { labelKey: 'enemies.status.wet', color: 0x6cc4ff, sound: 'react_wet', tint: 0x9fd0ff },
    burn:    { labelKey: 'enemies.status.burn', color: 0xff8a2a, sound: 'react_burn', tint: 0xffa060 },
    corrode: { labelKey: 'enemies.status.corrode', color: 0xc6ff3d, sound: 'react_corrode', tint: 0xd8ff80 },
    sticky:  { labelKey: 'enemies.status.sticky', color: 0xc09050, sound: 'react_sticky', tint: 0x9a7a50 },
    blind:   { labelKey: 'enemies.status.blind', color: 0xf0dca0, sound: 'react_blind', tint: 0xe8dcb8 },
    salted:  { labelKey: 'enemies.status.salted', color: 0xffffff, sound: 'enemy_screech', tint: 0xffd0d0 },
    scald:   { labelKey: 'enemies.status.scald', color: 0xffc0c0, sound: 'react_burn', tint: 0xffb0b0 },
    drowsy:  { labelKey: 'enemies.status.drowsy', color: 0xb8c4cc, sound: 'react_sticky', tint: 0xc0c8d0 },
    float:   { labelKey: 'enemies.status.float', color: 0xd6f0ff, sound: 'react_float', tint: 0xe0f4ff },
    frozen:  { labelKey: 'enemies.status.frozen', color: 0x9af0ff, sound: 'react_freeze', tint: 0x9ae8ff }
};

const STATUS_NAMES = Object.keys(STATUS_INFO);

// Cuadros de animación (todas miran a la derecha)
const ATTACK_TIMELINE = [
    { tex: 'enemy_atk1', time: 0.16 },
    { tex: 'enemy_atk2', time: 0.14 },
    { tex: 'enemy_atk3', time: 0.2, fire: true },
    { tex: 'enemy_atk4', time: 0.22 }
];

// Proyectiles de los enemigos
//   size: radio (px) para pegarle al jugador y para dibujarlo
//   particles: gotas de ácido reales que deja al chocar con la roca
const SPIT_KINDS = {
    spit: { speed: SPIT_SPEED, gravity: SPIT_GRAVITY, damage: SPIT_DAMAGE, size: 4, mouth: 16, trail: 10,
        particles: 1, splash: 0.35, sound: 'enemy_spit', pitch: 1 },
    acidball: { speed: 250, gravity: 300, damage: 17, size: 6, mouth: 18, trail: 14,
        particles: 6, splash: 0.5, sound: 'enemy_spit', pitch: 0.7 },
    ice: { speed: 430, gravity: 0, damage: 9, size: 4, mouth: 12, trail: 8,
        particles: 0, splash: 0, sound: 'beam_zap', pitch: 1.5 }
};

// ---------------------------------------------------------------------
// TIPOS DE ENEMIGO
// ---------------------------------------------------------------------
//   hp, speed, range (distancia de disparo), bite (daño de mordida)
//   attack     tipo de proyectil: 'spit' | 'acidball' | 'ice'
//   timeline   cuadros del ataque (fire: en ese cuadro sale el proyectil)
//   keepAway   distancia que intenta mantener del jugador (0 = se acerca)
//   float      flota ondulando (dibujo)
//   immune     estados que no le afectan
//   dmg        multiplicador de daño por elemento / estado ('burn')
//   weight     probabilidad relativa de aparecer
//   light      color de su luz
export const ENEMY_TYPES = {
    crawler: {
        name: 'Criatura', hp: MAX_HP, speed: BASE_SPEED, range: SHOOT_RANGE, bite: BITE_DAMAGE,
        attack: 'spit', cooldown: [1.8, 3], timeline: ATTACK_TIMELINE, keepAway: 0,
        frames: { spawn: 'enemy_front', idle: ['enemy_side_b'], walk: ['enemy_walk1', 'enemy_walk2', 'enemy_walk3', 'enemy_walk2'], die: ['enemy_die1', 'enemy_die2'] },
        immune: {}, dmg: {}, weight: 3, max: 5, light: 0x7fff00, spawnColor: 0x9dff2a,
        hurtPitch: 1, deathPitch: 1
    },
    // Escarabajo de ácido: lento y duro, escupe bolas de ácido que dejan
    // ácido real donde caen; el ácido no le hace nada; al morir, charco
    beetle: {
        name: 'Escarabajo de ácido', hp: 150, speed: 52, range: 300, bite: 18,
        attack: 'acidball', cooldown: [2.2, 3.4], keepAway: 0,
        timeline: [
            { tex: 'beetle_side', time: 0.2 },
            { tex: 'beetle_atk1', time: 0.18 },
            { tex: 'beetle_atk2', time: 0.24, fire: true },
            { tex: 'beetle_atk1', time: 0.2 }
        ],
        frames: { spawn: 'beetle_side', idle: ['beetle_side'], walk: ['beetle_walk1', 'beetle_walk2', 'beetle_walk3', 'beetle_walk2'], die: ['beetle_die'] },
        immune: { corrode: true }, dmg: { acid: 0, acid_gas: 0, salt: 1.5 },
        weight: 2, max: 3, light: 0x9dff2a, spawnColor: 0x9dff2a,
        hurtPitch: 0.75, deathPitch: 0.7
    },
    // Levitador celeste: flota, es frágil y rápido, mantiene distancia y
    // dispara esquirlas de hielo. No se congela; el fuego y la lava le
    // hacen el doble. Al morir se hace añicos.
    levitator: {
        name: 'Levitador celeste', hp: 70, speed: 88, range: 400, bite: 8,
        attack: 'ice', cooldown: [1.4, 2.4], keepAway: 190, float: true,
        timeline: [
            { tex: 'lev_atk1', time: 0.28 },
            { tex: 'lev_atk2', time: 0.18, fire: true },
            { tex: 'lev_atk2', time: 0.12 },
            { tex: 'lev_idle3', time: 0.14 }
        ],
        frames: {
            spawn: 'lev_idle1',
            idle: ['lev_idle1', 'lev_idle2', 'lev_idle3', 'lev_idle4', 'lev_idle5', 'lev_idle4', 'lev_idle3', 'lev_idle2'],
            walk: ['lev_move1', 'lev_move2', 'lev_move3', 'lev_move4', 'lev_move5', 'lev_move6', 'lev_move7', 'lev_move8'],
            die: ['lev_die1', 'lev_die2']
        },
        immune: { frozen: true }, dmg: { burn: 2, lava: 2, molten_iron: 2, molten_glass: 2, fire: 2, steam: 1.5, salt: 0.3 },
        weight: 2, max: 3, light: 0x5ce8ff, spawnColor: 0x8af0ff,
        hurtPitch: 1.45, deathPitch: 1.5
    }
};

// Sorteo por peso entre los tipos que todavía no llegaron a su tope
// (alive: cuántos vivos hay de cada tipo). null si están todos llenos.
function pickType(alive = {}) {
    const names = Object.keys(ENEMY_TYPES).filter((n) => (alive[n] ?? 0) < ENEMY_TYPES[n].max);
    if (names.length === 0) return null;
    let total = 0;
    for (const n of names) total += ENEMY_TYPES[n].weight;
    let r = Math.random() * total;
    for (const n of names) {
        r -= ENEMY_TYPES[n].weight;
        if (r < 0) return n;
    }
    return names[0];
}

let nextId = 1;

// =====================================================================

export class EnemyManager {
    constructor({ terrain, player, layer }) {
        this.terrain = terrain;
        this.player = player;

        this.container = new Container();
        this.fxLayer = new Graphics();      // escupitajos
        this.labelLayer = new Container();  // textos flotantes
        layer.addChild(this.container);
        layer.addChild(this.fxLayer);
        layer.addChild(this.labelLayer);

        this.enemies = [];
        this.spits = [];
        this.labels = [];
        this.lights = [];
        this.kills = 0;

        this.spawnTimer = FIRST_SPAWN;
        this.contacts = new Uint16Array(64);
        this.playerContacts = new Uint16Array(64);
    }

    reset() {
        for (const e of this.enemies) e.view.destroy({ children: true });
        for (const l of this.labels) l.text.destroy();
        this.enemies.length = 0;
        this.spits.length = 0;
        this.labels.length = 0;
        this.fxLayer.clear();
        this.kills = 0;
        this.spawnTimer = FIRST_SPAWN;
    }

    get alive() {
        let n = 0;
        for (const e of this.enemies) if (e.state !== 'dead') n++;
        return n;
    }

    // =================================================================
    // COLISIONES DEL ENEMIGO CONTRA EL TERRENO
    // =================================================================

    collidesAt(x, y) {
        const terrain = this.terrain;
        const left = Math.floor((x - HW) / CELL_SIZE);
        const right = Math.floor((x + HW - 0.01) / CELL_SIZE);
        const top = Math.floor((y - HH) / CELL_SIZE);
        const bottom = Math.floor((y + HH - 0.01) / CELL_SIZE);

        for (let cy = top; cy <= bottom; cy++) {
            for (let cx = left; cx <= right; cx++) {
                // -1 (chunk sin cargar) también cuenta como pared
                if (terrain.getLoadedCell(cx, cy) !== 0) return true;
            }
        }

        return false;
    }

    moveAxis(e, amount, axis) {
        const steps = Math.ceil(Math.abs(amount) / 3);
        if (steps === 0) return false;
        const step = amount / steps;

        for (let i = 0; i < steps; i++) {
            const nx = axis === 'x' ? e.x + step : e.x;
            const ny = axis === 'y' ? e.y + step : e.y;
            if (this.collidesAt(nx, ny)) return true;
            e.x = nx;
            e.y = ny;
        }

        return false;
    }

    // ¿Puede ir en línea recta (con su cuerpo entero) hasta (x, y)?
    clearSweep(x0, y0, x1, y1) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const n = Math.ceil(Math.hypot(dx, dy) / 4);
        for (let k = 1; k <= n; k++) {
            const t = k / n;
            if (this.collidesAt(x0 + dx * t, y0 + dy * t)) return false;
        }
        return true;
    }

    unstuck(e) {
        if (!this.collidesAt(e.x, e.y)) return;
        for (let r = CELL_SIZE; r <= CELL_SIZE * 6; r += CELL_SIZE) {
            for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
                if (!this.collidesAt(e.x + dx * r, e.y + dy * r)) {
                    e.x += dx * r;
                    e.y += dy * r;
                    return;
                }
            }
        }
    }

    // =================================================================
    // APARICIÓN
    // =================================================================

    // view: rectángulo visible en coordenadas del mundo
    trySpawn(viewRect) {
        const p = this.player;
        const terrain = this.terrain;

        let fallback = null;
        let pathChecks = 0;

        // Pocos A* por intento para no trabar el frame; si no encuentra
        // lugar, vuelve a probar en el próximo intervalo
        for (let attempt = 0; attempt < 60 && pathChecks < 6; attempt++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 330 + Math.random() * 420;
            const x = p.x + Math.cos(angle) * dist;
            const y = p.y + Math.sin(angle) * dist;

            if (!terrain.isLoadedAt(x - 40, y - 40) || !terrain.isLoadedAt(x + 40, y + 40)) continue;
            // Lugar libre con un poco de margen
            if (this.collidesAt(x, y) || this.collidesAt(x, y - 8) || this.collidesAt(x, y + 8)) continue;

            const offscreen = x < viewRect.x0 - 20 || x > viewRect.x1 + 20 ||
                              y < viewRect.y0 - 20 || y > viewRect.y1 + 20;

            // Con uno en pantalla de reserva alcanza: no gastar más A*
            if (!offscreen && fallback) continue;

            // Tiene que existir un camino hacia el jugador
            pathChecks++;
            const path = findPath(terrain, x, y, p.x, p.y);
            if (!path || path.length === 0) continue;

            if (offscreen) {
                this.spawn(x, y, path);
                return true;
            }

            if (!fallback) fallback = { x, y, path };
        }

        if (fallback) {
            this.spawn(fallback.x, fallback.y, fallback.path);
            return true;
        }

        // No encontró lugar: reintentar pronto
        this.spawnTimer = 0.5;
        return false;
    }

    // Vivos de cada tipo ({ crawler: 2, beetle: 1, ... })
    aliveByType() {
        const out = {};
        for (const e of this.enemies) if (e.state !== 'dead') out[e.typeName] = (out[e.typeName] ?? 0) + 1;
        return out;
    }

    spawn(x, y, path = null, typeName = pickType(this.aliveByType()) ?? 'crawler') {
        const T = ENEMY_TYPES[typeName] ?? ENEMY_TYPES.crawler;
        const root = new Container();
        const fx = new Graphics();
        const sprite = new Sprite(TEX[T.frames.spawn] ?? TEX.enemy_front);
        sprite.anchor.set(0.5, 1);
        sprite.position.set(0, HH + 1);
        const bar = new Graphics();

        root.addChild(sprite);
        root.addChild(fx);
        root.addChild(bar);
        this.container.addChild(root);

        const e = {
            id: nextId++,
            type: T,
            typeName,
            x, y,
            vx: 0, vy: 0,
            kvx: 0, kvy: 0,
            hp: T.hp,
            maxHp: T.hp,
            bobPhase: Math.random() * 6.28,
            state: 'spawn',
            stateTime: 0,
            facing: Math.random() < 0.5 ? -1 : 1,
            animTime: 0,
            attackStep: 0,
            attackCooldown: 1.5 + Math.random(),
            biteCooldown: 0,
            path: path ?? [],
            pathIndex: 0,
            pathTimer: Math.random() * 0.4,
            wanderX: 0, wanderY: 0, wanderTimer: 0,
            growlTimer: 3 + Math.random() * 4,
            flash: 0,
            chill: 0,
            status: Object.fromEntries(STATUS_NAMES.map((n) => [n, 0])),
            fireTimer: 0,
            bubbleTime: 0,
            deathTime: 0,
            view: root, sprite, fx, bar
        };

        this.smoothPath(e);
        this.enemies.push(e);
        vfx.spawn('poof', x, y + HH, { scale: 0.75, flip: Math.random() < 0.5 });
        sound.play('enemy_spawn', { x, y, pitch: 0.85 + Math.random() * 0.3 });
        return e;
    }

    // =================================================================
    // DAÑO Y ESTADOS
    // =================================================================

    hurt(e, amount, { silent = false } = {}) {
        if (e.state === 'dead' || amount <= 0) return;

        if (e.status.frozen > 0) amount *= 1.5;

        e.hp -= amount;

        if (!silent) {
            e.flash = Math.max(e.flash, 0.08);
            sound.play('enemy_hurt', { x: e.x, y: e.y, channel: e.id, pitch: (0.9 + Math.random() * 0.25) * e.type.hurtPitch });
        }

        if (e.hp <= 0) this.kill(e);
    }

    kill(e) {
        e.hp = 0;
        e.state = 'dead';
        e.stateTime = 0;
        e.deathTime = 0;
        this.kills++;

        for (const n of STATUS_NAMES) e.status[n] = 0;
        e.fx.clear();
        e.bar.clear();

        sound.play('enemy_death', { x: e.x, y: e.y, pitch: (0.85 + Math.random() * 0.3) * e.type.deathPitch });
        vfx.hitStop(0.05);
        e.flash = 0.12;

        if (e.typeName === 'levitator') {
            // Se hace añicos: esquirlas celestes, sin charco
            this.label(e, '✖', 0x8af0ff);
            sound.play('break_crystal', { x: e.x, y: e.y, pitch: 1.1 });
            sound.play('break_ice', { x: e.x, y: e.y, pitch: 1.2 });
            for (let k = 0; k < 3; k++) {
                vfx.spawn('spark', e.x, e.y, { rotation: Math.random() * Math.PI * 2, scale: 0.8, tint: 0x8af0ff, light: false });
            }
            return;
        }

        // Revienta en una nube verde y deja un charco que burbujea.
        // Hit-stop corto: el golpe final se siente.
        this.label(e, '✖', 0xb6ff3a);
        vfx.spawn('poof', e.x, e.y + HH, { scale: 0.85, flip: e.facing < 0 });
        vfx.spawn('acid', e.x, e.y + HH, { scale: e.typeName === 'beetle' ? 0.8 : 0.55, flip: Math.random() < 0.5 });

        // Charco de baba ácida (el escarabajo deja uno más grande)
        const puddle = e.typeName === 'beetle' ? 10 : 4;
        for (let k = 0; k < puddle; k++) {
            spawnParticle('acid', e.x + (Math.random() - 0.5) * 18, e.y + HH - 4,
                undefined, (Math.random() - 0.5) * 1.5, -0.5);
        }
    }

    applyStatus(e, name, duration) {
        if (e.state === 'dead') return;
        // Inmunidades del tipo (el escarabajo no se corroe, el levitador
        // no se congela)
        if (e.type.immune[name]) return;
        const status = e.status;
        const isNew = status[name] <= 0;

        // Interacciones entre estados
        if (name === 'wet' && status.burn > 0) {
            status.burn = 0;
            this.label(e, translate('enemies.status.extinguished'), 0x9fd0ff);
            sound.play('sizzle', { x: e.x, y: e.y, amount: 0.8 });
            spawnParticle('steam', e.x, e.y - HH - 9, 105, 0, -1);
        }

        if (name === 'burn') {
            if (status.wet > 0) {
                // El agua apaga enseguida: se seca un poco
                status.wet = Math.max(0, status.wet - 0.6);
                if (status.wet > 0) return;
            }
            if (status.frozen > 0) {
                status.frozen = 0;
                e.chill = 0;
                this.label(e, translate('enemies.status.thawed'), 0x9fd0ff);
            }
            if (status.sticky > 0) duration *= 1.8;
        }

        status[name] = Math.max(status[name], duration);

        if (isNew) {
            const info = STATUS_INFO[name];
            this.label(e, translate(info.labelKey), info.color);
            sound.play(info.sound, { x: e.x, y: e.y, channel: `${e.id}${name}` });
        }
    }

    addChill(e, amount) {
        if (e.state === 'dead' || e.status.frozen > 0 || e.type.immune.frozen) return;
        if (e.status.burn > 0) {
            e.status.burn = Math.max(0, e.status.burn - amount * 2);
            return;
        }
        e.chill += amount * (e.status.wet > 0 ? 3 : 1);
        if (e.chill >= 1) {
            e.chill = 0;
            this.applyStatus(e, 'frozen', 3.5);
        }
    }

    label(e, text, color) {
        const t = new Text({
            text,
            style: {
                fontFamily: 'Consolas, "Courier New", monospace',
                fontSize: 10,
                fontWeight: '800',
                fill: color,
                stroke: { color: 0x05080f, width: 3 },
                letterSpacing: 0.5
            },
            resolution: 3
        });
        t.anchor.set(0.5, 1);
        t.position.set(e.x, e.y - HH - 14 - (this.labels.length % 3) * 10);
        this.labelLayer.addChild(t);
        this.labels.push({ text: t, life: 1.2 });
    }

    // =================================================================
    // CONSULTAS DESDE EL ARMA
    // =================================================================

    // Primer enemigo vivo que contiene el punto (con radio extra)
    hitTest(x, y, r = 0) {
        for (const e of this.enemies) {
            if (e.state === 'dead') continue;
            if (Math.abs(x - e.x) < HW + r && Math.abs(y - e.y) < HH + r) return e;
        }
        return null;
    }

    // Enemigos que cruza un rayo (para los rayos de calor/frío/borrar)
    // thickness: medio ancho del rayo (rayos más gruesos tocan más)
    forEachOnRay(x0, y0, x1, y1, callback, thickness = 3) {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy) || 1;

        for (const e of this.enemies) {
            if (e.state === 'dead' || e.state === 'spawn') continue;
            // Distancia del centro del enemigo al segmento
            const t = Math.max(0, Math.min(1, ((e.x - x0) * dx + (e.y - y0) * dy) / (len * len)));
            const px = x0 + dx * t;
            const py = y0 + dy * t;
            if (Math.abs(px - e.x) < HW + thickness && Math.abs(py - e.y) < HH + thickness) callback(e);
        }
    }

    // Golpe de un proyectil sólido (roca, hielo...)
    bolt(e, element, vx, vy) {
        this.hurt(e, 18);
        e.kvx += vx * 0.35;
        e.kvy += vy * 0.35;
        sound.play('react_hit', { x: e.x, y: e.y });

        if (element.key === 'ice' || element.key === 'dry_ice') {
            this.addChill(e, element.key === 'dry_ice' ? 1 : 0.55);
        } else if (e.state !== 'dead') {
            this.label(e, element.key === 'wood' ? translate('enemies.impact.wood') : translate('enemies.impact.solid'), 0xd8d0c0);
        }
    }

    explosion(x, y, power) {
        const radius = 75 * power;

        for (const e of this.enemies) {
            if (e.state === 'dead') continue;
            const dx = e.x - x;
            const dy = e.y - y;
            const d = Math.hypot(dx, dy);
            if (d > radius) continue;
            const f = 1 - d / radius;
            this.hurt(e, 70 * power * f);
            e.kvx += (dx / (d || 1)) * 420 * power * f;
            e.kvy += (dy / (d || 1)) * 420 * power * f - 80;
            this.applyStatus(e, 'burn', 1.5);
        }

        const p = this.player;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < radius) {
            p.damage(28 * power * (1 - d / radius), { continuous: true });
            p.vy -= 200 * (1 - d / radius);
        }
    }

    // =================================================================
    // PARTÍCULAS QUE TOCAN A LOS ENEMIGOS (y al jugador)
    // =================================================================

    scanParticles(dt) {
        const enemies = this.enemies;
        const p = this.player;
        const F = Box2D.HEAPF32;
        const U = Box2D.HEAPU8;

        // Rectángulo que contiene a todos (descarte rápido)
        let minX = p.x - p.width / 2 - 2;
        let maxX = p.x + p.width / 2 + 2;
        let minY = p.y - p.height / 2 - 2;
        let maxY = p.y + p.height / 2 + 2;

        for (const e of enemies) {
            e.contactCount = 0;
            e.pushX = 0;
            e.pushY = 0;
            e.hot = 0;
            e.cold = 0;
            if (!e.contacts) e.contacts = new Uint16Array(64);
            else e.contacts.fill(0);
            if (e.state === 'dead' || e.state === 'spawn') continue;
            if (e.x - HW - TOUCH < minX) minX = e.x - HW - TOUCH;
            if (e.x + HW + TOUCH > maxX) maxX = e.x + HW + TOUCH;
            if (e.y - HH - TOUCH < minY) minY = e.y - HH - TOUCH;
            if (e.y + HH + TOUCH > maxY) maxY = e.y + HH + TOUCH;
        }

        const pc = this.playerContacts;
        pc.fill(0);
        let playerHot = 0;
        const phw = p.width / 2 + 2;
        const phh = p.height / 2 + 2;

        for (let s = 0; s < 2; s++) {
            const v = view(s);

            for (let i = 0; i < v.count; i++) {
                const x = F[v.pos + i * 2] * METER;
                if (x < minX || x > maxX) continue;
                const y = F[v.pos + i * 2 + 1] * METER;
                if (y < minY || y > maxY) continue;

                const base = v.col + i * 4;
                const id = U[base];
                if (id === 0 || id >= 64) continue;

                if (!p.dead && Math.abs(x - p.x) < phw && Math.abs(y - p.y) < phh) {
                    pc[id]++;
                    if (decodeTemp(U[base + 1], U[base + 2]) > 200) playerHot++;
                }

                for (let k = 0; k < enemies.length; k++) {
                    const e = enemies[k];
                    if (e.state === 'dead' || e.state === 'spawn') continue;
                    if (Math.abs(x - e.x) > HW + TOUCH || Math.abs(y - e.y) > HH + TOUCH) continue;

                    e.contacts[id]++;
                    e.contactCount++;
                    e.pushX += F[v.vel + i * 2];
                    e.pushY += F[v.vel + i * 2 + 1];

                    const t = decodeTemp(U[base + 1], U[base + 2]);
                    if (t > 300) e.hot++;
                    else if (t < -15) e.cold++;
                }
            }
        }

        // Reacciones de cada enemigo
        for (const e of enemies) {
            if (!e.contactCount) continue;

            let push = 0;

            for (let id = 1; id < 64; id++) {
                const count = e.contacts[id];
                if (count === 0) continue;

                const element = byId[id];
                const r = element && REACTIONS[element.key];
                if (!r) continue;

                const f = Math.min(1, count / 4);
                const mult = e.type.dmg[element.key] ?? 1;
                if (mult === 0) continue;   // inmune a este elemento
                if (r.dps) this.hurt(e, r.dps * f * dt * mult, { silent: true });
                if (r.status) this.applyStatus(e, r.status, r.dur);
                if (r.push) push = Math.max(push, r.push);

                if (r.dps > 10 && Math.random() < dt * 3) {
                    e.flash = 0.06;
                    sound.play('enemy_hurt', { x: e.x, y: e.y, channel: e.id, pitch: 1.1 });
                }
            }

            if (e.hot > 0) {
                this.applyStatus(e, 'burn', 2.5);
                this.hurt(e, 15 * Math.min(1, e.hot / 4) * (e.type.dmg.burn ?? 1) * dt, { silent: true });
            }

            if (e.cold > 0) this.addChill(e, 0.7 * Math.min(1, e.cold / 4) * dt);

            // El chorro lo empuja en la dirección en que viajan las partículas
            if (push > 0 && e.status.frozen <= 0) {
                const k = push * METER * 0.3 * dt;
                e.kvx += e.pushX * k;
                e.kvy += e.pushY * k;
            }
        }

        // Daño al jugador por partículas peligrosas
        if (!p.dead) {
            let dps = 0;
            for (let id = 1; id < 64; id++) {
                if (pc[id] === 0) continue;
                const element = byId[id];
                const hazard = element && PLAYER_HAZARDS[element.key];
                if (hazard) dps += hazard * Math.min(1, pc[id] / 3);
            }
            if (playerHot > 0) dps += 10 * Math.min(1, playerHot / 3);
            if (dps > 0) p.damage(dps * dt, { continuous: true });
        }
    }

    // =================================================================
    // ACTUALIZACIÓN
    // =================================================================

    update(dt, viewRect) {
        const p = this.player;

        // Aparecer de a uno cada cierto tiempo
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
            this.spawnTimer = SPAWN_INTERVAL;
            // Aparece si algún tipo todavía no llegó a su tope
            if (!p.dead && pickType(this.aliveByType())) this.trySpawn(viewRect);
        }

        // Las partículas solo se mueven en los pasos de física (60 por
        // segundo): revisarlas en cada frame a 240 FPS era 4 veces el
        // mismo trabajo. Se revisan a 60 Hz como máximo, con el tiempo
        // acumulado (el daño por segundo queda igual a cualquier FPS).
        this.scanTime = (this.scanTime ?? 0) + dt;
        if (this.scanTime >= 1 / 60) {
            this.scanParticles(Math.min(this.scanTime, 0.1));
            this.scanTime = 0;
        }

        for (let k = this.enemies.length - 1; k >= 0; k--) {
            const e = this.enemies[k];

            // Muy lejos o fuera de la zona cargada: desaparece
            const far = Math.hypot(e.x - p.x, e.y - p.y) > 1500 || !this.terrain.isLoadedAt(e.x, e.y);

            if (e.state === 'dead') {
                e.deathTime += dt;
                if (e.deathTime > 4 || far) {
                    e.view.destroy({ children: true });
                    this.enemies.splice(k, 1);
                    continue;
                }
            } else if (far) {
                e.view.destroy({ children: true });
                this.enemies.splice(k, 1);
                continue;
            } else {
                this.updateEnemy(e, dt);
            }

            this.drawEnemy(e, dt);
        }

        this.updateSpits(dt);
        this.updateLabels(dt);
        this.collectLights();
    }

    updateEnemy(e, dt) {
        const p = this.player;
        const st = e.status;

        e.stateTime += dt;
        e.flash = Math.max(0, e.flash - dt);
        e.attackCooldown -= dt * (st.drowsy > 0 ? 0.5 : 1);
        e.biteCooldown -= dt;
        e.chill = Math.max(0, e.chill - dt * 0.25);

        for (const n of STATUS_NAMES) {
            if (st[n] > 0) st[n] = Math.max(0, st[n] - dt);
        }

        this.unstuck(e);

        // ---- Daño de los estados ----
        if (st.burn > 0) {
            this.hurt(e, (st.sticky > 0 ? 25 : 9) * (e.type.dmg.burn ?? 1) * dt, { silent: true });

            // Larga fuego de verdad (puede prender petróleo, madera...)
            e.fireTimer -= dt;
            if (e.fireTimer <= 0) {
                e.fireTimer = 0.18;
                spawnParticle('fire', e.x + (Math.random() - 0.5) * 12, e.y - HH - TOUCH - 4,
                    undefined, (Math.random() - 0.5) * 0.6, -1.4);
                sound.play('react_burn', { x: e.x, y: e.y, channel: e.id, volume: 0.6 });
            }
        }

        if (st.corrode > 0) this.hurt(e, 6 * dt, { silent: true });

        if (e.state === 'dead') return;

        // ---- Aparición ----
        if (e.state === 'spawn') {
            if (e.stateTime > 0.8) {
                e.state = 'chase';
                e.stateTime = 0;
            }
            return;
        }

        const dx = p.x - e.x;
        const dy = p.y - e.y;
        const dist = Math.hypot(dx, dy);
        const frozen = st.frozen > 0;

        const eyeX = e.x + e.facing * 6;
        const eyeY = e.y - 6;
        const T = e.type;
        const sees = !p.dead && dist < T.range + 60 && lineOfSight(this.terrain, eyeX, eyeY, p.x, p.y);

        // ---- Chillido de alerta: al ver al jugador después de perderlo ----
        e.alertCooldown = (e.alertCooldown ?? 0) - dt;
        if (sees && !e.sawPlayer && e.alertCooldown <= 0 && !frozen) {
            e.alertCooldown = 8;
            sound.play('enemy_screech', { x: e.x, y: e.y, pitch: 0.9 + Math.random() * 0.2 });
        }
        e.sawPlayer = sees;

        // ---- Gruñidos de vez en cuando ----
        e.growlTimer -= dt;
        if (e.growlTimer <= 0) {
            e.growlTimer = 4 + Math.random() * 5;
            if (dist < 600) sound.play('enemy_growl', { x: e.x, y: e.y, pitch: 0.8 + Math.random() * 0.4 });
        }

        // ---- Ataque a distancia ----
        if (e.state === 'attack') {
            if (!frozen) this.updateAttack(e, dt);
        } else if (!frozen && sees && st.blind <= 0 && dist > 45 && dist < T.range && e.attackCooldown <= 0) {
            e.state = 'attack';
            e.stateTime = 0;
            e.attackStep = 0;
            e.facing = dx < 0 ? -1 : 1;
        }

        // ---- Mordida ----
        if (!frozen && !p.dead && Math.abs(dx) < HW + p.width / 2 + 2 && Math.abs(dy) < HH + p.height / 2 + 2 && e.biteCooldown <= 0) {
            e.biteCooldown = 0.9;
            p.damage(T.bite);
            p.vx += Math.sign(dx) * 120;
            sound.play('enemy_bite', { x: e.x, y: e.y });
        }

        // ---- Movimiento ----
        let speed = T.speed;
        if (st.wet > 0) speed *= 0.75;
        if (st.sticky > 0) speed *= 0.35;
        if (st.drowsy > 0) speed *= 0.5;
        if (st.burn > 0) speed *= 1.3;
        if (e.state === 'attack') speed *= 0.15;
        if (frozen) speed = 0;

        let tx = 0;
        let ty = 0;

        if (speed > 0) {
            if (st.blind > 0 || st.burn > 0 && st.burn > 2) {
                // Sin rumbo (cegado o en pánico por el fuego)
                e.wanderTimer -= dt;
                if (e.wanderTimer <= 0) {
                    e.wanderTimer = 0.5 + Math.random() * 0.6;
                    const a = Math.random() * Math.PI * 2;
                    e.wanderX = Math.cos(a);
                    e.wanderY = Math.sin(a);
                }
                tx = e.wanderX;
                ty = e.wanderY;
            } else if (!p.dead) {
                if (T.keepAway && sees && dist < T.keepAway) {
                    // Demasiado cerca: se aleja flotando (y un poco hacia
                    // arriba) para poder disparar desde lejos
                    tx = -dx / (dist || 1);
                    ty = -dy / (dist || 1) - 0.35;
                    const l = Math.hypot(tx, ty) || 1;
                    tx /= l;
                    ty /= l;
                } else if (T.keepAway && sees && dist < T.keepAway + 70) {
                    // A buena distancia: se queda rondando
                    tx = Math.cos(e.stateTime * 1.3 + e.bobPhase) * 0.35;
                    ty = Math.sin(e.stateTime * 2.1 + e.bobPhase) * 0.35;
                } else {
                    [tx, ty] = this.steer(e, dt, dist, sees);
                }
            }
        }

        // Aceleración suave hacia la velocidad deseada (igual a cualquier FPS)
        const a = 1 - Math.exp(-7 * dt);
        e.vx += (tx * speed - e.vx) * a;
        e.vy += (ty * speed - e.vy) * a;

        // Hidrógeno: lo levanta como un globo
        if (st.float > 0) e.vy = Math.min(e.vy, -55);

        // Empujones (agua, explosiones) que se frenan solos
        const damp = Math.exp(-5 * dt);
        e.kvx *= damp;
        e.kvy *= damp;
        if (frozen) {
            e.kvy += 500 * dt; // un bloque de hielo cae
        }

        const mx = (e.vx + e.kvx) * dt;
        const my = (e.vy + e.kvy) * dt;
        if (this.moveAxis(e, mx, 'x')) e.kvx = 0;
        if (this.moveAxis(e, my, 'y')) e.kvy = 0;

        // Hacia dónde mira
        if (e.state !== 'attack' && !frozen) {
            if (Math.abs(e.vx) > 8) e.facing = e.vx < 0 ? -1 : 1;
            else if (sees) e.facing = dx < 0 ? -1 : 1;
        }

        e.speedNow = Math.hypot(e.vx, e.vy);
    }

    // Dirección (unitaria) hacia el jugador siguiendo el camino A*
    steer(e, dt, dist, sees) {
        const p = this.player;

        // Cerca y sin obstáculos: directo al jugador
        if (sees && dist < 160 && this.clearSweep(e.x, e.y, p.x, p.y)) {
            e.path = [];
            // Se queda pegado al jugador (lo muerde) sin encimarse
            if (dist < HW + p.width / 2 + 1) return [0, 0];
            return [(p.x - e.x) / dist, (p.y - e.y) / dist];
        }

        e.pathTimer -= dt;
        const goal = e.path.length ? e.path[e.path.length - 1] : null;
        const goalMoved = !goal || Math.hypot(goal.x - p.x, goal.y - p.y) > 40;

        if (e.pathTimer <= 0 || (goalMoved && e.pathTimer < 0.35)) {
            e.pathTimer = 0.6 + Math.random() * 0.3;
            const path = findPath(this.terrain, e.x, e.y, p.x, p.y);
            e.path = path ?? [];
            e.pathIndex = 0;
            this.smoothPath(e);
        }

        const path = e.path;
        while (e.pathIndex < path.length) {
            const wp = path[e.pathIndex];
            if (Math.hypot(wp.x - e.x, wp.y - e.y) > 6) break;
            e.pathIndex++;
            this.smoothPath(e);
        }

        if (e.pathIndex >= path.length) {
            // Sin camino: intentar ir directo
            const d = dist || 1;
            return [(p.x - e.x) / d * 0.5, (p.y - e.y) / d * 0.5];
        }

        const wp = path[e.pathIndex];
        const wx = wp.x - e.x;
        const wy = wp.y - e.y;
        const d = Math.hypot(wx, wy) || 1;
        return [wx / d, wy / d];
    }

    // Saltear puntos del camino a los que se puede ir en línea recta
    smoothPath(e) {
        const path = e.path;
        const last = Math.min(path.length - 1, e.pathIndex + 10);
        for (let k = last; k > e.pathIndex; k--) {
            if (this.clearSweep(e.x, e.y, path[k].x, path[k].y)) {
                e.pathIndex = k;
                return;
            }
        }
    }

    updateAttack(e, dt) {
        const timeline = e.type.timeline;
        const step = timeline[e.attackStep];

        if (step.fire && !e.fired) {
            e.fired = true;
            this.spit(e);
        }

        if (e.stateTime >= step.time) {
            e.stateTime = 0;
            e.attackStep++;
            e.fired = false;

            if (e.attackStep >= timeline.length) {
                e.state = 'chase';
                const [c0, c1] = e.type.cooldown;
                e.attackCooldown = c0 + Math.random() * (c1 - c0);
            }
        }
    }

    // Proyectil apuntado (con un poco de anticipación). Cada tipo tiene
    // el suyo (SPIT_KINDS): escupitajo, bola de ácido o esquirla de hielo
    spit(e) {
        const p = this.player;
        const K = SPIT_KINDS[e.type.attack] ?? SPIT_KINDS.spit;
        const mx = e.x + e.facing * K.mouth;
        const my = e.y - 4;

        const dist = Math.hypot(p.x - mx, p.y - my);
        const t = dist / K.speed;
        const tx = p.x + p.vx * t * 0.5;
        const ty = p.y + p.vy * t * 0.3;
        const dx = tx - mx;
        const dy = ty - my;
        const d = Math.hypot(dx, dy) || 1;

        this.spits.push({
            kind: e.type.attack,
            x: mx,
            y: my,
            vx: dx / d * K.speed,
            // Compensar la gravedad del proyectil
            vy: dy / d * K.speed - K.gravity * t * 0.5,
            life: 2.2,
            trail: []
        });

        sound.play(K.sound, { x: e.x, y: e.y, pitch: K.pitch * (0.9 + Math.random() * 0.2) });
    }

    updateSpits(dt) {
        const p = this.player;
        const g = this.fxLayer;
        g.clear();

        for (let k = this.spits.length - 1; k >= 0; k--) {
            const s = this.spits[k];
            const K = SPIT_KINDS[s.kind] ?? SPIT_KINDS.spit;
            const ice = s.kind === 'ice';
            s.life -= dt;

            const px = s.x;
            const py = s.y;
            s.vy += K.gravity * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;

            s.trail.push(px, py);
            if (s.trail.length > K.trail) s.trail.splice(0, 2);

            let hit = false;

            // Contra el jugador
            if (!p.dead && Math.abs(s.x - p.x) < p.width / 2 + K.size && Math.abs(s.y - p.y) < p.height / 2 + K.size) {
                p.damage(K.damage);
                if (ice) {
                    // Esquirla de hielo: lo frena y lo empuja
                    p.vx = p.vx * 0.3 + Math.sign(s.vx) * 90;
                    sound.play('react_freeze', { x: s.x, y: s.y, pitch: 1.2 });
                    sound.play('break_ice', { x: s.x, y: s.y, volume: 0.7, pitch: 1.3 });
                    vfx.spawn('spark', s.x, s.y, { rotation: Math.atan2(-s.vy, -s.vx), scale: 0.7, tint: 0x8af0ff, light: false });
                } else {
                    sound.play('spit_splat', { x: s.x, y: s.y, pitch: K.pitch });
                    vfx.spawn('acid', s.x, s.y + 6, { scale: K.splash, speed: 1.6 });
                }
                hit = true;
            } else {
                const cx = Math.floor(s.x / CELL_SIZE);
                const cy = Math.floor(s.y / CELL_SIZE);
                if (this.terrain.getLoadedCell(cx, cy) !== 0) {
                    const floor = Math.abs(s.vy) > Math.abs(s.vx);
                    if (ice) {
                        // Se rompe contra la roca: chispas celestes
                        sound.play('break_ice', { x: s.x, y: s.y, volume: 0.6, pitch: 1.4 });
                        vfx.spawn('spark', px, py, { rotation: Math.atan2(-s.vy, -s.vx), scale: 0.6, tint: 0x8af0ff, light: false });
                    } else {
                        // Salpica ácido de verdad sobre la roca (la bola del
                        // escarabajo deja bastante más)
                        for (let n = 0; n < K.particles; n++) {
                            spawnParticle('acid', px + (Math.random() - 0.5) * 6, py + (Math.random() - 0.5) * 6, undefined,
                                -s.vx / METER * 0.2 + (Math.random() - 0.5) * 0.8, -s.vy / METER * 0.2 - Math.random() * 0.5);
                        }
                        sound.play('spit_splat', { x: s.x, y: s.y, volume: 0.7, pitch: K.pitch });
                        // Salpicadura apoyada en la superficie que tocó
                        vfx.spawn('acid', px, py, {
                            scale: K.splash + 0.05,
                            speed: 1.4,
                            rotation: floor ? (s.vy > 0 ? 0 : Math.PI) : (s.vx > 0 ? -Math.PI / 2 : Math.PI / 2)
                        });
                    }
                    hit = true;
                }
            }

            if (hit || s.life <= 0) {
                this.spits.splice(k, 1);
                continue;
            }

            if (ice) {
                // Esquirla: línea celeste brillante en la dirección del vuelo
                const sp = Math.hypot(s.vx, s.vy) || 1;
                const ux = s.vx / sp;
                const uy = s.vy / sp;
                for (let t = 0; t < s.trail.length; t += 2) {
                    const a = (t + 2) / s.trail.length;
                    g.circle(s.trail[t], s.trail[t + 1], 1 + a).fill({ color: 0x8af0ff, alpha: a * 0.4 });
                }
                g.moveTo(s.x - ux * 9, s.y - uy * 9).lineTo(s.x + ux * 4, s.y + uy * 4)
                    .stroke({ width: 4, color: 0x5ce8ff, alpha: 0.45 });
                g.moveTo(s.x - ux * 7, s.y - uy * 7).lineTo(s.x + ux * 4, s.y + uy * 4)
                    .stroke({ width: 1.6, color: 0xe6fbff, alpha: 1 });
                continue;
            }

            const r = K.size;
            for (let t = 0; t < s.trail.length; t += 2) {
                const a = (t + 2) / s.trail.length;
                g.circle(s.trail[t], s.trail[t + 1], (1.5 + a * 1.5) * r / 4).fill({ color: 0x7fff00, alpha: a * 0.5 });
            }
            g.circle(s.x, s.y, r * 1.25).fill({ color: 0x5ad400, alpha: 0.5 });
            g.circle(s.x, s.y, r * 0.8).fill(0x9dff2a);
            g.circle(s.x - r * 0.25, s.y - r * 0.25, r * 0.3).fill(0xeaffc0);
        }
    }

    updateLabels(dt) {
        for (let k = this.labels.length - 1; k >= 0; k--) {
            const l = this.labels[k];
            l.life -= dt;
            l.text.y -= 18 * dt;
            l.text.alpha = Math.min(1, l.life * 2);
            if (l.life <= 0) {
                l.text.destroy();
                this.labels.splice(k, 1);
            }
        }
    }

    // Luces verdes de las pústulas y de los escupitajos
    collectLights() {
        const lights = this.lights;
        lights.length = 0;

        for (const e of this.enemies) {
            if (e.state === 'dead' && e.deathTime > 2) continue;
            lights.push({
                x: e.x,
                y: e.y - 4,
                color: e.status.burn > 0 ? 0xff8a2a : e.type.light,
                intensity: e.status.burn > 0 ? 0.75 : e.typeName === 'levitator' ? 0.55 : 0.42,
                radius: e.status.burn > 0 ? 90 : e.typeName === 'levitator' ? 78 : 62
            });
        }

        for (const s of this.spits) {
            const ice = s.kind === 'ice';
            lights.push({ x: s.x, y: s.y, color: ice ? 0x8af0ff : 0x7fff00, intensity: 0.6, radius: s.kind === 'acidball' ? 56 : 42 });
        }
    }

    // =================================================================
    // DIBUJO
    // =================================================================

    drawEnemy(e, dt) {
        const st = e.status;
        const sprite = e.sprite;
        const root = e.view;

        root.position.set(Math.round(e.x), Math.round(e.y));
        const T = e.type;
        const F = T.frames;

        // ---- Cuadro de animación ----
        if (e.state === 'dead') {
            const die = F.die;
            sprite.texture = TEX[die[Math.min(die.length - 1, Math.floor(e.deathTime / 0.25))]];
            sprite.tint = 0xffffff;
            sprite.rotation = 0;
            sprite.scale.set(e.facing, 1);
            // El levitador cae al deshacerse
            sprite.position.set(0, HH + 1 + (T.float ? Math.min(10, e.deathTime * 30) : 0));
            root.alpha = T.float
                ? Math.max(0, 1 - e.deathTime / 1.2)
                : e.deathTime > 3 ? Math.max(0, 4 - e.deathTime) : 1;
            return;
        }

        if (e.state === 'spawn') {
            const t = Math.min(1, e.stateTime / 0.8);
            sprite.texture = TEX[F.spawn];
            sprite.scale.set(1, 0.3 + 0.7 * t);
            root.alpha = t;
            e.fx.clear();
            // Burbujeo (verde o celeste) al salir
            for (let k = 0; k < 5; k++) {
                const a = k / 5 * Math.PI * 2 + e.stateTime * 6;
                e.fx.circle(Math.cos(a) * 12 * (1 - t), HH - 2 - t * 8 + Math.sin(a) * 3, 2).fill({ color: T.spawnColor, alpha: 0.7 * (1 - t) });
            }
            return;
        }

        root.alpha = 1;

        if (st.frozen <= 0) {
            if (e.state === 'attack') {
                const tl = T.timeline;
                sprite.texture = TEX[tl[Math.min(e.attackStep, tl.length - 1)].tex];
            } else if ((e.speedNow ?? 0) > 10) {
                e.animTime += dt * (0.6 + e.speedNow / T.speed * 0.6);
                const frames = F.walk;
                sprite.texture = TEX[frames[Math.floor(e.animTime * 8) % frames.length]];
            } else {
                e.animTime += dt;
                const idle = F.idle;
                sprite.texture = TEX[idle[Math.floor(e.animTime * 6) % idle.length]];
            }
        }

        sprite.scale.set(e.facing, 1);

        // Temblor (sal, quemadura) y ondulación del que flota
        let shake = 0;
        if (st.salted > 0) shake = 1.5;
        else if (st.burn > 0) shake = 0.6;
        const bob = T.float ? Math.round(Math.sin(e.stateTime * 2.4 + e.bobPhase) * 2) : 0;
        sprite.position.set(shake ? (Math.random() - 0.5) * shake * 2 : 0, HH + 1 + bob);
        sprite.rotation = st.float > 0 ? Math.sin(e.stateTime * 6) * 0.15 : 0;

        // ---- Color según el estado ----
        let tint = 0xffffff;
        if (e.flash > 0) tint = 0xff7070;
        else if (st.frozen > 0) tint = STATUS_INFO.frozen.tint;
        else if (st.burn > 0) tint = Math.random() < 0.5 ? 0xffa060 : 0xffd080;
        else if (st.corrode > 0) tint = STATUS_INFO.corrode.tint;
        else if (st.sticky > 0) tint = STATUS_INFO.sticky.tint;
        else if (st.salted > 0) tint = STATUS_INFO.salted.tint;
        else if (st.scald > 0) tint = STATUS_INFO.scald.tint;
        else if (st.wet > 0) tint = STATUS_INFO.wet.tint;
        else if (st.drowsy > 0) tint = STATUS_INFO.drowsy.tint;
        else if (st.blind > 0) tint = STATUS_INFO.blind.tint;
        else if (e.chill > 0.05) tint = lerpColor(0xffffff, 0x9ae8ff, Math.min(1, e.chill));
        sprite.tint = tint;

        // ---- Efectos encima ----
        const fx = e.fx;
        fx.clear();
        e.bubbleTime += dt;

        if (st.frozen > 0) {
            // Bloque de hielo
            fx.rect(-HW - 6, -HH - 6, HW * 2 + 12, HH * 2 + 10)
                .fill({ color: 0xbff4ff, alpha: 0.28 })
                .stroke({ width: 1, color: 0xe6fbff, alpha: 0.8 });
            fx.moveTo(-HW - 3, -HH - 2).lineTo(-HW + 4, -HH - 2).stroke({ width: 1, color: 0xffffff, alpha: 0.8 });
            fx.moveTo(HW - 2, HH - 6).lineTo(HW + 3, -2).stroke({ width: 1, color: 0xffffff, alpha: 0.6 });
        }

        if (st.corrode > 0) {
            for (let k = 0; k < 4; k++) {
                const t = (e.bubbleTime * 0.9 + k / 4) % 1;
                fx.circle(-8 + k * 5 + Math.sin(t * 9 + k) * 2, HH - t * 30, 1 + t * 1.5)
                    .stroke({ width: 1, color: 0xd8ff60, alpha: 1 - t });
            }
        }

        if (st.wet > 0 || st.sticky > 0) {
            const color = st.sticky > 0 ? 0x5a3d14 : 0x5cb8ff;
            for (let k = 0; k < 3; k++) {
                const t = (e.bubbleTime * 1.4 + k / 3) % 1;
                fx.circle(-6 + k * 6, -2 + t * (HH + 6), st.sticky > 0 ? 1.6 : 1.2).fill({ color, alpha: 1 - t });
            }
        }

        if (st.blind > 0) {
            for (let k = 0; k < 5; k++) {
                const a = e.bubbleTime * 5 + k * 1.26;
                fx.rect(Math.cos(a) * 9 + e.facing * 6 - 1, -HH + 2 + Math.sin(a) * 3, 2, 2).fill(0xe8d79a);
            }
        }

        if (st.drowsy > 0) {
            const t = e.bubbleTime % 1.2;
            fx.moveTo(4, -HH - 4 - t * 8).lineTo(8, -HH - 4 - t * 8)
                .lineTo(4, -HH - t * 8).lineTo(8, -HH - t * 8)
                .stroke({ width: 1, color: 0xd0d8e0, alpha: 1 - t / 1.2 });
        }

        // ---- Barra de vida ----
        const bar = e.bar;
        bar.clear();
        if (e.hp < e.maxHp) {
            const w = 22;
            const f = Math.max(0, e.hp / e.maxHp);
            bar.rect(-w / 2 - 1, -HH - 9, w + 2, 4).fill({ color: 0x05080f, alpha: 0.8 });
            bar.rect(-w / 2, -HH - 8, w * f, 2).fill(f > 0.5 ? 0x9dff2a : f > 0.25 ? 0xffc23d : 0xff4d4d);
        }
    }
}

const WALK = ['enemy_walk1', 'enemy_walk2', 'enemy_walk3', 'enemy_walk2'];

// Daño por segundo al jugador por tocar cada elemento
const PLAYER_HAZARDS = {
    lava: 30,
    molten_iron: 35,
    molten_glass: 25,
    fire: 12,
    acid: 9,
    acid_gas: 3,
    steam: 5
};

function lerpColor(a, b, t) {
    const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
    const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
    return (Math.round(ar + (br - ar) * t) << 16) |
           (Math.round(ag + (bg - ag) * t) << 8) |
           Math.round(ab + (bb - ab) * t);
}
