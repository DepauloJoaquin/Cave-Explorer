// =====================================================================
// ARMA DEL JUGADOR (click derecho, apunta al cursor)
// =====================================================================
// Dispara lo que esté elegido en el panel de herramientas:
//   líquidos/polvos/gases  chorro de partículas REALES de LiquidFun
//                          (reaccionan con todo, como si se volcaran)
//   sólidos                proyectil que se pega donde choca y forma
//                          un bloque del material (roca, hielo, madera...)
//   Explosión              granada que explota al chocar
//   Calor / Frío           rayo que calienta o enfría lo que toca
//   Borrar                 rayo desintegrador (borra terreno y partículas)
// La rueda del mouse (tamaño del pincel) controla el caudal del chorro
// y el tamaño de los bloques/explosiones.
// =====================================================================

import { Graphics } from 'pixi.js';
import { METER } from '../physics/world.js';
import { spawnParticle, shotImpulse, shotHit } from '../fluids/particles.js';
import { CELL_SIZE } from '../terrain/config.js';
import { byId } from '../elements/elements.js';
import { sound } from '../audio/sound.js';
import { vfx } from './vfx.js';
import { settings } from '../core/settings.js';

// Todos los disparos (rayos, cortador, bloques, granadas, chorros)
// terminan en la mira: ver aimTarget() y launch()

// ARMAS DEL CLICK IZQUIERDO (se cambian con X):
//   shotgun  escopeta: perdigones en abanico + bombeo antes del próximo tiro
//   ar15     fusil: balas de a una, automático (el disparo de siempre)
export const GUNS = [
    { id: 'shotgun', name: 'Escopeta' },
    { id: 'ar15', name: 'AR15' }
];

// AR15 (click izquierdo)
const DIG_RATE = 9;        // disparos por segundo
const DIG_SPEED = 780;     // px/s
const DIG_RADIUS = 13;     // agujero que hace cada disparo (px)
const DIG_DAMAGE = 7;      // daño a las criaturas
const MUZZLE_FLASH_TIME = 0.07; // duración del destello de luz al disparar (s)

const STREAM_SPEED = { liquid: 7.5, powder: 6.5, gas: 3.6 };

function shootSound(element) {
    if (element.state === 'powder') return 'shoot_powder';
    if (element.state === 'gas') return 'shoot_gas';
    if (element.incandescent) return 'shoot_lava';
    if (element.key === 'acid') return 'shoot_acid';
    return 'shoot_liquid';
}

const STREAM_FREQ = { liquid: 1300, powder: 3200, gas: 700 };

// Sonido al romper cada material (src/assets/sfx/break_*.wav).
// pitch: el hielo seco suena un poco más agudo, el granito no tiene
// propio (usa "dig", el de la roca)
const BREAK_SOUND = {
    glass: { name: 'break_glass' },
    crystal: { name: 'break_crystal' },
    ice: { name: 'break_ice' },
    dry_ice: { name: 'break_ice', pitch: 1.15 },
    wood: { name: 'break_wood' },
    iron: { name: 'break_metal' },
    ore: { name: 'break_metal', pitch: 0.85, volume: 0.7 },
    obsidian: { name: 'break_obsidian' }
};

function playBreak(element, x, y, volume = 1) {
    const b = BREAK_SOUND[element?.key];
    if (!b) return false;
    sound.play(b.name, {
        x, y,
        volume: volume * (b.volume ?? 1),
        pitch: (b.pitch ?? 1) * (0.92 + Math.random() * 0.16)
    });
    return true;
}

// Potencia de los láseres (cortador y rayos) según el pincel:
// 24 px = 1 (normal), 8 px = 0.33, 96 px = 4. Más potencia = rayo más
// grueso, agujeros más grandes, más daño y sonido más grave.
const laserPower = (radius) => Math.max(0.33, Math.min(4, radius / 24));
const laserRate = (power) => Math.max(0.72, Math.min(1.3, 1.12 - (power - 1) * 0.13));

// Escopeta: perdigones que rompen un poco de roca; la dispersión
// depende del pincel (chico = concentrado, grande = abanico)
const SHOTGUN_COOLDOWN = 0.85;  // bombeo entre disparo y disparo (s)
const SHOTGUN_PELLETS = 9;
const PELLET_SPEED = 1500;      // px/s
const PELLET_DAMAGE = 17;       // por perdigón (9 juntos = ~150, más que la vida de una criatura)
const PELLET_DIG = 7;           // agujero de cada perdigón en la roca (px)
const PELLET_HIT_RADIUS = 5;    // qué tan cerca tiene que pasar de una criatura (px)
const PELLET_KNOCKBACK = 0.13;  // empuje a la criatura (fracción de la velocidad)
const PELLET_BURN = 2.5;        // aliento de dragón: segundos que la criatura arde
const PELLET_HEAT = 140;        // calor que deja en la roca donde pega (enciende cosas)

// Lugar cerrado (para el sonido): rayos desde el jugador; si casi
// ninguno llega lejos, está encerrado. En un pasillo los rayos a lo
// largo del pasillo sí llegan lejos -> suena normal.
const ROOM_RAYS = 48;
const ROOM_OPEN_DIST = 330;     // px: un rayo que llega más lejos = salida abierta

// Color del fuego según la vida que le queda (1 = recién nacido)
function fireColor(f) {
    if (f > 0.78) return 0xfff2c0;
    if (f > 0.56) return 0xffc040;
    if (f > 0.36) return 0xff7420;
    if (f > 0.18) return 0xd8381a;
    return 0x4a2620;
}
// Ángulo total del abanico (radianes): pincel 8 -> ~2°, pincel 96 -> ~37°
export const shotgunSpread = (radius) => 0.035 + (Math.max(8, Math.min(96, radius)) - 8) / 88 * 0.6;

// Empuje a los líquidos que atraviesa cada bala (m/s, agua = 1; ver
// SHOT_RESPONSE en particles.js: la lava se mueve mucho menos)
const SHOT_PUSH_PELLET = 2.2;
const SHOT_PUSH_BULLET = 3.4;

// Alcance máximo de cualquier disparo (la mira casi nunca está más lejos)
const MAX_AIM = 1200;
// Gravedad de las partículas de LiquidFun en px/s² (world.js: 10 m/s²)
const PARTICLE_GRAVITY = 10 * METER;

// Tiro hacia la mira: velocidad inicial para ir de (x0, y0) a (x1, y1)
// con esa gravedad, tardando lo que tardaría en línea recta a `speed`.
// Devuelve { vx, vy, time }. Con gravedad 0 es un tiro recto.
function aimShot(x0, y0, x1, y1, speed, gravity) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const time = Math.max(0.03, dist / speed);
    return { vx: dx / time, vy: dy / time - 0.5 * gravity * time, time };
}

export class Weapon {
    constructor({ player, sim, terrain, enemies, layer }) {
        this.player = player;
        this.sim = sim;
        this.terrain = terrain;
        this.enemies = enemies;

        this.graphics = new Graphics();
        layer.addChild(this.graphics);

        this.tool = null;
        this.carry = 0;
        this.cooldown = 0;
        this.projectiles = [];
        this.shake = 0;
        this.beamPhase = 0;

        this.digCooldown = 0;
        // Arma del click izquierdo: siempre arranca con el AR15 (con X se
        // puede cambiar a la escopeta durante la partida). Las demás armas
        // (Escopeta, AR15...) están en el panel de Herramientas, click derecho.
        this.gun = 'ar15';
        this.cutting = false;
        this.debris = [];
        this.lastImpact = null;
        this.pending = [];
    }

