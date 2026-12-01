// =====================================================================
// ★ NÚCLEO · PUENTE ENTRE EL TERRENO Y LIQUIDFUN
// =====================================================================
// LiquidFun (Box2D) no sabe nada de celdas: para que las partículas
// choquen con el terreno hay que darle FORMAS. Este archivo convierte
// las celdas sólidas en rectángulos estáticos de Box2D.
//
// Optimización "greedy meshing": en vez de crear un cuadrado por
// celda, junta celdas sólidas vecinas en rectángulos lo más grandes
// posible:
//   1. Busca la primera celda sólida no usada.
//   2. La extiende hacia la derecha mientras haya celdas sólidas.
//   3. Extiende esa fila hacia abajo mientras la fila entera sea sólida.
//   4. Marca esas celdas como usadas y crea UN rectángulo.
//
// OPTIMIZACIÓN (la que más pesa en LiquidFun): colisiones POR BLOQUE
// de 8x8 celdas (64 px), y solo en los bloques que tienen partículas
// cerca (TerrainManager.syncPhysics). En cada subpaso LiquidFun revisa
// TODOS los rectángulos que caen dentro de la caja que encierra a todas
// las partículas; con piletas repartidas por la pantalla y el zoom
// alejado eran ~7000 rectángulos y se llevaban el 90% de world.Step.
//
// Cada chunk tiene UN cuerpo estático; cada bloque guarda la lista de
// sus fixtures para poder crearlas y borrarlas por separado. Los
// rectángulos se cortan en el borde del bloque, así cambiar una celda
// solo rehace su bloque.
//
// Unidades: Box2D trabaja en METROS. METER = 100 px por metro.
// =====================================================================

import { Box2D, METER, world } from '../physics/world.js';

import { CELL_SIZE, CHUNK_CELLS, MATERIAL, BLOCK_CELLS, BLOCKS_PER_SIDE } from './config.js';

export const BLOCKS_PER_CHUNK = BLOCKS_PER_SIDE * BLOCKS_PER_SIDE;

// OPTIMIZACIÓN (memoria): los objetos de Box2D viven en la memoria de
// WebAssembly y JavaScript NO los libera solo. CreateBody/CreateFixture
// copian los datos, así que alcanza con estos tres objetos reutilizados.
const bodyDef = new Box2D.b2BodyDef();
const boxShape = new Box2D.b2PolygonShape();
const boxCenter = new Box2D.b2Vec2(0, 0);

// Celdas ya incluidas en algún rectángulo (un bloque; reutilizado)
const visited = new Uint8Array(BLOCK_CELLS * BLOCK_CELLS);

// Estado de colisiones de un chunk (se crea la primera vez que hace falta)
function physicsState(chunk) {
    if (!chunk.blockFixtures) {
        chunk.blockFixtures = new Array(BLOCKS_PER_CHUNK).fill(null); // null = sin crear
        chunk.blockRects = new Array(BLOCKS_PER_CHUNK).fill(null);
        chunk.blockUsed = new Int32Array(BLOCKS_PER_CHUNK);           // último paso que se usó
        chunk.blockCount = 0;                                         // bloques creados
        chunk.physicsRects = [];
    }
    if (!chunk.physicsBody) chunk.physicsBody = world.CreateBody(bodyDef);
    return chunk;
}

// Índice del bloque (0..15) de una celda local del chunk
export function blockOf(localX, localY) {
    return Math.floor(localY / BLOCK_CELLS) * BLOCKS_PER_SIDE + Math.floor(localX / BLOCK_CELLS);
}

