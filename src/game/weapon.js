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
import { spawnParticle } from '../fluids/particles.js';
import { CELL_SIZE } from '../terrain/config.js';
import { byId } from '../elements/elements.js';
import { sound } from '../audio/sound.js';
import { vfx } from './vfx.js';

const BEAM_RANGE = 230;

// Cortador de roca (click izquierdo)
const DIG_RATE = 9;        // disparos por segundo
const DIG_SPEED = 780;     // px/s
const DIG_RANGE = 420;     // alcance (px)
const DIG_RADIUS = 13;     // agujero que hace cada disparo (px)
const DIG_DAMAGE = 7;      // daño a las criaturas

const STREAM_SPEED = { liquid: 7.5, powder: 6.5, gas: 3.6 };

function shootSound(element) {
    if (element.state === 'powder') return 'shoot_powder';
    if (element.state === 'gas') return 'shoot_gas';
    if (element.incandescent) return 'shoot_lava';
    if (element.key === 'acid') return 'shoot_acid';
    return 'shoot_liquid';
}

const STREAM_FREQ = { liquid: 1300, powder: 3200, gas: 700 };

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
        this.cutting = false;
        this.debris = [];
        this.lastImpact = null;
    }

    reset() {
        this.projectiles.length = 0;
        this.debris.length = 0;
        this.lastImpact = null;
        this.graphics.clear();
        this.carry = 0;
        this.cooldown = 0;
        this.shake = 0;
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
        this.shake = Math.max(0, this.shake - dt * 3);

        const player = this.player;
        const canFire = !player.dead;
        const kind = this.kind;

        let streaming = false;
        let beam = null;

        // ---- Click izquierdo: cortador de roca ----
        this.cutting = canFire && digging;
        if (this.cutting) {
            this.drawCutterFlame();
            while (this.digCooldown <= 0) {
                this.fireDig();
                this.digCooldown += 1 / DIG_RATE;
            }
        } else if (this.digCooldown < 0) {
            this.digCooldown = 0;
        }
        sound.loop('cutter', this.cutting ? 1 : 0);

        if (canFire && firing) {
            if (kind === 'stream') {
                this.fireStream(dt, radius);
                streaming = true;
            } else if (kind === 'bolt' && this.cooldown <= 0) {
                this.fireBolt(radius);
                this.cooldown = 0.25;
            } else if (kind === 'grenade' && pressed && this.cooldown <= 0) {
                this.fireGrenade(radius);
                this.cooldown = 0.35;
            } else if (kind === 'beam') {
                beam = this.fireBeam(dt);
            }
        }

        if (!streaming && !beam && !this.cutting) player.drawMuzzle(0, 0);

        const element = this.tool?.element;
        sound.loop('stream', streaming ? 1 : 0, { freq: element ? STREAM_FREQ[element.state] : 1000 });
        sound.loop('beam_heat', beam === 'heat' ? 1 : 0);
        sound.loop('beam_cold', beam === 'cold' ? 1 : 0);
        sound.loop('beam_erase', beam === 'erase' ? 1 : 0);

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

    fireDig() {
        const p = this.player;
        const angle = p.aimAngle + (Math.random() - 0.5) * 0.05;
        const c = Math.cos(angle);
        const s = Math.sin(angle);

        this.projectiles.push({
            type: 'dig',
            x: p.muzzleX + c * 4,
            y: p.muzzleY + s * 4,
            vx: c * DIG_SPEED,
            vy: s * DIG_SPEED,
            gravity: 0,
            life: DIG_RANGE / DIG_SPEED,
            spin: 0
        });

        // Si la punta del arma ya está dentro de la roca, rompe ahí mismo
        const cell = this.terrain.getLoadedCell(Math.floor(p.muzzleX / CELL_SIZE), Math.floor(p.muzzleY / CELL_SIZE));
        if (cell > 0) {
            this.projectiles.pop();
            this.digImpact(p.muzzleX, p.muzzleY, c, s);
        }

        // Retroceso: la mira tiembla un poco
        this.shake = Math.min(0.22, this.shake + 0.05);
        sound.play('cutter_shot', { pitch: 0.9 + Math.random() * 0.2 });
    }

    digImpact(x, y, dirX, dirY) {
        const terrain = this.terrain;

        // Centro un poco adentro de la pared
        const cx = x + dirX * 5;
        const cy = y + dirY * 5;

        // Color de lo que se rompe (para las esquirlas)
        const mat = terrain.getLoadedCell(Math.floor(cx / CELL_SIZE), Math.floor(cy / CELL_SIZE));
        const element = byId[mat > 0 ? mat : 1];
        const palette = element?.palette ?? ['#384858'];

        const destroyed = terrain.destroyCircle(cx, cy, DIG_RADIUS);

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

            sound.play('dig', { x: cx, y: cy, volume: Math.min(1, 0.5 + destroyed / 16) });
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
    explosionFx(x, y, power) {
        const scale = Math.max(0.45, Math.min(1.3, 0.42 * power + 0.18));
        // El ancla del efecto es el suelo: se baja para centrar la bola de fuego
        vfx.spawn('explosion', x, y + 34 * scale, { scale });
        vfx.hitStop(0.035 + 0.03 * Math.min(2, power));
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
                d.vx *= 0.94;
                d.vy *= 0.94;
                g.circle(d.x, d.y, d.size * (1.6 - f * 0.6)).fill({ color: d.color, alpha: 0.22 * f });
            } else {
                g.circle(d.x, d.y, d.size * (1.5 - f)).fill({ color: d.color, alpha: 0.8 * f });
                g.circle(d.x, d.y, d.size * 0.5).fill({ color: 0xffffff, alpha: f });
            }
        }

        // Límite por si se mantiene el click mucho tiempo
        if (list.length > 300) list.splice(0, list.length - 300);
    }

    // -----------------------------------------------------------------
    // CHORRO DE PARTÍCULAS
    // -----------------------------------------------------------------

    fireStream(dt, radius) {
        const p = this.player;
        const element = this.tool.element;
        const rate = 32 + radius * 1.15;

        this.carry += rate * dt;
        const count = Math.floor(this.carry);
        this.carry -= count;

        const speed = STREAM_SPEED[element.state] ?? 6;
        const spread = element.state === 'gas' ? 0.25 : 0.1;
        const jitter = Math.min(8, radius * 0.18);

        for (let n = 0; n < count; n++) {
            const angle = p.aimAngle + (Math.random() - 0.5) * spread;
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const side = (Math.random() - 0.5) * jitter;
            const ahead = 4 + Math.random() * 6;

            const x = p.muzzleX + cos * ahead - sin * side;
            const y = p.muzzleY + sin * ahead + cos * side;

            const cell = this.terrain.getLoadedCell(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE));
            if (cell !== 0) continue;

            const s = speed * (0.9 + Math.random() * 0.2);
            spawnParticle(element, x, y, undefined,
                cos * s + p.vx / METER * 0.4,
                sin * s + p.vy / METER * 0.4);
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
        const speed = 540;
        const angle = p.aimAngle + (Math.random() - 0.5) * 0.03;
        const palette = element.palette ?? ['#888888'];

        this.projectiles.push({
            type: 'bolt',
            element,
            x: p.muzzleX,
            y: p.muzzleY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            gravity: 320,
            life: 1.4,
            size: Math.max(6, Math.min(20, radius * 0.45)),
            color: Number.parseInt(palette[Math.min(2, palette.length - 1)].slice(1, 7), 16),
            spin: 0
        });

        p.drawMuzzle(this.color, 1);
        this.muzzleFx(0.55);
        sound.play('shoot_solid', { pitch: 0.85 + Math.random() * 0.3 });
    }

    fireGrenade(radius) {
        const p = this.player;
        const speed = 440;

        this.projectiles.push({
            type: 'grenade',
            x: p.muzzleX,
            y: p.muzzleY,
            vx: Math.cos(p.aimAngle) * speed + p.vx * 0.3,
            vy: Math.sin(p.aimAngle) * speed + p.vy * 0.3,
            gravity: 700,
            life: 2.4,
            power: Math.max(0.6, radius / 28),
            spin: 0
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

        for (let k = this.projectiles.length - 1; k >= 0; k--) {
            const pr = this.projectiles[k];
            pr.life -= dt;
            pr.spin += dt * 14;
            pr.vy += pr.gravity * dt;

            // Avanzar de a pasitos para no atravesar paredes finas
            const dist = Math.hypot(pr.vx, pr.vy) * dt;
            const steps = Math.max(1, Math.ceil(dist / 3));
            let done = false;

            for (let s = 0; s < steps && !done; s++) {
                const nx = pr.x + pr.vx * dt / steps;
                const ny = pr.y + pr.vy * dt / steps;

                const enemy = this.enemies.hitTest(nx, ny, 2);
                if (enemy) {
                    if (pr.type === 'bolt') this.enemies.bolt(enemy, pr.element, pr.vx, pr.vy);
                    else if (pr.type === 'dig') this.digHitEnemy(enemy, nx, ny, pr);
                    else this.detonate(nx, ny, pr.power);
                    done = true;
                    break;
                }

                const cell = terrain.getLoadedCell(Math.floor(nx / CELL_SIZE), Math.floor(ny / CELL_SIZE));
                if (cell !== 0) {
                    if (pr.type === 'dig') {
                        const sp = Math.hypot(pr.vx, pr.vy) || 1;
                        this.digImpact(pr.x, pr.y, pr.vx / sp, pr.vy / sp);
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
                        this.detonate(pr.x, pr.y, pr.power);
                    }
                    done = true;
                    break;
                }

                pr.x = nx;
                pr.y = ny;
            }

            if (!done && pr.life <= 0) {
                if (pr.type === 'grenade') this.detonate(pr.x, pr.y, pr.power);
                done = true;
            }

            if (done) {
                this.projectiles.splice(k, 1);
                continue;
            }

            // Dibujo
            if (pr.type === 'dig') {
                // Bola de plasma con estela
                const sp = Math.hypot(pr.vx, pr.vy) || 1;
                const tx = pr.x - pr.vx / sp * 14;
                const ty = pr.y - pr.vy / sp * 14;
                g.moveTo(tx, ty).lineTo(pr.x, pr.y).stroke({ width: 4, color: 0xff7a1a, alpha: 0.35 });
                g.moveTo(tx, ty).lineTo(pr.x, pr.y).stroke({ width: 1.6, color: 0xffd27a, alpha: 0.9 });
                g.circle(pr.x, pr.y, 2.4).fill(0xfff6d0);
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
    }

    detonate(x, y, power) {
        this.sim.explode(x, y, power);
        this.enemies.explosion(x, y, power);
        sound.play('explosion', { x, y, pitch: 1.15 - Math.min(0.4, power * 0.15) });
        this.shake = Math.min(1, this.shake + 0.5 * power);
        this.explosionFx(x, y, power);
    }

    // -----------------------------------------------------------------
    // RAYOS
    // -----------------------------------------------------------------

    fireBeam(dt) {
        const p = this.player;
        const id = this.tool.id;
        const g = this.graphics;
        const terrain = this.terrain;

        const x0 = p.muzzleX;
        const y0 = p.muzzleY;
        const cos = Math.cos(p.aimAngle);
        const sin = Math.sin(p.aimAngle);

        // Hasta dónde llega (primer sólido)
        let len = BEAM_RANGE;
        for (let d = 0; d <= BEAM_RANGE; d += 3) {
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

        if (id === 'heat') {
            sim.heatArea(x1, y1, 14, 900 * dt);
            sim.heatArea((x0 + x1) / 2, (y0 + y1) / 2, 10, 300 * dt);
            enemies.forEachOnRay(x0, y0, x1, y1, (e) => {
                enemies.applyStatus(e, 'burn', 2);
                enemies.hurt(e, 22 * dt, { silent: true });
            });
        } else if (id === 'cold') {
            sim.heatArea(x1, y1, 14, -400 * dt);
            sim.heatArea((x0 + x1) / 2, (y0 + y1) / 2, 10, -150 * dt);
            enemies.forEachOnRay(x0, y0, x1, y1, (e) => {
                enemies.addChill(e, 1.1 * dt);
                enemies.hurt(e, 3 * dt, { silent: true });
            });
        } else if (id === 'erase') {
            sim.eraseBrush(x1, y1, 9);
            enemies.forEachOnRay(x0, y0, x1, y1, (e) => {
                enemies.hurt(e, 70 * dt, { silent: true });
                e.flash = 0.05;
                if (!e.erasing) {
                    e.erasing = true;
                    enemies.label(e, '¡DESINTEGRANDO!', 0xff6b8a);
                }
                sound.play('enemy_hurt', { x: e.x, y: e.y, channel: e.id, pitch: 1.3 });
            });
        }

        // Dibujo: rayo con ondulación y chispas en la punta
        this.beamPhase += dt * 40;
        const color = this.color;
        const core = id === 'erase' ? 0xffd6dc : id === 'cold' ? 0xe6fbff : 0xfff0c0;
        const segments = Math.max(2, Math.floor(len / 10));

        const pts = [];
        for (let s = 0; s <= segments; s++) {
            const t = s / segments;
            const wave = Math.sin(this.beamPhase + t * 12) * (id === 'erase' ? 1.6 : 1) * Math.min(1, t * 4);
            pts.push(x0 + cos * len * t - sin * wave, y0 + sin * len * t + cos * wave);
        }

        g.poly(pts, false).stroke({ width: 6, color, alpha: 0.25 });
        g.poly(pts, false).stroke({ width: 2.5, color, alpha: 0.8 });
        g.poly(pts, false).stroke({ width: 1, color: core, alpha: 1 });

        for (let k = 0; k < 4; k++) {
            const a = Math.random() * Math.PI * 2;
            const r = 2 + Math.random() * 7;
            g.circle(x1 + Math.cos(a) * r, y1 + Math.sin(a) * r, 1 + Math.random()).fill({ color, alpha: 0.9 });
        }
        g.circle(x1, y1, 4 + Math.random() * 2).fill({ color: core, alpha: 0.6 });

        p.drawMuzzle(color, 0.8);
        return id;
    }

    // Disparo del cortador que pega en una criatura
    digHitEnemy(e, x, y, pr) {
        const enemies = this.enemies;
        enemies.hurt(e, DIG_DAMAGE);
        e.kvx += pr.vx * 0.12;
        e.kvy += pr.vy * 0.12;
        if (Math.random() < 0.25) enemies.applyStatus(e, 'burn', 1);
        this.debris.push({ kind: 'flash', x, y, vx: 0, vy: 0, life: 0.09, max: 0.09, size: 6, color: 0xffd27a });
    }

    // Luces del arma para lighting.js
    collectLights(out) {
        const p = this.player;

        if (this.cutting) {
            out.push({ x: p.muzzleX, y: p.muzzleY, color: 0xff9a2a, intensity: 0.8 + Math.random() * 0.15, radius: 70 });
        }

        if (this.lastImpact) {
            out.push({ x: this.lastImpact.x, y: this.lastImpact.y, color: 0xffb050, intensity: 0.7, radius: 55 });
        }

        for (const pr of this.projectiles) {
            if (pr.type === 'grenade') out.push({ x: pr.x, y: pr.y, color: 0xffc23d, intensity: 0.35, radius: 30 });
            else if (pr.type === 'dig') out.push({ x: pr.x, y: pr.y, color: 0xff9a2a, intensity: 0.45, radius: 30 });
        }
        return out;
    }
}