    reset() {
        this.projectiles.length = 0;
        this.debris.length = 0;
        this.pending.length = 0;
        this.lastImpact = null;
        this.graphics.clear();
        this.carry = 0;
        this.cooldown = 0;
        this.shake = 0;
    }

    // Cambiar el arma del click izquierdo ('shotgun' | 'ar15');
    // sin argumento, pasa a la otra
    setGun(id) {
        const next = id ?? (this.gun === 'shotgun' ? 'ar15' : 'shotgun');
        if (next === this.gun) return;
        this.gun = next;
        this.digCooldown = Math.max(this.digCooldown, 0.25);
        if (next === 'shotgun') sound.play('gun_pump', { pitch: 1.05 });
        else sound.play('ui_select');
    }

    get gunName() {
        return GUNS.find((g) => g.id === this.gun)?.name ?? '';
    }

    setTool(tool) {
        this.tool = tool;
        const color = Number.parseInt(tool.color.slice(1, 7), 16);
        this.color = color;
        this.player.setWeaponColor(color);
    }

    get kind() {
        const tool = this.tool;
        if (!tool) return 'none';
        if (tool.element) return tool.element.state === 'solid' ? 'bolt' : 'stream';
        if (tool.id === 'explosion') return 'grenade';
        if (tool.id === 'shotgun') return 'shotgun';
        if (tool.id === 'ar15') return 'ar15';
        if (tool.id === 'heat' || tool.id === 'cold' || tool.id === 'erase') return 'beam';
        return 'none';
    }

    // firing: click derecho apretado; pressed: se apretó en este frame;
    // digging: click izquierdo apretado (disparos que rompen el terreno)
    update(dt, firing, pressed, radius, digging = false) {
        const g = this.graphics;
        g.clear();

        this.cooldown -= dt;
        this.digCooldown -= dt;
        this.muzzleFlash = Math.max(0, (this.muzzleFlash ?? 0) - dt);
        this.shake = Math.max(0, this.shake - dt * 3);
        if (this.breath) this.breath.t -= dt;

        const player = this.player;
        const canFire = !player.dead;
        const kind = this.kind;

        let streaming = false;
        let beam = null;

        // AR15 elegido en el panel de Herramientas: dispara con el click derecho
        const rightAr15 = canFire && firing && kind === 'ar15';

        // ---- Click izquierdo: escopeta o AR15 ----
        const leftAr15 = canFire && digging && this.gun === 'ar15';
        this.cutting = leftAr15 || rightAr15;
        if (this.cutting) this.drawCutterFlame();
        if (leftAr15) {
            while (this.digCooldown <= 0) {
                this.fireDig(radius);
                this.digCooldown += 1 / DIG_RATE;
            }
        } else if (canFire && digging && this.gun === 'shotgun') {
            // Manteniendo el click: dispara de nuevo apenas termina el bombeo
            if (this.digCooldown <= 0) {
                this.fireShotgun(radius);
                this.digCooldown = SHOTGUN_COOLDOWN;
            }
        } else if (this.digCooldown < 0) {
            this.digCooldown = 0;
        }
        const power = laserPower(radius);

        // Sonidos encadenados (bombeo y cartucho de la escopeta): se
        // cuentan con el tiempo del juego, así en pausa también esperan
        for (let k = this.pending.length - 1; k >= 0; k--) {
            const ev = this.pending[k];
            ev.t -= dt;
            if (ev.t <= 0) {
                this.pending.splice(k, 1);
                ev.run();
            }
        }

        if (canFire && firing) {
            if (kind === 'shotgun' && this.cooldown <= 0 && pressed) {
                this.fireShotgun(radius);
                this.cooldown = SHOTGUN_COOLDOWN;
            } else if (kind === 'ar15') {
                // Automático: DIG_RATE balas por segundo mientras se mantiene
                if (this.cooldown < -0.05) this.cooldown = 0;
                while (this.cooldown <= 0) {
                    this.fireDig(radius);
                    this.cooldown += 1 / DIG_RATE;
                }
            } else if (kind === 'stream') {
                this.fireStream(dt, radius);
                streaming = true;
            } else if (kind === 'bolt' && this.cooldown <= 0) {
                this.fireBolt(radius);
                this.cooldown = 0.25;
            } else if (kind === 'grenade' && pressed && this.cooldown <= 0) {
                this.fireGrenade(radius);
                this.cooldown = 0.35;
            } else if (kind === 'beam') {
                beam = this.fireBeam(dt, radius);
            }
        }

        if (!streaming && !beam && !this.cutting) player.drawMuzzle(0, 0);

        const element = this.tool?.element;
        sound.loop('stream', streaming ? 1 : 0, { freq: element ? STREAM_FREQ[element.state] : 1000 });
        const beamLevel = Math.min(1.3, 0.75 + power * 0.25);
        const beamOpts = { rate: laserRate(power) };
        sound.loop('beam_heat', beam === 'heat' ? beamLevel : 0, beamOpts);
        sound.loop('beam_cold', beam === 'cold' ? beamLevel : 0, beamOpts);
        sound.loop('beam_erase', beam === 'erase' ? beamLevel : 0, beamOpts);
        // Encendido del rayo: chispazo al empezar (o al cambiar de rayo)
        if (beam && beam !== this.lastBeam) {
            const base = beam === 'cold' ? 1.2 : beam === 'heat' ? 0.85 : 1;
            sound.play('beam_zap', { pitch: base * laserRate(power) });
            if (power > 1.6) sound.play('laser_heavy', { volume: 0.6, pitch: laserRate(power) });
        }
        this.lastBeam = beam;

        this.updateProjectiles(dt, radius);
        this.updateDebris(dt);
    }

    // -----------------------------------------------------------------
    // CORTADOR DE ROCA (click izquierdo)
    // -----------------------------------------------------------------
    // Una llama tipo soplete sale de la punta del arma (como la del
    // propulsor) y dispara bolas de plasma que rompen el terreno donde
    // chocan, con esquirlas del material, polvo y un destello.

    // Llama en la boca del arma, orientada hacia donde apunta
    drawCutterFlame() {
        const p = this.player;
        const g = this.graphics;
        const mx = p.muzzleX;
        const my = p.muzzleY;
        const c = Math.cos(p.aimAngle);
        const s = Math.sin(p.aimAngle);

        const cone = (len, width, color, alpha) => {
            const tipX = mx + c * len;
            const tipY = my + s * len;
            g.poly([
                mx - s * width, my + c * width,
                tipX, tipY,
                mx + s * width, my - c * width
            ]).fill({ color, alpha });
        };

        const len = 9 + Math.random() * 7;
        g.circle(mx, my, 5 + Math.random() * 2).fill({ color: 0xff7a1a, alpha: 0.25 });
        cone(len, 3.6, 0xff7a1a, 0.85);
        cone(len * 0.7, 2.3, 0xffc24a, 0.95);
        cone(len * 0.4, 1.2, 0xfff6d0, 1);

        // Chispas sueltas
        for (let k = 0; k < 2; k++) {
            const d = 4 + Math.random() * len;
            const side = (Math.random() - 0.5) * 6;
            g.rect(mx + c * d - s * side, my + s * d + c * side, 1, 1).fill(0xffe08a);
        }
    }