// Crear las colisiones de un bloque del chunk
export function buildBlock(chunk, b) {
    physicsState(chunk);
    if (chunk.blockFixtures[b]) return;

    const body = chunk.physicsBody;
    const cells = chunk.materials;
    const x0 = (b % BLOCKS_PER_SIDE) * BLOCK_CELLS;
    const y0 = Math.floor(b / BLOCKS_PER_SIDE) * BLOCK_CELLS;
    const fixtures = [];
    // Rectángulos en celdas LOCALES del chunk (x, y, ancho, alto...):
    // los dibuja la vista de depuración "Greedy meshing" (tecla M)
    const rects = [];

    visited.fill(0);

    for (let y = 0; y < BLOCK_CELLS; y++) {
        for (let x = 0; x < BLOCK_CELLS; x++) {
            if (visited[y * BLOCK_CELLS + x] || cells[(y0 + y) * CHUNK_CELLS + x0 + x] === MATERIAL.EMPTY) continue;

            // Celdas sólidas consecutivas hacia la derecha
            let width = 0;
            while (
                x + width < BLOCK_CELLS &&
                !visited[y * BLOCK_CELLS + x + width] &&
                cells[(y0 + y) * CHUNK_CELLS + x0 + x + width] !== MATERIAL.EMPTY
            ) {
                width++;
            }

            // Extender el rectángulo hacia abajo
            let height = 1;
            expand: while (y + height < BLOCK_CELLS) {
                for (let dx = 0; dx < width; dx++) {
                    if (visited[(y + height) * BLOCK_CELLS + x + dx] ||
                        cells[(y0 + y + height) * CHUNK_CELLS + x0 + x + dx] === MATERIAL.EMPTY) {
                        break expand;
                    }
                }
                height++;
            }

            for (let dy = 0; dy < height; dy++) {
                for (let dx = 0; dx < width; dx++) visited[(y + dy) * BLOCK_CELLS + x + dx] = 1;
            }

            rects.push(x0 + x, y0 + y, width, height);

            const pixelWidth = width * CELL_SIZE;
            const pixelHeight = height * CELL_SIZE;
            const centerX = (chunk.chunkX * CHUNK_CELLS + x0 + x) * CELL_SIZE + pixelWidth / 2;
            const centerY = (chunk.chunkY * CHUNK_CELLS + y0 + y) * CELL_SIZE + pixelHeight / 2;

            // SetAsBox recibe la MITAD del ancho/alto, en metros
            boxCenter.Set(centerX / METER, centerY / METER);
            boxShape.SetAsBox(pixelWidth / (2 * METER), pixelHeight / (2 * METER), boxCenter, 0);

            // Fixture estática: no necesita densidad (copia la forma)
            fixtures.push(body.CreateFixture(boxShape, 0));
        }
    }

    chunk.blockFixtures[b] = fixtures;
    chunk.blockRects[b] = rects;
    chunk.blockCount++;
    chunk.rectsDirty = true;
}

// Borrar las colisiones de un bloque
export function clearBlock(chunk, b) {
    const fixtures = chunk.blockFixtures?.[b];
    if (!fixtures) return;
    for (let k = 0; k < fixtures.length; k++) chunk.physicsBody.DestroyFixture(fixtures[k]);
    chunk.blockFixtures[b] = null;
    chunk.blockRects[b] = null;
    chunk.blockCount--;
    chunk.rectsDirty = true;
}

// Rehacer un bloque (celdas cambiadas) si tenía colisiones
export function rebuildBlock(chunk, b) {
    if (!chunk.blockFixtures?.[b]) return;
    clearBlock(chunk, b);
    buildBlock(chunk, b);
}

// Lista de rectángulos del chunk para la vista de depuración (se arma
// solo cuando cambió algún bloque)
export function refreshDebugRects(chunk) {
    if (!chunk.rectsDirty) return;
    chunk.rectsDirty = false;
    const out = chunk.physicsRects;
    out.length = 0;
    for (const rects of chunk.blockRects) if (rects) for (let k = 0; k < rects.length; k++) out.push(rects[k]);
}

// Destruir todas las colisiones de un chunk (al descargarlo o reiniciar)
export function destroyChunkPhysics(chunk) {
    if (chunk.physicsBody) {
        world.DestroyBody(chunk.physicsBody);
        chunk.physicsBody = null;
    }
    if (chunk.blockFixtures) {
        chunk.blockFixtures.fill(null);
        chunk.blockRects.fill(null);
        chunk.blockCount = 0;
        chunk.physicsRects.length = 0;
    }
}
