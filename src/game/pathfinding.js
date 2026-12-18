// =====================================================================
// PATHFINDING (A* sobre la grilla de celdas del terreno)
// =====================================================================
// findPath(terrain, sx, sy, tx, ty) devuelve una lista de puntos (en
// píxeles, centros de celda) desde (sx, sy) hasta (tx, ty) que un
// enemigo puede recorrer, o null si no hay forma de acercarse.
//
// - Un nodo es una celda. Es transitable si un cuadrado de
//   (2*CLEARANCE+1) celdas alrededor está vacío: así el enemigo entero
//   entra por el camino (no solo su centro).
// - 8 vecinos; la diagonal solo si los dos lados también están libres
//   (no se "cortan" esquinas).
// - Costo extra lejos de las paredes: los enemigos prefieren ir
//   pegados a la roca, como si treparan por la cueva.
// - La búsqueda se limita a una ventana alrededor de inicio y destino
//   y a MAX_EXPANSIONS nodos. Si no llega, devuelve el camino al nodo
//   más cercano al objetivo que encontró (se acerca igual).
//
// Los arrays se reservan una sola vez y se reutilizan (sin basura).
// =====================================================================

import { CELL_SIZE } from '../terrain/config.js';

const CLEARANCE = 1;
const WINDOW_MARGIN = 36;      // celdas extra alrededor de inicio/fin
const MAX_SIZE = 220;          // lado máximo de la ventana (celdas)
const MAX_EXPANSIONS = 6000;

const N = MAX_SIZE * MAX_SIZE;
const gScore = new Float32Array(N);
const fScore = new Float32Array(N);
const cameFrom = new Int32Array(N);
const state = new Uint8Array(N);      // 0 nuevo, 1 abierto, 2 cerrado
const passCache = new Int8Array(N);   // -1 sin calcular, 0 no, 1 sí
const wallCache = new Int8Array(N);   // -1 sin calcular, 0 lejos, 1 cerca de pared
const touched = new Int32Array(N);
let touchedCount = 0;

// Montículo binario de índices ordenado por fScore
const heap = new Int32Array(N);
let heapSize = 0;

function heapPush(i) {
    let k = heapSize++;
    heap[k] = i;
    while (k > 0) {
        const p = (k - 1) >> 1;
        if (fScore[heap[p]] <= fScore[heap[k]]) break;
        const t = heap[p]; heap[p] = heap[k]; heap[k] = t;
        k = p;
    }
}

function heapPop() {
    const top = heap[0];
    heap[0] = heap[--heapSize];
    let k = 0;
    for (;;) {
        const l = k * 2 + 1;
        const r = l + 1;
        let m = k;
        if (l < heapSize && fScore[heap[l]] < fScore[heap[m]]) m = l;
        if (r < heapSize && fScore[heap[r]] < fScore[heap[m]]) m = r;
        if (m === k) break;
        const t = heap[m]; heap[m] = heap[k]; heap[k] = t;
        k = m;
    }
    return top;
}

const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, -1, Math.SQRT2]
];

