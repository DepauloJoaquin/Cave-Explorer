// =====================================================================
// ANTORCHAS
// =====================================================================
// Antorchas de pared (animación pixelfx "fire/torch") repartidas por la
// cueva para que no esté todo a oscuras. Cada una da una luz cálida
// que parpadea; con RTX la roca le hace sombra.
//
// Ubicación determinista (hash de la seed): en cada chunk se prueban
// algunos lugares de aire con piso un poco más abajo, así quedan a la
// altura de una persona y no flotando en el medio de un pozo. Con la
// misma seed siempre aparecen en el mismo lugar.
//
// Se crean cuando se carga el chunk y se borran cuando se descarga.
// Si el lugar se llena de roca (lava que se enfría, bloques del arma)
// la antorcha se rompe y no vuelve hasta reiniciar la simulación.
//
// OPTIMIZACIÓN: las que quedan fuera de pantalla no se dibujan ni se
// animan, y solo las cercanas dan luz.
// =====================================================================

import { Container, Sprite } from 'pixi.js';
import { CELL_SIZE, CHUNK_CELLS } from '../terrain/config.js';
import { hash } from '../terrain/noise.js';
import { getPoolChamber, isInsideChamber } from '../terrain/poolGeometry.js';
import { denseParticleNear } from '../fluids/particles.js';
import { getAnim, vfx } from './vfx.js';

const REGION_SIZE = CHUNK_CELLS * 3; // regiones de las piletas (poolGeometry.js)
const POOL_MARGIN = 8;               // celdas libres por encima del líquido

const ATTEMPTS = 6;          // lugares que se prueban por chunk
const PER_CHUNK = 2;         // máximo de antorchas por chunk
const CHANCE = 0.6;          // probabilidad de cada antorcha
const MIN_GAP = 180;         // distancia mínima entre antorchas (px)
const HEIGHT = 3;            // celdas sobre el piso
const SCALE = 0.7;
const FLAME_Y = -44 * SCALE; // dónde está la llama respecto del soporte
const MAX_LIGHTS = 14;

export class TorchManager {
    constructor({ terrain, layer, seed }) {
        this.terrain = terrain;
        this.seed = seed;
        this.container = new Container();
        layer.addChild(this.container);

        this.byChunk = new Map();   // "cx,cy" -> [antorchas]
        this.broken = new Set();    // ids de antorchas rotas
        this.lights = [];
        this.time = 0;
    }

    reset() {
        for (const list of this.byChunk.values()) {
            for (const t of list) t.sprite.destroy();
        }
        this.byChunk.clear();
        this.broken.clear();
        this.lights.length = 0;
    }

    // -----------------------------------------------------------------
    // GENERACIÓN (main.js la llama con los chunks recién cargados)
    // -----------------------------------------------------------------

    onChunksCreated(keys) {
        const anim = getAnim('torch');
        if (!anim) return;

        for (const key of keys) {
            if (this.byChunk.has(key)) continue;
            const [cx, cy] = key.split(',').map(Number);
            const list = [];

            for (let a = 0; a < ATTEMPTS && list.length < PER_CHUNK; a++) {
                if (hash(cx * 7 + a, cy, this.seed + 9101) > CHANCE) continue;
                const spot = this.findSpot(cx, cy, a);
                if (!spot) continue;

                const id = `${spot.cellX},${spot.cellY}`;
                if (this.broken.has(id)) continue;
                if (this.tooClose(spot, list, cx, cy)) continue;

                list.push(this.create(spot, id, anim));
            }

            this.byChunk.set(key, list);
        }
    }

