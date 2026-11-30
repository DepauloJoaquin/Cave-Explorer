// =====================================================================
// BOTIQUINES
// =====================================================================
// El mundo se divide en regiones de REGION x REGION chunks. En cada
// región (si la suerte de la seed lo quiere) hay UN botiquín apoyado en
// el piso de una cueva:
//   grande  cura el 75% de la vida
//   chico   cura el 35%
// El lugar se elige con hash (determinista): con la misma seed siempre
// aparecen en el mismo lugar. Se generan cuando se carga el chunk
// "dueño" de la región (igual que las piletas) y una vez agarrado no
// vuelve a aparecer hasta que se reinicia la simulación.
//
// Si se rompe el piso debajo, el botiquín se cae. Con la vida llena no
// se puede agarrar (queda para después).
// =====================================================================

import { Container, Sprite, Text } from 'pixi.js';
import { CELL_SIZE, CHUNK_CELLS } from '../terrain/config.js';
import { hash } from '../terrain/noise.js';
import { TEX } from './sprites.js';
import { sound } from '../audio/sound.js';
import { vfx } from './vfx.js';

const REGION = 3;              // regiones de 3x3 chunks
const CHANCE = 0.75;           // probabilidad de que una región tenga botiquín
const BIG_CHANCE = 0.35;       // de esos, cuántos son grandes

export const MEDKIT_TYPES = {
    big:   { heal: 0.75, texture: 'medkit_big', splash: 'medkit_splash_green', color: 0x9dff2a, light: 0xff6a5a, label: '+75%' },
    small: { heal: 0.35, texture: 'medkit_small', splash: 'medkit_splash_blue', color: 0x5ce0ff, light: 0x9dff7a, label: '+35%' }
};

export class MedkitManager {
    constructor({ terrain, player, layer, seed }) {
        this.terrain = terrain;
        this.player = player;
        this.seed = seed;

        this.container = new Container();
        this.fxLayer = new Container();
        layer.addChild(this.container);
        layer.addChild(this.fxLayer);

        this.kits = [];
        this.effects = [];
        this.lights = [];
        this.generated = new Set();
        this.fullHint = 0;
    }

    reset() {
        for (const k of this.kits) k.sprite.destroy();
        for (const e of this.effects) e.view.destroy();
        this.kits.length = 0;
        this.effects.length = 0;
        this.generated.clear();
    }

    // -----------------------------------------------------------------
    // GENERACIÓN (main.js la llama con los chunks recién cargados)
    // -----------------------------------------------------------------

    onChunksCreated(keys) {
        for (const key of keys) {
            const [cx, cy] = key.split(',').map(Number);
            const rx = Math.floor(cx / REGION);
            const ry = Math.floor(cy / REGION);
            const id = `${rx},${ry}`;
            if (this.generated.has(id)) continue;

            // Chunk dueño de la región
            const ox = rx * REGION + Math.floor(hash(rx, ry, this.seed + 7001) * REGION);
            const oy = ry * REGION + Math.floor(hash(rx, ry, this.seed + 7002) * REGION);
            if (cx !== ox || cy !== oy) continue;

            this.generated.add(id);
            if (hash(rx, ry, this.seed + 7003) > CHANCE) continue;

            const spot = this.findFloor(cx, cy, rx, ry);
            if (!spot) continue;

            const type = hash(rx, ry, this.seed + 7004) < BIG_CHANCE ? 'big' : 'small';
            this.add(spot.x, spot.y, type);
        }
    }

    // Buscar un piso libre dentro del chunk: celdas vacías para el
    // botiquín y roca justo debajo
    findFloor(chunkX, chunkY, rx, ry) {
        const terrain = this.terrain;
        const empty = (x, y) => terrain.getCell(x, y) === 0;

        for (let attempt = 0; attempt < 30; attempt++) {
            const cellX = chunkX * CHUNK_CELLS + 2 + Math.floor(hash(rx * 31 + attempt, ry, this.seed + 7010) * (CHUNK_CELLS - 4));
            let cellY = chunkY * CHUNK_CELLS + Math.floor(hash(rx, ry * 31 + attempt, this.seed + 7011) * CHUNK_CELLS);

            if (!empty(cellX, cellY)) continue;

            // Bajar hasta tocar el piso
            let steps = 0;
            while (empty(cellX, cellY + 1) && steps < 48) {
                cellY++;
                steps++;
            }
            if (steps >= 48) continue;

            // Lugar para el botiquín (3 de ancho x 3 de alto) y piso
            let fits = true;
            for (let dy = -2; dy <= 0 && fits; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!empty(cellX + dx, cellY + dy)) { fits = false; break; }
                }
            }
            if (!fits) continue;
            if (empty(cellX - 1, cellY + 1) && empty(cellX + 1, cellY + 1)) continue;