export function findPath(terrain, sx, sy, tx, ty) {
    const scx = Math.floor(sx / CELL_SIZE);
    const scy = Math.floor(sy / CELL_SIZE);
    let tcx = Math.floor(tx / CELL_SIZE);
    let tcy = Math.floor(ty / CELL_SIZE);

    // Ventana de búsqueda
    let x0 = Math.min(scx, tcx) - WINDOW_MARGIN;
    let y0 = Math.min(scy, tcy) - WINDOW_MARGIN;
    let x1 = Math.max(scx, tcx) + WINDOW_MARGIN;
    let y1 = Math.max(scy, tcy) + WINDOW_MARGIN;

    if (x1 - x0 + 1 > MAX_SIZE || y1 - y0 + 1 > MAX_SIZE) {
        // Muy lejos: centrar la ventana en el inicio
        x0 = scx - (MAX_SIZE >> 1);
        y0 = scy - (MAX_SIZE >> 1);
        x1 = x0 + MAX_SIZE - 1;
        y1 = y0 + MAX_SIZE - 1;
        tcx = Math.max(x0 + 2, Math.min(x1 - 2, tcx));
        tcy = Math.max(y0 + 2, Math.min(y1 - 2, tcy));
    }

    const W = x1 - x0 + 1;
    const H = y1 - y0 + 1;

    // Limpiar solo lo que se tocó en la búsqueda anterior
    for (let k = 0; k < touchedCount; k++) {
        const i = touched[k];
        state[i] = 0;
        passCache[i] = -1;
        wallCache[i] = -1;
    }
    touchedCount = 0;
    heapSize = 0;

    const solid = (cx, cy) => terrain.getLoadedCell(cx, cy) !== 0;

    const touch = (i) => {
        if (passCache[i] === -1 && state[i] === 0 && wallCache[i] === -1) {
            touched[touchedCount++] = i;
        }
    };

    const passable = (lx, ly) => {
        if (lx < 0 || ly < 0 || lx >= W || ly >= H) return false;
        const i = ly * W + lx;
        if (passCache[i] !== -1) return passCache[i] === 1;
        touch(i);
        const cx = lx + x0;
        const cy = ly + y0;
        let ok = 1;
        for (let dy = -CLEARANCE; dy <= CLEARANCE && ok; dy++) {
            for (let dx = -CLEARANCE; dx <= CLEARANCE; dx++) {
                if (solid(cx + dx, cy + dy)) { ok = 0; break; }
            }
        }
        passCache[i] = ok;
        return ok === 1;
    };

    // ¿Hay pared a 1-2 celdas del borde del cuerpo?
    const nearWall = (lx, ly) => {
        const i = ly * W + lx;
        if (wallCache[i] !== -1) return wallCache[i] === 1;
        touch(i);
        const cx = lx + x0;
        const cy = ly + y0;
        const R = CLEARANCE + 2;
        let near = 0;
        for (let d = -R; d <= R && !near; d += 1) {
            if (solid(cx + d, cy + R) || solid(cx + d, cy - R) ||
                solid(cx + R, cy + d) || solid(cx - R, cy + d)) near = 1;
        }
        wallCache[i] = near;
        return near === 1;
    };

    // Buscar un nodo transitable cerca de un punto (el jugador puede
    // estar pegado a una pared donde el enemigo no entra)
    const nearestPassable = (cx, cy) => {
        const lx = cx - x0;
        const ly = cy - y0;
        if (passable(lx, ly)) return ly * W + lx;
        for (let r = 1; r <= 4; r++) {
            for (let dy = -r; dy <= r; dy++) {
                for (let dx = -r; dx <= r; dx++) {
                    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                    if (passable(lx + dx, ly + dy)) return (ly + dy) * W + lx + dx;
                }
            }
        }
        return -1;
    };

    const start = nearestPassable(scx, scy);
    const goal = nearestPassable(tcx, tcy);
    if (start < 0) return null;

    const gx = goal >= 0 ? goal % W : tcx - x0;
    const gy = goal >= 0 ? Math.floor(goal / W) : tcy - y0;

    const heuristic = (lx, ly) => {
        const dx = Math.abs(lx - gx);
        const dy = Math.abs(ly - gy);
        return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy);
    };

    const sxl = start % W;
    const syl = Math.floor(start / W);
    if (state[start] === 0 && passCache[start] === -1) touched[touchedCount++] = start;
    gScore[start] = 0;
    fScore[start] = heuristic(sxl, syl);
    cameFrom[start] = -1;
    state[start] = 1;
    heapPush(start);

    let best = start;
    let bestH = fScore[start];
    let expansions = 0;
    let found = false;

    while (heapSize > 0 && expansions < MAX_EXPANSIONS) {
        const cur = heapPop();
        if (state[cur] === 2) continue;
        state[cur] = 2;
        expansions++;

        const cx = cur % W;
        const cy = (cur - cx) / W;
        const h = heuristic(cx, cy);

        if (h < bestH) {
            bestH = h;
            best = cur;
        }

        if (cur === goal) {
            found = true;
            break;
        }

        for (let d = 0; d < 8; d++) {
            const dx = DIRS[d][0];
            const dy = DIRS[d][1];
            const nx = cx + dx;
            const ny = cy + dy;

            if (!passable(nx, ny)) continue;
            if (dx !== 0 && dy !== 0 && (!passable(cx + dx, cy) || !passable(cx, cy + dy))) continue;

            const ni = ny * W + nx;
            if (state[ni] === 2) continue;

            const cost = DIRS[d][2] * (nearWall(nx, ny) ? 1 : 1.6);
            const g = gScore[cur] + cost;

            if (state[ni] === 1 && g >= gScore[ni]) continue;

            if (state[ni] === 0 && passCache[ni] === -1 && wallCache[ni] === -1) {
                touched[touchedCount++] = ni;
            }

            gScore[ni] = g;
            fScore[ni] = g + heuristic(nx, ny) * 1.1;
            cameFrom[ni] = cur;
            state[ni] = 1;
            heapPush(ni);
        }
    }

    const end = found ? goal : best;
    if (end === start) return [];

    const path = [];
    for (let i = end; i !== -1; i = cameFrom[i]) {
        const lx = i % W;
        const ly = (i - lx) / W;
        path.push({
            x: (lx + x0 + 0.5) * CELL_SIZE,
            y: (ly + y0 + 0.5) * CELL_SIZE
        });
        if (i === start) break;
    }

    path.reverse();
    path.complete = found;
    return path;
}

// ¿Hay línea de visión (sin celdas sólidas) entre dos puntos?
export function lineOfSight(terrain, x0, y0, x1, y1, step = 4) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    const n = Math.ceil(dist / step);

    for (let k = 1; k < n; k++) {
        const t = k / n;
        const cx = Math.floor((x0 + dx * t) / CELL_SIZE);
        const cy = Math.floor((y0 + dy * t) / CELL_SIZE);
        if (terrain.getLoadedCell(cx, cy) !== 0) return false;
    }

    return true;
}

passCache.fill(-1);
wallCache.fill(-1);