    // ¿Hay otra antorcha cerca? (en este chunk o en los vecinos)
    tooClose(spot, list, cx, cy) {
        const near = (t) => Math.hypot(t.x - spot.x, t.y - spot.y) < MIN_GAP;
        if (list.some(near)) return true;
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const other = this.byChunk.get(`${cx + dx},${cy + dy}`);
                if (other && other.some(near)) return true;
            }
        }
        return false;
    }

    findSpot(cx, cy, attempt) {
        const terrain = this.terrain;
        const empty = (x, y) => terrain.getCell(x, y) === 0;

        let cellX = cx * CHUNK_CELLS + 2 + Math.floor(hash(cx * 13 + attempt, cy, this.seed + 9102) * (CHUNK_CELLS - 4));
        let cellY = cy * CHUNK_CELLS + Math.floor(hash(cx, cy * 13 + attempt, this.seed + 9103) * CHUNK_CELLS);
        if (!empty(cellX, cellY)) return null;

        // Bajar hasta el piso (sin salir mucho del chunk)
        let steps = 0;
        while (empty(cellX, cellY + 1) && steps < 40) {
            cellY++;
            steps++;
        }
        if (steps >= 40) return null;

        // El soporte va HEIGHT celdas arriba del piso, con aire alrededor
        // para que la llama no quede metida en la roca
        cellY -= HEIGHT;
        for (let dy = -6; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                if (!empty(cellX + dx, cellY + dy)) return null;
            }
        }

        // Nada de antorchas adentro de una pileta (ni justo sobre la superficie)
        if (this.inPool(cellX, cellY)) return null;

        const x = (cellX + 0.5) * CELL_SIZE;
        const y = (cellY + 0.5) * CELL_SIZE;
        // Líquido o polvo que ya está ahí (piletas, lo que tiró el jugador)
        if (denseParticleNear(x, y + FLAME_Y / 2, 40)) return null;

        return { cellX, cellY, x, y };
    }

    // ¿La celda cae en la parte con líquido de alguna cámara de pileta?
    // Las piletas se llenan desde centerY + 0.15·radiusY hacia abajo
    // (poolGenerator.js); se deja POOL_MARGIN celdas de aire de más.
    inPool(cellX, cellY) {
        const rx = Math.floor(cellX / REGION_SIZE);
        const ry = Math.floor(cellY / REGION_SIZE);
        for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
                const ch = getPoolChamber(rx + dx, ry + dy, this.seed);
                if (!isInsideChamber(ch, cellX, cellY)) continue;
                const surface = ch.centerY + ch.radiusY * 0.15;
                if (cellY >= surface - POOL_MARGIN) return true;
            }
        }
        return false;
    }

    create(spot, id, anim) {
        const sprite = new Sprite(anim.textures[0]);
        sprite.anchor.set(anim.anchorX, anim.anchorY);
        sprite.scale.set(SCALE);
        sprite.position.set(Math.round(spot.x), Math.round(spot.y));
        sprite.eventMode = 'none';
        this.container.addChild(sprite);

        const phase = hash(spot.cellX, spot.cellY, this.seed + 9104) * 10;
        return {
            id,
            x: spot.x,
            y: spot.y,
            cellX: spot.cellX,
            cellY: spot.cellY,
            phase,
            sprite,
            light: { x: spot.x, y: spot.y + FLAME_Y, color: 0xffa24a, radius: 200, intensity: 0.95 }
        };
    }

    // -----------------------------------------------------------------
    // ACTUALIZACIÓN
    // -----------------------------------------------------------------

    // view: rectángulo visible del mundo { x0, y0, x1, y1 }
    update(dt, view) {
        this.time += dt;
        const anim = getAnim('torch');
        const terrain = this.terrain;
        const lights = this.lights;
        lights.length = 0;

        const cxView = (view.x0 + view.x1) / 2;
        const cyView = (view.y0 + view.y1) / 2;

        for (const [key, list] of this.byChunk) {
            // Chunk descargado: se borran sus antorchas (vuelven al cargarlo)
            if (!terrain.chunks.has(key)) {
                for (const t of list) t.sprite.destroy();
                this.byChunk.delete(key);
                continue;
            }

            for (let k = list.length - 1; k >= 0; k--) {
                const t = list[k];

                // Tapada por roca: se rompe
                if (terrain.getLoadedCell(t.cellX, t.cellY) > 0) {
                    vfx.spawn('poof', t.x, t.y + 6, { scale: 0.45, tint: 0xffb070, light: false });
                    t.sprite.destroy();
                    this.broken.add(t.id);
                    list.splice(k, 1);
                    continue;
                }

                const onScreen = t.x > view.x0 - 40 && t.x < view.x1 + 40 && t.y > view.y0 - 60 && t.y < view.y1 + 40;
                t.sprite.visible = onScreen;
                if (onScreen && anim) {
                    const frame = Math.floor((this.time + t.phase) * anim.fps) % anim.frames;
                    t.sprite.texture = anim.textures[frame];
                }

                // Luz: las que tocan la pantalla, con parpadeo de llama
                const r = t.light.radius;
                if (t.x > view.x0 - r && t.x < view.x1 + r && t.y > view.y0 - r && t.y < view.y1 + r) {
                    const s = this.time * 1.0 + t.phase;
                    const flicker = 0.08 * Math.sin(s * 13.1) + 0.05 * Math.sin(s * 29.7) + 0.04 * Math.sin(s * 7.3);
                    t.light.intensity = 0.92 + flicker;
                    t.light.radius = 205 + 10 * Math.sin(s * 5.1);
                    lights.push(t.light);
                }
            }
        }

        // Si hay muchas, quedarse con las más cercanas al centro
        if (lights.length > MAX_LIGHTS) {
            lights.sort((a, b) =>
                Math.hypot(a.x - cxView, a.y - cyView) - Math.hypot(b.x - cxView, b.y - cyView));
            lights.length = MAX_LIGHTS;
        }

        return lights;
    }
}