    // Punto de la mira visto desde la boca del arma: limitado a MAX_AIM y
    // nunca más cerca que `min` (si la mira está encima del arma)
    aimTarget(min = 10) {
        const p = this.player;
        let dx = p.aimX - p.muzzleX;
        let dy = p.aimY - p.muzzleY;
        let d = Math.hypot(dx, dy);
        // Mira detrás de la boca (entre la mano y el cañón): usar el ángulo
        if (d < min || dx * Math.cos(p.aimAngle) + dy * Math.sin(p.aimAngle) <= 0) {
            dx = Math.cos(p.aimAngle) * min;
            dy = Math.sin(p.aimAngle) * min;
            d = min;
        } else if (d > MAX_AIM) {
            dx *= MAX_AIM / d;
            dy *= MAX_AIM / d;
            d = MAX_AIM;
        }
        return { x: p.muzzleX + dx, y: p.muzzleY + dy, dist: d };
    }

    // Proyectil que termina EXACTAMENTE en la mira: la posición se
    // calcula con la fórmula del tiro (no paso a paso), así no se acumula
    // error y al terminar su tiempo está justo en el punto apuntado
    launch(type, speed, gravity, spread, extra) {
        const p = this.player;
        const target = this.aimTarget();
        let tx = target.x;
        let ty = target.y;
        // Un poquito de dispersión lateral (proporcional a la distancia)
        if (spread) {
            const a = (Math.random() - 0.5) * spread;
            const ox = tx - p.muzzleX;
            const oy = ty - p.muzzleY;
            tx = p.muzzleX + ox * Math.cos(a) - oy * Math.sin(a);
            ty = p.muzzleY + ox * Math.sin(a) + oy * Math.cos(a);
        }
        const shot = aimShot(p.muzzleX, p.muzzleY, tx, ty, speed, gravity);
        const pr = {
            type,
            sx: p.muzzleX, sy: p.muzzleY,
            x: p.muzzleX, y: p.muzzleY,
            vx0: shot.vx, vy0: shot.vy,
            vx: shot.vx, vy: shot.vy,
            tx, ty,
            gravity,
            t: 0,
            life: shot.time,
            spin: 0,
            ...extra
        };
        this.projectiles.push(pr);
        return pr;
    }

    // Disparo del láser cortador. Con pincel más grande la bola de plasma
    // es más gruesa, hace agujeros más grandes y pega más fuerte.
    fireDig(radius = 24) {
        const p = this.player;
        const angle = p.aimAngle;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const power = laserPower(radius);
        const digRadius = DIG_RADIUS * (0.55 + power * 0.45);

        this.launch('dig', DIG_SPEED, 0, 0.012, {
            power,
            digRadius,
            damage: DIG_DAMAGE * (0.5 + power * 0.5)
        });

        // Si la punta del arma ya está dentro de la roca, rompe ahí mismo
        const cell = this.terrain.getLoadedCell(Math.floor(p.muzzleX / CELL_SIZE), Math.floor(p.muzzleY / CELL_SIZE));
        if (cell > 0) {
            this.projectiles.pop();
            this.digImpact(p.muzzleX, p.muzzleY, c, s, { radius: digRadius });
        }

        // Destello de luz en la boca del arma
        this.muzzleFlash = MUZZLE_FLASH_TIME;

        // Retroceso: la mira tiembla un poco (más con más potencia)
        this.shake = Math.min(0.22 + power * 0.05, this.shake + 0.04 + power * 0.02);
        // Disparo del AR15 (con un poco de variación para que no suene igual)
        sound.play('gun_ar15', { pitch: 0.97 + Math.random() * 0.06 });
    }

    // Rompe roca donde pega un disparo (cortador o perdigón)
    //   radius  tamaño del agujero
    //   pellet  perdigón: menos esquirlas y su propio sonido
    digImpact(x, y, dirX, dirY, { radius = DIG_RADIUS, pellet = false } = {}) {
        const terrain = this.terrain;

        // Centro un poco adentro de la pared
        const inset = Math.min(10, 2 + radius * 0.25);
        const cx = x + dirX * inset;
        const cy = y + dirY * inset;

        // Color de lo que se rompe (para las esquirlas)
        const mat = terrain.getLoadedCell(Math.floor(cx / CELL_SIZE), Math.floor(cy / CELL_SIZE));
        const element = byId[mat > 0 ? mat : 1];
        const palette = element?.palette ?? ['#384858'];

        const destroyed = terrain.destroyCircle(cx, cy, radius);

        if (pellet) {
            // Perdigón: un par de esquirlas, chispa chica y "tac" en la roca
            for (let k = 0; k < 2; k++) {
                const a = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 2;
                const v = 60 + Math.random() * 140;
                this.debris.push({
                    kind: 'chip', x: cx, y: cy,
                    vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
                    life: 0.4 + Math.random() * 0.4, max: 0.8, size: 2,
                    color: Number.parseInt(palette[Math.floor(Math.random() * palette.length)].slice(1, 7), 16)
                });
            }
            this.debris.push({ kind: 'flash', x, y, vx: 0, vy: 0, life: 0.08, max: 0.08, size: 5, color: 0xffb050 });
            // Aliento de dragón: salpicón de fuego que rebota en la pared
            // y calienta la roca (madera, aceite, pólvora... se encienden)
            this.fireBurst(x, y, -dirX * 90, -dirY * 90, 4, 1);
            this.sim.heatArea?.(cx, cy, 10, PELLET_HEAT);
            // Vidrio, hielo, madera, metal...: su propio sonido; roca: "tac"
            if (!(mat > 0 && playBreak(element, cx, cy, 0.7))) {
                sound.play('pellet_hit', { x: cx, y: cy, pitch: 0.9 + Math.random() * 0.25 });
            }
            return;
        }

        if (destroyed > 0) {
            // Esquirlas que rebotan hacia el tirador
            const n = Math.min(10, 3 + destroyed);
            for (let k = 0; k < n; k++) {
                const a = Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 2.4;
                const v = 80 + Math.random() * 180;
                this.debris.push({
                    kind: 'chip',
                    x: cx + (Math.random() - 0.5) * 8,
                    y: cy + (Math.random() - 0.5) * 8,
                    vx: Math.cos(a) * v,
                    vy: Math.sin(a) * v - 60,
                    life: 0.6 + Math.random() * 0.6,
                    max: 1.2,
                    size: Math.random() < 0.3 ? 3 : 2,
                    color: Number.parseInt(palette[Math.floor(Math.random() * palette.length)].slice(1, 7), 16)
                });
            }

            // Nube de polvo
            for (let k = 0; k < 3; k++) {
                this.debris.push({
                    kind: 'dust',
                    x: cx - dirX * 4 + (Math.random() - 0.5) * 10,
                    y: cy - dirY * 4 + (Math.random() - 0.5) * 10,
                    vx: -dirX * 20 + (Math.random() - 0.5) * 30,
                    vy: -dirY * 20 - 10 - Math.random() * 15,
                    life: 0.5 + Math.random() * 0.4,
                    max: 0.9,
                    size: 4 + Math.random() * 4,
                    color: 0x8a96a6
                });
            }

            // Material con sonido propio (vidrio, hielo...); si no, roca.
            // Agujeros grandes: derrumbe más grave
            if (!(mat > 0 && playBreak(element, cx, cy, Math.min(1, 0.6 + destroyed / 20)))) {
                sound.play('dig', { x: cx, y: cy, volume: Math.min(1, 0.5 + destroyed / 16), pitch: Math.max(0.7, 1.15 - radius / 60) });
            }
        } else {
            sound.play('impact_solid', { x: cx, y: cy, volume: 0.3, pitch: 1.6 });
        }

        // Destello del impacto: chispas (pixelfx) que rebotan hacia el
        // tirador; sin animaciones, el destello dibujado de siempre
        const sparks = vfx.spawn('spark', x, y, {
            rotation: Math.atan2(-dirY, -dirX) + (Math.random() - 0.5) * 0.6,
            scale: 0.7 + Math.random() * 0.2,
            light: false
        });
        if (!sparks) {
            this.debris.push({ kind: 'flash', x, y, vx: 0, vy: 0, life: 0.09, max: 0.09, size: 7, color: 0xffd27a });
        }
        this.lastImpact = { x, y, time: 0.08 };
    }