            return { x: (cellX + 0.5) * CELL_SIZE, y: (cellY + 1) * CELL_SIZE };
        }

        return null;
    }

    add(x, y, type) {
        const info = MEDKIT_TYPES[type];
        const sprite = new Sprite(TEX[info.texture]);
        sprite.anchor.set(0.5, 1);
        sprite.position.set(x, y);
        this.container.addChild(sprite);

        const kit = { x, y, type, vy: 0, time: Math.random() * 10, sprite };
        this.kits.push(kit);
        return kit;
    }

    // -----------------------------------------------------------------
    // ACTUALIZACIÓN
    // -----------------------------------------------------------------

    update(dt) {
        const p = this.player;
        const terrain = this.terrain;
        this.fullHint = Math.max(0, this.fullHint - dt);

        for (let k = this.kits.length - 1; k >= 0; k--) {
            const kit = this.kits[k];
            kit.time += dt;

            // Gravedad: si rompieron el piso, se cae
            const below = terrain.getLoadedCell(Math.floor(kit.x / CELL_SIZE), Math.floor((kit.y + 1) / CELL_SIZE));
            if (below === 0) {
                kit.vy = Math.min(450, kit.vy + 650 * dt);
                const ny = kit.y + kit.vy * dt;
                const hit = terrain.getLoadedCell(Math.floor(kit.x / CELL_SIZE), Math.floor(ny / CELL_SIZE));
                if (hit !== 0) {
                    kit.y = Math.floor(ny / CELL_SIZE) * CELL_SIZE;
                    kit.vy = 0;
                } else {
                    kit.y = ny;
                }
            } else {
                kit.vy = 0;
            }

            // Flota un poquito y el chico titila
            const bob = Math.round(Math.sin(kit.time * 2.6) * 1.5) - 1;
            kit.sprite.position.set(Math.round(kit.x), Math.round(kit.y) + bob);

            if (kit.type === 'small') {
                kit.sprite.texture = TEX[Math.floor(kit.time * 1.8) % 2 === 0 ? 'medkit_small' : 'medkit_small_glow'];
            }

            // ¿Lo toca el jugador?
            if (p.dead) continue;
            const touch = Math.abs(p.x - kit.x) < p.width / 2 + 9 &&
                          Math.abs(p.y - (kit.y - 8)) < p.height / 2 + 8;
            if (!touch) continue;

            if (p.hp >= p.maxHp) {
                if (this.fullHint <= 0) {
                    this.fullHint = 2.5;
                    this.text(kit.x, kit.y - 24, 'VIDA LLENA', 0xadc4da);
                }
                continue;
            }

            this.pickup(kit);
            this.kits.splice(k, 1);
        }

        this.updateEffects(dt);
        this.collectLights();
    }

    pickup(kit) {
        const info = MEDKIT_TYPES[kit.type];
        const p = this.player;
        const amount = p.maxHp * info.heal;

        p.heal(amount);
        kit.sprite.destroy();

        // Destello + salpicadura + burbujas + texto
        this.effect('medkit_flash', kit.x, kit.y - 6, 0.35, { scaleFrom: 0.6, scaleTo: 1.4 });
        this.effect(info.splash, kit.x, kit.y, 0.6, { anchorY: 1, scaleFrom: 0.5, scaleTo: 1.1 });
        this.effect('medkit_bubbles', p.x, p.y - 4, 0.8, { rise: 26, scaleFrom: 0.8, scaleTo: 0.9, follow: true });
        this.text(kit.x, kit.y - 26, info.label, info.color);

        // Destello curativo (pixelfx) que acompaña al astronauta
        vfx.spawn('heal', p.x, p.y + p.height / 2, {
            scale: kit.type === 'big' ? 0.9 : 0.7,
            follow: (fx) => fx.sprite.position.set(Math.round(p.x), Math.round(p.y + p.height / 2))
        });

        sound.play(kit.type === 'big' ? 'pickup_big' : 'pickup_small', { x: kit.x, y: kit.y });
    }

    effect(texture, x, y, life, opts = {}) {
        const view = new Sprite(TEX[texture]);
        view.anchor.set(0.5, opts.anchorY ?? 0.5);
        view.position.set(x, y);
        this.fxLayer.addChild(view);
        this.effects.push({ view, x, y, life, max: life, ...opts });
    }

    text(x, y, text, color) {
        const view = new Text({
            text,
            style: {
                fontFamily: 'Consolas, "Courier New", monospace',
                fontSize: 11,
                fontWeight: '800',
                fill: color,
                stroke: { color: 0x05080f, width: 3 }
            },
            resolution: 3
        });
        view.anchor.set(0.5, 1);
        view.position.set(x, y);
        this.fxLayer.addChild(view);
        this.effects.push({ view, x, y, life: 1.3, max: 1.3, rise: 22 });
    }

    updateEffects(dt) {
        const p = this.player;

        for (let k = this.effects.length - 1; k >= 0; k--) {
            const e = this.effects[k];
            e.life -= dt;

            if (e.life <= 0) {
                e.view.destroy();
                this.effects.splice(k, 1);
                continue;
            }

            const t = 1 - e.life / e.max;   // 0 -> 1

            if (e.follow) {
                e.x = p.x;
                e.y = p.y - 4;
            }

            const y = e.y - (e.rise ?? 0) * t;
            e.view.position.set(Math.round(e.x), Math.round(y));
            e.view.alpha = Math.min(1, (e.life / e.max) * 2.2);

            if (e.scaleFrom !== undefined) {
                e.view.scale.set(e.scaleFrom + (e.scaleTo - e.scaleFrom) * t);
            }
        }
    }

    // Brillo para encontrarlos en la oscuridad
    collectLights() {
        const lights = this.lights;
        lights.length = 0;
        const p = this.player;

        for (const kit of this.kits) {
            if (Math.abs(kit.x - p.x) > 1100 || Math.abs(kit.y - p.y) > 1100) continue;
            const info = MEDKIT_TYPES[kit.type];
            lights.push({
                x: kit.x,
                y: kit.y - 8,
                color: info.light,
                intensity: 0.45 + Math.sin(kit.time * 3) * 0.12,
                radius: kit.type === 'big' ? 60 : 46
            });
        }

        for (const e of this.effects) {
            if (e.scaleFrom === undefined || e.follow) continue;
            lights.push({ x: e.x, y: e.y, color: 0xfff0a0, intensity: 0.8 * (e.life / e.max), radius: 80 });
        }
    }
}