    // Explosión dibujada (granadas e hidrógeno): fuego, humo, escombros
    // dirX, dirY (opcional): hacia dónde iba el proyectil. El ancla del
    // efecto es la base de polvo: se apoya contra la superficie más
    // cercana (rotando el sprite) o, en el aire, del lado opuesto al
    // tirador. Llamar ANTES de romper el terreno (si no, ve el cráter).
    explosionFx(x, y, power, dirX = 0, dirY = 0, surface = this.findSurface(x, y)) {
        const scale = Math.max(0.45, Math.min(1.3, 0.42 * power + 0.18));
        const reach = 34 * scale; // distancia de la base de polvo al centro de la bola

        let nx = 0;
        let ny = 1;        // sin datos: polvo abajo (como antes)
        let dist = reach;
        if (surface) {
            nx = surface.x;
            ny = surface.y;
            dist = Math.min(reach, surface.dist);
        } else if (dirX || dirY) {
            const len = Math.hypot(dirX, dirY);
            nx = dirX / len;
            ny = dirY / len;
        }

        // El "abajo" del sprite (+y) apunta hacia la superficie
        vfx.spawn('explosion', x + nx * dist, y + ny * dist, {
            scale,
            rotation: Math.atan2(ny, nx) - Math.PI / 2
        });
        vfx.hitStop(0.035 + 0.03 * Math.min(2, power));
    }

    // Dirección (promedio) hacia el terreno sólido alrededor de (x, y),
    // y a qué distancia está el más cercano. null si no hay nada cerca.
    findSurface(x, y, maxDist = 44) {
        const terrain = this.terrain;
        let sx = 0;
        let sy = 0;
        let nearest = Infinity;
        for (let k = 0; k < 16; k++) {
            const a = (k / 16) * Math.PI * 2;
            const c = Math.cos(a);
            const s = Math.sin(a);
            for (let d = 3; d <= maxDist; d += 4) {
                if (terrain.getLoadedCell(Math.floor((x + c * d) / CELL_SIZE), Math.floor((y + s * d) / CELL_SIZE)) > 0) {
                    const w = 1 / d;
                    sx += c * w;
                    sy += s * w;
                    nearest = Math.min(nearest, d);
                    break;
                }
            }
        }
        const len = Math.hypot(sx, sy);
        if (nearest === Infinity || len < 1e-4) return null;
        return { x: sx / len, y: sy / len, dist: nearest };
    }

    updateDebris(dt) {
        const g = this.graphics;
        const terrain = this.terrain;
        const list = this.debris;

        if (this.lastImpact) {
            this.lastImpact.time -= dt;
            if (this.lastImpact.time <= 0) this.lastImpact = null;
        }

        for (let k = list.length - 1; k >= 0; k--) {
            const d = list[k];
            d.life -= dt;
            if (d.life <= 0) {
                list.splice(k, 1);
                continue;
            }

            const f = d.life / d.max;

            if (d.kind === 'chip') {
                d.vy += 650 * dt;
                const nx = d.x + d.vx * dt;
                const ny = d.y + d.vy * dt;
                // Rebote contra la roca
                if (terrain.getLoadedCell(Math.floor(nx / CELL_SIZE), Math.floor(ny / CELL_SIZE)) !== 0) {
                    d.vx *= -0.35;
                    d.vy *= -0.35;
                } else {
                    d.x = nx;
                    d.y = ny;
                }
                g.rect(Math.round(d.x), Math.round(d.y), d.size, d.size).fill({ color: d.color, alpha: Math.min(1, f * 2) });
            } else if (d.kind === 'dust') {
                d.x += d.vx * dt;
                d.y += d.vy * dt;
                // Frenado igual a cualquier FPS (antes *0.94 por frame:
                // a 240 FPS el polvo se frenaba 4 veces más rápido)
                const slow = Math.pow(0.94, dt * 60);
                d.vx *= slow;
                d.vy *= slow;
                g.circle(d.x, d.y, d.size * (1.6 - f * 0.6)).fill({ color: d.color, alpha: 0.22 * f });
            } else if (d.kind === 'ember') {
                // Brasa: frena por el aire, cae un poco y se apaga
                // (amarillo -> naranja -> rojo -> ceniza)
                const slow = Math.pow(0.12, dt);
                d.vx *= slow;
                d.vy = d.vy * slow + 220 * dt;
                d.x += d.vx * dt;
                d.y += d.vy * dt;
                if (terrain.getLoadedCell(Math.floor(d.x / CELL_SIZE), Math.floor(d.y / CELL_SIZE)) !== 0) {
                    d.vx = 0;
                    d.vy = 0;
                    d.life = Math.min(d.life, 0.12);
                }
                const color = fireColor(f);
                g.circle(d.x, d.y, d.size * 2.6).fill({ color, alpha: 0.16 * f });
                g.circle(d.x, d.y, d.size * (0.55 + f * 0.6)).fill({ color, alpha: Math.min(1, f * 1.8) });
            } else if (d.kind === 'flame') {
                // Lengua de fuego: frena rápido, sube y se agranda
                const slow = Math.pow(0.02, dt);
                d.vx *= slow;
                d.vy = d.vy * slow - 70 * dt;
                d.x += d.vx * dt;
                d.y += d.vy * dt;
                const r = d.size * (1.7 - f * 0.9);
                const color = fireColor(f);
                g.circle(d.x, d.y, r * 1.7).fill({ color, alpha: 0.12 * f });
                g.circle(d.x, d.y, r).fill({ color, alpha: 0.6 * f });
                if (f > 0.55) g.circle(d.x, d.y, r * 0.45).fill({ color: 0xfff6d8, alpha: (f - 0.55) * 1.6 });
            } else {
                g.circle(d.x, d.y, d.size * (1.5 - f)).fill({ color: d.color, alpha: 0.8 * f });
                g.circle(d.x, d.y, d.size * 0.5).fill({ color: 0xffffff, alpha: f });
            }
        }

        // Límite por si se mantiene el click mucho tiempo
        if (list.length > 500) list.splice(0, list.length - 500);
    }

    // -----------------------------------------------------------------
    // CHORRO DE PARTÍCULAS
    // -----------------------------------------------------------------

    fireStream(dt, radius) {
        const p = this.player;
        const element = this.tool.element;
        // Caudal y velocidad: menú -> Partículas (multiplicadores)
        const rate = (32 + radius * 1.15) * (settings.streamRate ?? 1);

        this.carry += rate * dt;
        const count = Math.floor(this.carry);
        this.carry -= count;

        const speed = (STREAM_SPEED[element.state] ?? 6) * (settings.streamSpeed ?? 1);
        const gas = element.state === 'gas';
        const jitter = Math.min(8, radius * 0.18);

        // Líquidos y polvos caen con gravedad: se tiran en arco para que el
        // chorro llegue justo a la mira (y ahí salpique). Los gases flotan:
        // salen en línea recta hacia la mira.
        const target = this.aimTarget(12);
        const gravity = PARTICLE_GRAVITY * (settings.particleGravity ?? 1);
        // Tamaño de la "mancha" alrededor de la mira (crece con el pincel)
        const splash = Math.min(14, 2 + radius * 0.15);

        for (let n = 0; n < count; n++) {
            let vx;
            let vy;
            if (gas) {
                const angle = Math.atan2(target.y - p.muzzleY, target.x - p.muzzleX) + (Math.random() - 0.5) * 0.25;
                const s = speed * (0.9 + Math.random() * 0.2);
                vx = Math.cos(angle) * s;
                vy = Math.sin(angle) * s;
            } else {
                const a = Math.random() * Math.PI * 2;
                const r = Math.sqrt(Math.random()) * splash;
                const shot = aimShot(p.muzzleX, p.muzzleY,
                    target.x + Math.cos(a) * r, target.y + Math.sin(a) * r,
                    speed * METER * (0.95 + Math.random() * 0.1), gravity);
                vx = shot.vx / METER;
                vy = shot.vy / METER;
            }

            const sp = Math.hypot(vx, vy) || 1;
            const cos = vx / sp;
            const sin = vy / sp;
            const side = (Math.random() - 0.5) * jitter;
            const ahead = 4 + Math.random() * 6;

            const x = p.muzzleX + cos * ahead - sin * side;
            const y = p.muzzleY + sin * ahead + cos * side;

            const cell = this.terrain.getLoadedCell(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE));
            if (cell !== 0) continue;

            spawnParticle(element, x, y, undefined, vx, vy);
        }

        p.drawMuzzle(this.color, 0.7);
        sound.play(shootSound(element), {
            volume: 0.55,
            pitch: 0.9 + Math.random() * 0.2
        });
    }

    // -----------------------------------------------------------------
    // PROYECTILES (bloques sólidos y granadas)
    // -----------------------------------------------------------------

    fireBolt(radius) {
        const p = this.player;
        const element = this.tool.element;
        const palette = element.palette ?? ['#888888'];

        // Vuela en arco y el bloque se forma justo en la mira
        this.launch('bolt', 540, 320, 0, {
            element,
            size: Math.max(6, Math.min(20, radius * 0.45)),
            color: Number.parseInt(palette[Math.min(2, palette.length - 1)].slice(1, 7), 16)
        });

        p.drawMuzzle(this.color, 1);
        this.muzzleFx(0.55);
        sound.play('shoot_solid', { pitch: 0.85 + Math.random() * 0.3 });
    }

    fireGrenade(radius) {
        const p = this.player;

        // Se tira en arco y explota justo en la mira (o antes, si choca)
        this.launch('grenade', 440, 700, 0, {
            power: Math.max(0.6, radius / 28)
        });

        p.drawMuzzle(0xffc23d, 1.3);
        this.muzzleFx(0.7);
        sound.play('shoot_grenade');
    }

    // Fogonazo animado en la boca del arma (sigue al arma mientras dura)
    muzzleFx(scale) {
        const p = this.player;
        vfx.spawn('muzzle', p.muzzleX, p.muzzleY, {
            rotation: p.aimAngle,
            scale,
            follow: (fx) => {
                if (fx.t > 0.12) return; // después el humo queda en el aire
                fx.sprite.position.set(Math.round(p.muzzleX), Math.round(p.muzzleY));
                fx.sprite.rotation = p.aimAngle;
            }
        });
    }

    updateProjectiles(dt, radius) {
        const g = this.graphics;
        const terrain = this.terrain;

        // Tramos que recorrieron las balas este frame (para empujar los
        // líquidos que atraviesan): 7 números por bala, sin crear objetos
        const segs = this.shotSegs ?? (this.shotSegs = new Float32Array(7 * 96));
        let segCount = 0;

        for (let k = this.projectiles.length - 1; k >= 0; k--) {
            const pr = this.projectiles[k];
            const segX0 = pr.x;
            const segY0 = pr.y;
            // No pasarse del final: el último paso llega justo a la mira
            const step = Math.min(dt, pr.life);
            const t0 = pr.t;
            pr.life -= step;
            pr.t += step;
            pr.spin += dt * 14;
            pr.vy = pr.vy0 + pr.gravity * pr.t;

            // Avanzar de a pasitos para no atravesar paredes finas
            const dist = Math.hypot(pr.vx, pr.vy) * step;
            const steps = Math.max(1, Math.ceil(dist / 3));
            let done = false;

            for (let s = 0; s < steps && !done; s++) {
                // Posición exacta del tiro en ese instante
                const t = t0 + step * (s + 1) / steps;
                const nx = pr.sx + pr.vx0 * t;
                const ny = pr.sy + pr.vy0 * t + 0.5 * pr.gravity * t * t;

                const enemy = this.enemies.hitTest(nx, ny, pr.type === 'pellet' ? PELLET_HIT_RADIUS : 2);
                if (enemy) {
                    if (pr.type === 'bolt') this.enemies.bolt(enemy, pr.element, pr.vx, pr.vy);
                    else if (pr.type === 'dig') this.digHitEnemy(enemy, nx, ny, pr);
                    else if (pr.type === 'pellet') this.pelletHitEnemy(enemy, nx, ny, pr);
                    else this.detonate(nx, ny, pr.power, pr.vx, pr.vy);
                    done = true;
                    break;
                }

                const cell = terrain.getLoadedCell(Math.floor(nx / CELL_SIZE), Math.floor(ny / CELL_SIZE));
                if (cell !== 0) {
                    if (pr.type === 'dig' || pr.type === 'pellet') {
                        const sp = Math.hypot(pr.vx, pr.vy) || 1;
                        this.digImpact(pr.x, pr.y, pr.vx / sp, pr.vy / sp, pr.type === 'pellet'
                            ? { radius: PELLET_DIG, pellet: true }
                            : { radius: pr.digRadius });
                    } else if (pr.type === 'bolt') {
                        // El bloque se forma en el último lugar libre
                        this.sim.paintBrush(pr.element.key, pr.x, pr.y, pr.size);
                        vfx.spawn('impact', pr.x, pr.y, {
                            rotation: Math.atan2(pr.vy, pr.vx),
                            scale: 0.6,
                            tint: pr.color | 0x404040
                        });
                        sound.play('impact_solid', { x: pr.x, y: pr.y, pitch: 0.9 + Math.random() * 0.2 });
                    } else {
                        this.detonate(pr.x, pr.y, pr.power, pr.vx, pr.vy);
                    }
                    done = true;
                    break;
                }

                pr.x = nx;
                pr.y = ny;
            }

            // Llegó a la mira sin chocar: termina ahí mismo
            if (!done && pr.life <= 0) {
                pr.x = pr.tx;
                pr.y = pr.ty;
                if (pr.type === 'grenade') {
                    this.detonate(pr.x, pr.y, pr.power, pr.vx, pr.vy);
                } else if (pr.type === 'bolt') {
                    // El bloque se forma en el punto apuntado
                    this.sim.paintBrush(pr.element.key, pr.x, pr.y, pr.size);
                    vfx.spawn('impact', pr.x, pr.y, { scale: 0.5, tint: pr.color | 0x404040 });
                    sound.play('impact_solid', { x: pr.x, y: pr.y, volume: 0.6, pitch: 1.1 });
                } else if (pr.type === 'dig') {
                    // El plasma se apaga en la mira con un destello chico
                    this.debris.push({ kind: 'flash', x: pr.x, y: pr.y, vx: 0, vy: 0, life: 0.08, max: 0.08, size: 3 + pr.power * 2, color: 0xffb060 });
                } else if (pr.type === 'pellet') {
                    // El perdigón termina en la mira: se apaga en una
                    // bocanada de fuego y unas brasas
                    this.fireBurst(pr.x, pr.y, pr.vx * 0.08, pr.vy * 0.08, 3, 1);
                }
                done = true;
            }

            // Perdigones y balas del AR15: anotar el tramo recorrido
            if ((pr.type === 'pellet' || pr.type === 'dig') && segCount < 96) {
                const sp = Math.hypot(pr.vx, pr.vy) || 1;
                const o = segCount * 7;
                segs[o] = segX0;
                segs[o + 1] = segY0;
                segs[o + 2] = pr.x;
                segs[o + 3] = pr.y;
                segs[o + 4] = pr.vx / sp;
                segs[o + 5] = pr.vy / sp;
                segs[o + 6] = pr.type === 'pellet' ? SHOT_PUSH_PELLET : SHOT_PUSH_BULLET;
                segCount++;
            }

            if (done) {
                this.projectiles.splice(k, 1);
                continue;
            }

            // Dibujo
            if (pr.type === 'dig') {
                // Bola de plasma con estela (más gruesa con más potencia)
                const k = Math.sqrt(pr.power ?? 1);
                const sp = Math.hypot(pr.vx, pr.vy) || 1;
                const tx = pr.x - pr.vx / sp * 14 * k;
                const ty = pr.y - pr.vy / sp * 14 * k;
                g.moveTo(tx, ty).lineTo(pr.x, pr.y).stroke({ width: 4 * k, color: 0xff7a1a, alpha: 0.35 });
                g.moveTo(tx, ty).lineTo(pr.x, pr.y).stroke({ width: 1.6 * k, color: 0xffd27a, alpha: 0.9 });
                g.circle(pr.x, pr.y, 2.4 * k).fill(0xfff6d0);
            } else if (pr.type === 'pellet') {
                // Perdigón de aliento de dragón: bola de fuego con estela
                const sp = Math.hypot(pr.vx, pr.vy) || 1;
                const ux = pr.vx / sp;
                const uy = pr.vy / sp;
                g.moveTo(pr.x - ux * 20, pr.y - uy * 20).lineTo(pr.x, pr.y)
                    .stroke({ width: 4.5, color: 0xff4a10, alpha: 0.3 });
                g.moveTo(pr.x - ux * 13, pr.y - uy * 13).lineTo(pr.x, pr.y)
                    .stroke({ width: 2.2, color: 0xffa030, alpha: 0.9 });
                g.circle(pr.x, pr.y, 1.8).fill(0xfff2c0);
                // Va soltando brasas (igual a cualquier FPS)
                if (Math.random() < dt * 45) {
                    this.debris.push({
                        kind: 'ember', x: pr.x - ux * 6, y: pr.y - uy * 6,
                        vx: pr.vx * 0.04 + (Math.random() - 0.5) * 50,
                        vy: pr.vy * 0.04 + (Math.random() - 0.5) * 50,
                        life: 0.25 + Math.random() * 0.3, max: 0.55, size: 1.1 + Math.random() * 0.6
                    });
                }
            } else if (pr.type === 'bolt') {
                const s = 3.5;
                const c = Math.cos(pr.spin) * s;
                const d = Math.sin(pr.spin) * s;
                g.poly([pr.x + c, pr.y + d, pr.x - d, pr.y + c, pr.x - c, pr.y - d, pr.x + d, pr.y - c])
                    .fill(pr.color)
                    .stroke({ width: 1, color: 0x05080f, alpha: 0.7 });
            } else {
                const blink = Math.floor(pr.life * 10) % 2 === 0;
                g.circle(pr.x, pr.y, 4).fill(0x3a3f2a).stroke({ width: 1, color: 0x05080f });
                g.circle(pr.x, pr.y - 1, 1.6).fill(blink ? 0xff4030 : 0xffc23d);
            }
        }

        // Los líquidos, polvos y gases que atravesaron las balas reaccionan
        if (segCount > 0) this.shotThroughFluids(segCount);
    }

    // Empuja las partículas que cruzaron las balas (particles.js) y, si
    // fue un líquido, salpica con su sonido
    shotThroughFluids(segCount) {
        const hits = shotImpulse(this.shotSegs, segCount);
        if (hits === 0 || !shotHit.liquid) return;
        const now = performance.now();
        if (now - (this.lastSplash ?? 0) < 90) return;
        this.lastSplash = now;
        const viscous = byId[shotHit.liquid]?.flags === 'viscous';
        sound.play(viscous ? 'spit_splat' : 'react_wet', {
            x: shotHit.x, y: shotHit.y,
            volume: Math.min(0.8, 0.3 + hits * 0.03),
            pitch: (viscous ? 0.7 : 1.15) + Math.random() * 0.15
        });
    }

    detonate(x, y, power, dirX = 0, dirY = 0) {
        // La superficie se busca antes de que la explosión rompa el terreno
        const surface = this.findSurface(x, y);
        this.sim.explode(x, y, power);
        this.enemies.explosion(x, y, power);
        sound.play('explosion', { x, y, pitch: 1.15 - Math.min(0.4, power * 0.15) });
        this.shake = Math.min(1, this.shake + 0.5 * power);
        this.explosionFx(x, y, power, dirX, dirY, surface);
    }

    // -----------------------------------------------------------------
    // RAYOS
    // -----------------------------------------------------------------

    fireBeam(dt, radius = 24) {
        const p = this.player;
        const id = this.tool.id;
        const g = this.graphics;
        const terrain = this.terrain;

        const x0 = p.muzzleX;
        const y0 = p.muzzleY;

        // Hasta dónde llega: exactamente hasta la mira, o hasta el primer
        // sólido si hay una pared antes
        const target = this.aimTarget(6);
        const cos = (target.x - x0) / target.dist;
        const sin = (target.y - y0) / target.dist;
        let len = target.dist;
        for (let d = 0; d < target.dist; d += 3) {
            const cell = terrain.getLoadedCell(Math.floor((x0 + cos * d) / CELL_SIZE), Math.floor((y0 + sin * d) / CELL_SIZE));
            if (cell !== 0) {
                len = d;
                break;
            }
        }

        const x1 = x0 + cos * len;
        const y1 = y0 + sin * len;
        const sim = this.sim;
        const enemies = this.enemies;

        // Potencia según el pincel: área de efecto, daño y grosor
        const power = laserPower(radius);
        const area = Math.max(5, Math.min(56, 14 * power));
        const dmg = 0.4 + power * 0.6;
        const thick = 2 + power * 3;

        if (id === 'heat') {
            sim.heatArea(x1, y1, area, 900 * dt * Math.sqrt(power));
            sim.heatArea((x0 + x1) / 2, (y0 + y1) / 2, area * 0.7, 300 * dt);
            enemies.forEachOnRay(x0, y0, x1, y1, (e) => {
                enemies.applyStatus(e, 'burn', 2);
                enemies.hurt(e, 22 * dt * dmg, { silent: true });
            }, thick);
        } else if (id === 'cold') {
            sim.heatArea(x1, y1, area, -400 * dt * Math.sqrt(power));
            sim.heatArea((x0 + x1) / 2, (y0 + y1) / 2, area * 0.7, -150 * dt);
            enemies.forEachOnRay(x0, y0, x1, y1, (e) => {
                enemies.addChill(e, 1.1 * dt * dmg);
                enemies.hurt(e, 3 * dt * dmg, { silent: true });
            }, thick);
        } else if (id === 'erase') {
            // Rompe más con más potencia
            sim.eraseBrush(x1, y1, Math.max(4, Math.min(42, 9 * power)));
            enemies.forEachOnRay(x0, y0, x1, y1, (e) => {
                enemies.hurt(e, 70 * dt * dmg, { silent: true });
                e.flash = 0.05;
                if (!e.erasing) {
                    e.erasing = true;
                    enemies.label(e, '¡DESINTEGRANDO!', 0xff6b8a);
                }
                sound.play('enemy_hurt', { x: e.x, y: e.y, channel: e.id, pitch: 1.3 });
            }, thick);
        }

        // Dibujo: rayo con ondulación y chispas en la punta
        this.beamPhase += dt * 40;
        const color = this.color;
        const core = id === 'erase' ? 0xffd6dc : id === 'cold' ? 0xe6fbff : 0xfff0c0;
        const segments = Math.max(2, Math.floor(len / 10));

        const pts = [];
        for (let s = 0; s <= segments; s++) {
            const t = s / segments;
            const wave = Math.sin(this.beamPhase + t * 12) * (id === 'erase' ? 1.6 : 1) * Math.min(1, t * 4) * Math.sqrt(power);
            pts.push(x0 + cos * len * t - sin * wave, y0 + sin * len * t + cos * wave);
        }

        // Grosor proporcional a la potencia
        const w = Math.sqrt(power);
        g.poly(pts, false).stroke({ width: 6 * w * w, color, alpha: 0.25 });
        g.poly(pts, false).stroke({ width: 2.5 * w * 1.3, color, alpha: 0.8 });
        g.poly(pts, false).stroke({ width: Math.max(1, w), color: core, alpha: 1 });

        const sparks = Math.round(3 + power * 2);
        for (let k = 0; k < sparks; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = (2 + Math.random() * 7) * w;
            g.circle(x1 + Math.cos(a) * r, y1 + Math.sin(a) * r, 1 + Math.random()).fill({ color, alpha: 0.9 });
        }
        g.circle(x1, y1, (4 + Math.random() * 2) * w).fill({ color: core, alpha: 0.6 });

        p.drawMuzzle(color, 0.8);
        return id;
    }

    // -----------------------------------------------------------------
    // ESCOPETA
    // -----------------------------------------------------------------
    // Un disparo = SHOTGUN_PELLETS perdigones en abanico. El pincel elige
    // la dispersión: chico = todos juntos (lejos y preciso), grande =
    // abanico ancho (cerca, barre todo). Cada perdigón termina a la
    // distancia de la mira, rompe un poco de roca y lastima criaturas.
    // Sonido real: estampido, bombeo (pump) y el cartucho que cae.

    fireShotgun(radius) {
        const p = this.player;
        this.shotId = (this.shotId ?? 0) + 1;
        const spread = shotgunSpread(radius);
        const target = this.aimTarget(30);
        const ox = target.x - p.muzzleX;
        const oy = target.y - p.muzzleY;

        for (let n = 0; n < SHOTGUN_PELLETS; n++) {
            // Repartidos parejo en el abanico + un poco de azar
            const a = ((n + 0.5) / SHOTGUN_PELLETS - 0.5) * spread + (Math.random() - 0.5) * spread / SHOTGUN_PELLETS;
            const reach = 0.94 + Math.random() * 0.12;
            const tx = p.muzzleX + (ox * Math.cos(a) - oy * Math.sin(a)) * reach;
            const ty = p.muzzleY + (ox * Math.sin(a) + oy * Math.cos(a)) * reach;
            const shot = aimShot(p.muzzleX, p.muzzleY, tx, ty, PELLET_SPEED * (0.95 + Math.random() * 0.1), 0);
            this.projectiles.push({
                type: 'pellet',
                sx: p.muzzleX, sy: p.muzzleY, x: p.muzzleX, y: p.muzzleY,
                vx0: shot.vx, vy0: shot.vy, vx: shot.vx, vy: shot.vy,
                tx, ty, gravity: 0, t: 0, life: shot.time, spin: 0
            });
        }

        // Fogonazo grande, humo, temblor y retroceso
        p.drawMuzzle(0xffd27a, 1.6);
        this.muzzleFx(1.05);
        this.muzzleFlash = MUZZLE_FLASH_TIME * 1.8;
        this.shake = Math.min(1, this.shake + 0.4);
        p.vx -= Math.cos(p.aimAngle) * 140;
        if (Math.sin(p.aimAngle) > 0.5) p.vy -= Math.sin(p.aimAngle) * 120; // tiro hacia abajo: empuja hacia arriba

        // Aliento de dragón: llamarada en abanico desde la boca del arma
        this.dragonBreath(Math.atan2(oy, ox), spread);

        // Estampido (sonds/shotgun.mp3) + golpe grave. En un lugar
        // cerrado suena apagado y retumba; en pasillos o al aire, normal.
        const room = this.enclosure();
        sound.play('gun_shotgun', { pitch: 0.97 + Math.random() * 0.05, volume: 1.7, room });
        sound.play('shotgun_thump', { volume: 0.9 + room * 0.5, pitch: 1 - room * 0.12 + Math.random() * 0.04, room });

        // Bombeo (sonds/pump.mp3) y cartucho que cae: el próximo tiro
        // recién sale cuando termina el bombeo (SHOTGUN_COOLDOWN)
        this.pending.push({ t: 0.36, run: () => sound.play('gun_pump', { pitch: 0.98 + Math.random() * 0.04 }) });
        this.pending.push({
            t: 0.66,
            run: () => sound.play('shell_drop', { x: p.x - Math.cos(p.aimAngle) * 10, y: p.y + 10, pitch: 0.9 + Math.random() * 0.2 })
        });
    }

    pelletHitEnemy(e, x, y, pr) {
        // silent: un solo quejido por disparo aunque peguen varios
        const first = (e.pelletHurtAt ?? -1) !== this.shotId;
        this.enemies.hurt(e, PELLET_DAMAGE, { silent: !first });
        e.pelletHurtAt = this.shotId;
        e.flash = Math.max(e.flash ?? 0, 0.1);
        e.kvx += pr.vx * PELLET_KNOCKBACK;
        e.kvy += pr.vy * PELLET_KNOCKBACK;
        // Aliento de dragón: lo prende fuego
        if (first) this.enemies.applyStatus(e, 'burn', PELLET_BURN);
        this.debris.push({ kind: 'flash', x, y, vx: 0, vy: 0, life: 0.08, max: 0.08, size: 6, color: 0xffb050 });
        this.fireBurst(x, y, pr.vx * 0.05, pr.vy * 0.05, 4, 1);
        sound.play('react_hit', { x, y, pitch: 0.95 + Math.random() * 0.2 });
    }

    // ¿Qué tan encerrado está el jugador? 0 = abierto (pasillo, caverna
    // grande), 1 = habitación cerrada. Rayos en todas direcciones: cuenta
    // cuántos llegan lejos sin tocar roca.
    enclosure() {
        const p = this.player;
        const terrain = this.terrain;
        const x0 = p.x;
        const y0 = p.y - 6;
        let open = 0;
        let total = 0;
        for (let k = 0; k < ROOM_RAYS; k++) {
            const a = (k / ROOM_RAYS) * Math.PI * 2;
            const c = Math.cos(a);
            const s = Math.sin(a);
            let d = 8;
            for (; d < ROOM_OPEN_DIST; d += 6) {
                if (terrain.getLoadedCell(Math.floor((x0 + c * d) / CELL_SIZE), Math.floor((y0 + s * d) / CELL_SIZE)) !== 0) break;
            }
            if (d >= ROOM_OPEN_DIST) open++;
            total += Math.min(d, ROOM_OPEN_DIST);
        }
        // 0 salidas = cerrado del todo; 3 o más = abierto
        const closed = Math.max(0, 1 - open / 3);
        // Cuanto más chica la habitación, más retumba
        const small = 1 - (total / ROOM_RAYS) / ROOM_OPEN_DIST;
        return closed * Math.min(1, 0.55 + small * 0.7);
    }

    // Llamarada del cartucho de aliento de dragón: lenguas de fuego que
    // salen en abanico, muchas brasas que vuelan lejos y un poco de humo
    dragonBreath(angle, spread) {
        const p = this.player;
        const mx = p.muzzleX;
        const my = p.muzzleY;
        const cone = Math.max(0.3, spread * 1.25);

        // Lenguas de fuego (cerca del arma)
        for (let k = 0; k < 14; k++) {
            const a = angle + (Math.random() - 0.5) * cone;
            const v = 180 + Math.random() * 520;
            const ahead = 4 + Math.random() * 10;
            this.debris.push({
                kind: 'flame',
                x: mx + Math.cos(a) * ahead, y: my + Math.sin(a) * ahead,
                vx: Math.cos(a) * v + p.vx * 0.3, vy: Math.sin(a) * v + p.vy * 0.3,
                life: 0.22 + Math.random() * 0.22, max: 0.44,
                size: 3.5 + Math.random() * 4.5
            });
        }

        // Brasas (vuelan lejos y caen despacio)
        for (let k = 0; k < 46; k++) {
            const a = angle + (Math.random() - 0.5) * cone * 1.15;
            const v = 260 + Math.random() * 900;
            this.debris.push({
                kind: 'ember',
                x: mx + Math.cos(a) * 6, y: my + Math.sin(a) * 6,
                vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                life: 0.35 + Math.random() * 0.75, max: 1.1,
                size: 0.9 + Math.random() * 1.3
            });
        }

        // Humo
        for (let k = 0; k < 4; k++) {
            const a = angle + (Math.random() - 0.5) * 0.6;
            const v = 40 + Math.random() * 90;
            this.debris.push({
                kind: 'dust',
                x: mx + Math.cos(a) * 14, y: my + Math.sin(a) * 14,
                vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20,
                life: 0.6 + Math.random() * 0.5, max: 1.1,
                size: 5 + Math.random() * 5, color: 0x5a524c
            });
        }

        // Resplandor naranja fuerte delante del arma
        this.breath = { x: mx + Math.cos(angle) * 50, y: my + Math.sin(angle) * 50, t: 0.28, max: 0.28 };
    }

    // Bocanada chica de fuego (donde pega o se apaga un perdigón)
    fireBurst(x, y, vx, vy, embers, flames) {
        for (let k = 0; k < flames; k++) {
            this.debris.push({
                kind: 'flame', x, y,
                vx: vx + (Math.random() - 0.5) * 60, vy: vy + (Math.random() - 0.5) * 60,
                life: 0.16 + Math.random() * 0.12, max: 0.28, size: 2.5 + Math.random() * 2
            });
        }
        for (let k = 0; k < embers; k++) {
            const a = Math.random() * Math.PI * 2;
            const v = 40 + Math.random() * 160;
            this.debris.push({
                kind: 'ember', x, y,
                vx: vx + Math.cos(a) * v, vy: vy + Math.sin(a) * v - 40,
                life: 0.25 + Math.random() * 0.45, max: 0.7, size: 0.9 + Math.random() * 0.8
            });
        }
    }

    // Disparo del cortador que pega en una criatura
    digHitEnemy(e, x, y, pr) {
        const enemies = this.enemies;
        enemies.hurt(e, pr.damage ?? DIG_DAMAGE);
        e.kvx += pr.vx * 0.12;
        e.kvy += pr.vy * 0.12;
        if (Math.random() < 0.25) enemies.applyStatus(e, 'burn', 1);
        this.debris.push({ kind: 'flash', x, y, vx: 0, vy: 0, life: 0.09, max: 0.09, size: 6, color: 0xffd27a });
    }

    // Luces del arma (render/pipeline.js). Son PRIORITARIAS: main.js las
    // agrega antes que las de los líquidos y no cuentan para el límite
    // de luces del menú (antes las luces de lava/ácido llenaban el cupo
    // y las balas del cortador salían sin luz).
    // Los objetos de luz se reutilizan (sin crear objetos por frame).
    light(x, y, color, intensity, radius) {
        const pool = this.lightPool ?? (this.lightPool = []);
        let l = pool[this.lightUsed];
        if (!l) {
            l = { x: 0, y: 0, color: 0, intensity: 0, radius: 0 };
            pool[this.lightUsed] = l;
        }
        this.lightUsed++;
        l.x = x;
        l.y = y;
        l.color = color;
        l.intensity = intensity;
        l.radius = radius;
        return l;
    }

    collectLights(out) {
        const p = this.player;
        const start = out.length;
        this.lightUsed = 0;

        // Fogonazo al disparar el cortador: un destello corto y fuerte
        if (this.muzzleFlash > 0) {
            const f = this.muzzleFlash / MUZZLE_FLASH_TIME;
            out.push(this.light(p.muzzleX, p.muzzleY, 0xffb050, 0.55 + 0.4 * f, 60 + 40 * f));
        } else if (this.cutting) {
            out.push(this.light(p.muzzleX, p.muzzleY, 0xff9a2a, 0.75 + Math.random() * 0.1, 70));
        }

        if (this.lastImpact) {
            out.push(this.light(this.lastImpact.x, this.lastImpact.y, 0xffb050, 0.8, 65));
        }

        // Llamarada de la escopeta (aliento de dragón)
        const b = this.breath;
        if (b && b.t > 0) {
            const f = b.t / b.max;
            out.push(this.light(b.x, b.y, 0xff7a20, 0.5 + 0.6 * f, 110 + 90 * f));
        }

        for (const pr of this.projectiles) {
            if (pr.type === 'grenade') out.push(this.light(pr.x, pr.y, 0xffc23d, 0.4, 34));
            else if (pr.type === 'dig') out.push(this.light(pr.x, pr.y, 0xff7a10, 0.92, 66));
            else if (pr.type === 'pellet') out.push(this.light(pr.x, pr.y, 0xff8a30, 0.6, 42));
        }

        // Tope: con el click apretado mucho tiempo hay muchas balas en el
        // aire; con 12 luces del arma alcanza y el render no se encarece
        if (out.length - start > 12) out.length = start + 12;
        return out;
    }
}
