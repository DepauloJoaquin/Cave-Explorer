// =====================================================================
// ★ NÚCLEO DEL TERRENO · TERRAIN MANAGER
// =====================================================================
// Es el "dueño" del terreno. Todo el resto del juego le pregunta o le
// pide cambios a esta clase:
//
//   update()        carga los chunks que la cámara ve (+1 de margen)
//                   y descarga los lejanos. Cada chunk cargado tiene
//                   sprite (imagen); el cuerpo de colisiones (LiquidFun)
//                   lo tienen solo los que tienen partículas cerca.
//   getCell()       ¿qué material hay en una celda? (cargada o no)
//   setCell()       cambiar el material de una celda (excavar, congelar,
//                   colocar hielo...). Queda guardado para siempre en
//                   this.modified, así al volver a cargar el chunk se ve
//                   igual.
//   syncPhysics()   crea/suelta colisiones según dónde hay partículas
//                   y rehace las de los chunks modificados.
//   flushTextures() sube a la GPU las imágenes de los chunks modificados.
//   cellTemp        temperatura de las celdas que NO están a 20 °C
//                   (mapa disperso: solo se guardan las "interesantes").
//
// Patrón importante: los cambios se marcan como "sucios" y se aplican
// una vez por frame/paso. Así 100 celdas excavadas en un frame cuestan
// una sola reconstrucción de física y una sola subida de textura.
// =====================================================================

import { Container } from 'pixi.js';

import {
  CHUNK_PIXELS,
  CHUNK_CELLS,
  CELL_SIZE,
  MATERIAL
} from './config.js';

import {
  createChunk,
  setChunkCell,
  tintChunkCell,
  flushChunkTexture,
  destroyChunkGraphics
} from './chunk.js';

import { getMaterial } from './worldGenerator.js';

import {
    buildBlock,
    clearBlock,
    rebuildBlock,
    blockOf,
    refreshDebugRects as refreshChunkDebugRects,
    destroyChunkPhysics,
    BLOCKS_PER_CHUNK
} from './terrainPhysics.js';

import { BLOCKS_PER_SIDE } from './config.js';

import { AMBIENT } from '../elements/elements.js';

// Chunks cargados más allá del borde de la pantalla (cada lado)
const LOAD_MARGIN = 2;
// Se descargan recién cuando quedan más lejos que esto
const UNLOAD_MARGIN = 3;
// Chunks del margen exterior que se crean como máximo por frame
const MAX_CREATE_PER_FRAME = 2;
// Resultado de update() cuando no se creó nada (sin crear arrays)
const NO_CHUNKS = Object.freeze([]);
// Pasos de física que un chunk sin partículas cerca conserva sus
// colisiones antes de soltarlas (120 = 2 s)
const PHYSICS_LINGER = 120;

// Clave numérica de un chunk (evita crear strings en los bucles calientes).
// Desplaza las coordenadas para que sean positivas y las "empaqueta"
// en un solo número: (cx, cy) -> cx * 65536 + cy.
export function chunkId(cx, cy) {
  return (cx + 32768) * 65536 + (cy + 32768);
}

// Clave numérica de un bloque de colisiones (8x8 celdas, coordenadas
// globales de bloque): (bx, by) -> (bx + OFFSET) * SHIFT + (by + OFFSET)
export const BLOCK_ID_SHIFT = 2097152;
export const BLOCK_ID_OFFSET = 1048576;

// Clave numérica de una celda global
export function cellKey(cx, cy) {
  return (cx + 1048576) * 2097152 + (cy + 1048576);
}

export function cellFromKey(key) {
  const cx = Math.floor(key / 2097152) - 1048576;
  const cy = key - (cx + 1048576) * 2097152 - 1048576;
  return [cx, cy];
}


class IndexedTemperatureMap extends Map {

    constructor() {
        super();
        this.byChunk = new Map();
    }

    getChunkId(key) {
        const [cellX, cellY] = cellFromKey(key);

        const cx = Math.floor(cellX / CHUNK_CELLS);
        const cy = Math.floor(cellY / CHUNK_CELLS);

        return chunkId(cx, cy);
    }

      set(key, value) {

      // Si la celda ya está indexada, solo actualizar su temperatura
      if (super.has(key)) {
          return super.set(key, value);
      }

      const id = this.getChunkId(key);

      let bucket = this.byChunk.get(id);

      if (!bucket) {
          bucket = new Set();
          this.byChunk.set(id, bucket);
      }

      bucket.add(key);

      return super.set(key, value);
  }

    delete(key) {
        if (!this.has(key)) {
            return false;
        }

        const id = this.getChunkId(key);
        const bucket = this.byChunk.get(id);

        if (bucket) {
            bucket.delete(key);

            if (bucket.size === 0) {
                this.byChunk.delete(id);
            }
        }

        return super.delete(key);
    }

    clear() {
        super.clear();
        this.byChunk.clear();
    }
}


export class TerrainManager {
  constructor(seed) {
    this.seed = seed;
    this.container = new Container();
    // Mapas de materiales de los chunks (no se ve: lo dibuja el pipeline
    // aparte para el shader de materiales)
    this.materialContainer = new Container();
    // Sube cada vez que cambia lo que muestra materialContainer (el
    // pipeline rehace su mapa de materiales solo entonces)
    this.materialVersion = 0;

    this.chunks = new Map();      // "cx,cy" -> chunk
    this.chunkIndex = new Map();  // chunkId -> chunk

    // Celdas modificadas por chunk: "cx,cy" -> Map(index -> material)
    this.modified = new Map();

    // Chunks cuyas colisiones necesitan actualizarse
    this.physicsDirtyChunks = new Set();

    // Chunks cuya textura cambió en este frame
    this.textureDirtyChunks = new Set();

    // Temperatura de las celdas que no están a temperatura ambiente
    this.cellTemp = new IndexedTemperatureMap();   // cellKey -> °C
    this.cellLatent = new Map();  // cellKey -> progreso del cambio de fase (0-1)
    this.glowing = new Set();     // celdas dibujadas incandescentes
  }

  // -------------------------------------------------------------------
  // CONSULTAS
  // -------------------------------------------------------------------

  // Material de una celda global. Busca en este orden:
  //   1. chunk cargado (lo más rápido)
  //   2. modificación guardada de un chunk descargado
  //   3. generador procedural
  getCell(cellX, cellY) {
    // A qué chunk pertenece la celda
    const chunkX = Math.floor(cellX / CHUNK_CELLS);
    const chunkY = Math.floor(cellY / CHUNK_CELLS);

    const chunk = this.chunkIndex.get(chunkId(chunkX, chunkY));

    // Posición dentro del chunk (0..31) e índice en los arrays planos
    const localX = cellX - chunkX * CHUNK_CELLS;
    const localY = cellY - chunkY * CHUNK_CELLS;
    const index = localY * CHUNK_CELLS + localX;

    if (chunk) {
      return chunk.materials[index];
    }

    const modified = this.modified.get(`${chunkX},${chunkY}`)?.get(index);

    if (modified !== undefined) {
      return modified;
    }

    return getMaterial(cellX, cellY, this.seed);
  }

  // Igual que getCell pero devuelve -1 si el chunk no está cargado
  getLoadedCell(cellX, cellY) {
    const chunkX = Math.floor(cellX / CHUNK_CELLS);
    const chunkY = Math.floor(cellY / CHUNK_CELLS);
    const chunk = this.chunkIndex.get(chunkId(chunkX, chunkY));

    if (!chunk) return -1;

    return chunk.materials[
      (cellY - chunkY * CHUNK_CELLS) * CHUNK_CELLS +
      (cellX - chunkX * CHUNK_CELLS)
    ];
  }

  isLoadedAt(x, y) {
    return this.chunkIndex.has(chunkId(
      Math.floor(x / CHUNK_PIXELS),
      Math.floor(y / CHUNK_PIXELS)
    ));
  }

  // Consultar terreno desde coordenadas de píxeles
  getMaterialAt(x, y) {
    const cellX = Math.floor(x / CELL_SIZE);
    const cellY = Math.floor(y / CELL_SIZE);

    return this.getCell(cellX, cellY);
  }

  // -------------------------------------------------------------------
  // TEMPERATURA DE CELDAS
  // -------------------------------------------------------------------

  getCellTemp(cellX, cellY) {
    return this.cellTemp.get(cellKey(cellX, cellY)) ?? AMBIENT;
  }

  setCellTemp(cellX, cellY, temperature) {
    const key = cellKey(cellX, cellY);

    if (Math.abs(temperature - AMBIENT) < 0.5) {
      this.cellTemp.delete(key);
    } else {
      this.cellTemp.set(key, temperature);
    }
  }

  tintCell(cellX, cellY, temperature) {
    const chunkX = Math.floor(cellX / CHUNK_CELLS);
    const chunkY = Math.floor(cellY / CHUNK_CELLS);
    const chunk = this.chunkIndex.get(chunkId(chunkX, chunkY));

    if (!chunk) return;

    tintChunkCell(
      chunk,
      cellX - chunkX * CHUNK_CELLS,
      cellY - chunkY * CHUNK_CELLS,
      temperature,
      this.seed
    );

    this.textureDirtyChunks.add(chunk);
  }

  // -------------------------------------------------------------------
  // MODIFICACIONES
  // -------------------------------------------------------------------

  setCell(cellX, cellY, material) {
    const chunkX = Math.floor(cellX / CHUNK_CELLS);
    const chunkY = Math.floor(cellY / CHUNK_CELLS);

    const localX = cellX - chunkX * CHUNK_CELLS;
    const localY = cellY - chunkY * CHUNK_CELLS;

    const key = `${chunkX},${chunkY}`;
    const index = localY * CHUNK_CELLS + localX;

    if (this.getCell(cellX, cellY) === material) {
      return false;
    }

    // Registrar el cambio permanentemente
    if (!this.modified.has(key)) {
      this.modified.set(key, new Map());
    }

    this.modified.get(key).set(index, material);

    // Una celda nueva empieza sin historial de temperatura
    const ck = cellKey(cellX, cellY);
    this.cellTemp.delete(ck);
    this.cellLatent.delete(ck);
    this.glowing.delete(ck);

    // Modificar el chunk visible
    const chunk = this.chunks.get(key);

    if (chunk) {
      setChunkCell(chunk, localX, localY, material, this.seed);
      this.textureDirtyChunks.add(chunk);
      // Avisar que las colisiones de ese bloque cambiaron
      chunk.physicsDirtyMask = (chunk.physicsDirtyMask ?? 0) | (1 << blockOf(localX, localY));
      this.physicsDirtyChunks.add(key);
    }

    return true;
  }

  destroyCell(cellX, cellY) {
    if (this.getCell(cellX, cellY) === MATERIAL.EMPTY) {
      return false;
    }

    return this.setCell(cellX, cellY, MATERIAL.EMPTY);
  }

  // Recorrer las celdas dentro de un círculo
  forEachCellInCircle(x, y, radius, callback) {
    const minX = Math.floor((x - radius) / CELL_SIZE);
    const maxX = Math.floor((x + radius) / CELL_SIZE);

    const minY = Math.floor((y - radius) / CELL_SIZE);
    const maxY = Math.floor((y + radius) / CELL_SIZE);

    for (let cy = minY; cy <= maxY; cy++) {
      for (let cx = minX; cx <= maxX; cx++) {

        const centerX = (cx + 0.5) * CELL_SIZE;
        const centerY = (cy + 0.5) * CELL_SIZE;

        const dx = centerX - x;
        const dy = centerY - y;

        if (dx * dx + dy * dy > radius * radius) {
          continue;
        }

        callback(cx, cy);
      }
    }
  }

  // Destruir un área circular
  destroyCircle(x, y, radius) {
    let destroyed = 0;

    this.forEachCellInCircle(x, y, radius, (cx, cy) => {
      if (this.destroyCell(cx, cy)) {
        destroyed++;
      }
    });

    return destroyed;
  }

  // Carga/descarga de chunks según la cámara ("streaming" del mundo).
  // Devuelve las claves de los chunks recién creados (main.js las usa
  // para generar las piletas una sola vez).
  //
  // viewWidth/viewHeight: lo que se ve, en px del MUNDO (con zoom 2 es la
  // mitad de la pantalla: se cargan muchos menos chunks).
  // margin: chunks extra alrededor de la vista (menú -> Cámara).
  //
  // OPTIMIZACIONES:
  //   - Si la vista sigue en los mismos chunks y no falta crear ninguno,
  //     no hace nada (antes armaba ~100 strings y un Set en CADA frame:
  //     a 240 FPS eran 24.000 strings por segundo para el recolector).
  //   - Los chunks visibles (+1) se crean enseguida; los del margen
  //     exterior se reparten de a MAX_CREATE_PER_FRAME por frame, los
  //     más cercanos primero. Antes al cruzar un borde se creaban 8-10
  //     chunks (textura + colisiones) en el mismo frame: un tirón.
  update(centerX, centerY, viewWidth, viewHeight, margin = LOAD_MARGIN) {
    const vx0 = Math.floor((centerX - viewWidth / 2) / CHUNK_PIXELS);
    const vx1 = Math.floor((centerX + viewWidth / 2) / CHUNK_PIXELS);
    const vy0 = Math.floor((centerY - viewHeight / 2) / CHUNK_PIXELS);
    const vy1 = Math.floor((centerY + viewHeight / 2) / CHUNK_PIXELS);

    const left = vx0 - margin;
    const right = vx1 + margin;
    const top = vy0 - margin;
    const bottom = vy1 + margin;

    if (left === this.lastLeft && right === this.lastRight &&
        top === this.lastTop && bottom === this.lastBottom && !this.pendingChunks) {
      return NO_CHUNKS;
    }
    this.lastLeft = left;
    this.lastRight = right;
    this.lastTop = top;
    this.lastBottom = bottom;

    const created = [];
    const later = [];

    for (let cy = top; cy <= bottom; cy++) {
      for (let cx = left; cx <= right; cx++) {
        if (this.chunkIndex.has(chunkId(cx, cy))) continue;

        const urgent = cx >= vx0 - 1 && cx <= vx1 + 1 && cy >= vy0 - 1 && cy <= vy1 + 1;
        if (urgent) {
          created.push(this.loadChunk(cx, cy));
        } else {
          const dx = cx - (vx0 + vx1) / 2;
          const dy = cy - (vy0 + vy1) / 2;
          later.push({ cx, cy, d: dx * dx + dy * dy });
        }
      }
    }

    // Margen exterior: de a pocos por frame, los más cercanos primero
    if (later.length > 0) {
      later.sort((a, b) => a.d - b.d);
      const n = Math.min(later.length, MAX_CREATE_PER_FRAME);
      for (let k = 0; k < n; k++) created.push(this.loadChunk(later[k].cx, later[k].cy));
    }
    this.pendingChunks = later.length > MAX_CREATE_PER_FRAME;

    // Descargar chunks lejanos (con un chunk más de tolerancia)
    const extra = UNLOAD_MARGIN - LOAD_MARGIN;

    for (const [key, chunk] of this.chunks) {
      const far = chunk.chunkX < left - extra || chunk.chunkX > right + extra ||
                  chunk.chunkY < top - extra || chunk.chunkY > bottom + extra;

      if (far) {

        // Eliminar el cuerpo físico
        destroyChunkPhysics(chunk);
        this.physicsDirtyChunks.delete(key);
        this.textureDirtyChunks.delete(chunk);
        this.container.removeChild(chunk.sprite);
        this.materialContainer.removeChild(chunk.matSprite);
        destroyChunkGraphics(chunk);

        this.chunks.delete(key);
        this.chunkIndex.delete(chunkId(chunk.chunkX, chunk.chunkY));
      }
    }

    return created;
  }

  // CULLING: ocultar los chunks fuera de la vista (x0..y1 en px del
  // mundo). Pixi no descarta lo que está fuera de pantalla: antes se
  // recorrían y dibujaban TODOS los chunks cargados 3 veces por frame
  // (escena, oclusión de luces y materiales); con margen 3 eran ~180.
  // Solo se recorre la lista cuando la vista cambia de chunk.
  cull(x0, y0, x1, y1) {
    const cx0 = Math.floor(x0 / CHUNK_PIXELS);
    const cx1 = Math.floor(x1 / CHUNK_PIXELS);
    const cy0 = Math.floor(y0 / CHUNK_PIXELS);
    const cy1 = Math.floor(y1 / CHUNK_PIXELS);
    const c = this.cullRect ?? (this.cullRect = { cx0: 0, cx1: -1, cy0: 0, cy1: -1, count: -1 });
    if (cx0 === c.cx0 && cx1 === c.cx1 && cy0 === c.cy0 && cy1 === c.cy1 && this.chunks.size === c.count) return;
    c.cx0 = cx0; c.cx1 = cx1; c.cy0 = cy0; c.cy1 = cy1; c.count = this.chunks.size;
    this.materialVersion++;
    for (const chunk of this.chunks.values()) {
      const on = chunk.chunkX >= cx0 && chunk.chunkX <= cx1 && chunk.chunkY >= cy0 && chunk.chunkY <= cy1;
      chunk.sprite.visible = on;
      chunk.matSprite.visible = on;
    }
  }

  // Crear un chunk (datos y textura). Devuelve su clave. Las colisiones
  // NO se crean acá: syncPhysics() las crea cuando hay partículas cerca.
  loadChunk(cx, cy) {
    const key = `${cx},${cy}`;
    const chunk = createChunk(cx, cy, this.seed, this.modified.get(key));
    chunk.physicsBody = null;
    this.chunks.set(key, chunk);
    this.chunkIndex.set(chunkId(cx, cy), chunk);
    this.container.addChild(chunk.sprite);
    this.materialContainer.addChild(chunk.matSprite);
    return key;
  }

  // Subir a la GPU las texturas que cambiaron
  flushTextures() {
    for (const chunk of this.textureDirtyChunks) {
      if (chunk.matDirty) this.materialVersion++;
      flushChunkTexture(chunk);
    }

    this.textureDirtyChunks.clear();
  }

  // Se llama antes de cada world.Step() de LiquidFun.
  //
  // OPTIMIZACIÓN (la más grande de LiquidFun): solo tienen colisiones
  // los BLOQUES de 8x8 celdas (64 px) con partículas y los que están a
  // `ring` bloques de ellos. occupied = ids de bloques con partículas
  // (occupiedBlocks() en particles.js). En cada subpaso LiquidFun revisa
  // todos los rectángulos del terreno dentro de la caja que encierra a
  // TODAS las partículas: con el zoom alejado eran ~7000 rectángulos y
  // se llevaban el 90% de world.Step.
  // ring: LiquidFun limita a una partícula a moverse un diámetro por
  // subpaso; main.js pasa cuántos bloques puede recorrer en un paso
  // entero, así nunca llega a un bloque sin colisiones.
  // Los bloques que se quedan sin partículas sueltan sus colisiones
  // después de PHYSICS_LINGER pasos (así no se rehacen a cada rato).
  syncPhysics(occupied, ring = 1) {
      const step = (this.physicsStep = (this.physicsStep ?? 0) + 1);

      // 1. Rehacer los bloques donde cambiaron celdas (solo los que
      //    tienen colisiones; los demás se crean ya actualizados)
      for (const key of this.physicsDirtyChunks) {
          const chunk = this.chunks.get(key);
          if (!chunk) continue;
          const mask = chunk.physicsDirtyMask;
          chunk.physicsDirtyMask = 0;
          if (!chunk.blockCount) continue;
          for (let b = 0; b < BLOCKS_PER_CHUNK; b++) {
              if (mask & (1 << b)) rebuildBlock(chunk, b);
          }
      }
      this.physicsDirtyChunks.clear();

      // 2. Crear las que faltan alrededor de las partículas
      let lastId = -1;
      let lastChunk = null;
      for (const id of occupied) {
          const gbx = Math.floor(id / BLOCK_ID_SHIFT) - BLOCK_ID_OFFSET;
          const gby = (id % BLOCK_ID_SHIFT) - BLOCK_ID_OFFSET;
          for (let by = gby - ring; by <= gby + ring; by++) {
              const cy = Math.floor(by / BLOCKS_PER_SIDE);
              const ly = by - cy * BLOCKS_PER_SIDE;
              for (let bx = gbx - ring; bx <= gbx + ring; bx++) {
                  const cx = Math.floor(bx / BLOCKS_PER_SIDE);
                  const cid = chunkId(cx, cy);
                  // Casi siempre es el mismo chunk que el anterior
                  const chunk = cid === lastId ? lastChunk : this.chunkIndex.get(cid);
                  lastId = cid;
                  lastChunk = chunk;
                  if (!chunk) continue;
                  const b = ly * BLOCKS_PER_SIDE + (bx - cx * BLOCKS_PER_SIDE);
                  if (!chunk.blockFixtures?.[b]) buildBlock(chunk, b);
                  chunk.blockUsed[b] = step;
              }
          }
      }

      // Depuración / A-B (consola: game.terrain.physicsEverywhere = true):
      // colisiones en todos los chunks cargados, como antes
      if (this.physicsEverywhere) {
          for (const chunk of this.chunks.values()) {
              for (let b = 0; b < BLOCKS_PER_CHUNK; b++) {
                  if (!chunk.blockFixtures?.[b]) buildBlock(chunk, b);
                  chunk.blockUsed[b] = step;
              }
          }
      }

      // 3. Soltar las que no se usan hace rato (revisado cada 30 pasos)
      if (step % 30 === 0) {
          for (const chunk of this.chunks.values()) {
              if (!chunk.blockCount) continue;
              for (let b = 0; b < BLOCKS_PER_CHUNK; b++) {
                  if (chunk.blockFixtures[b] && step - chunk.blockUsed[b] > PHYSICS_LINGER) {
                      clearBlock(chunk, b);
                  }
              }
              if (!chunk.blockCount) destroyChunkPhysics(chunk);
          }
      }
  }

  // Bloques con colisiones (monitor de rendimiento)
  get physicsCount() {
      let n = 0;
      for (const chunk of this.chunks.values()) n += chunk.blockCount ?? 0;
      return n;
  }

  // Rectángulos de colisión al día para la vista "Greedy meshing" (M)
  refreshDebugRects() {
      for (const chunk of this.chunks.values()) if (chunk.blockFixtures) refreshChunkDebugRects(chunk);
  }


  // ¿Están cargados todos los chunks de esta zona? (en píxeles)
  areChunksLoaded(left, right, top, bottom) {
    const x0 = Math.floor(left / CHUNK_PIXELS);
    const x1 = Math.floor(right / CHUNK_PIXELS);
    const y0 = Math.floor(top / CHUNK_PIXELS);
    const y1 = Math.floor(bottom / CHUNK_PIXELS);

    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!this.chunks.has(`${cx},${cy}`)) return false;
      }
    }

    return true;
  }


  // Volver el mundo a como lo generó la seed (reinicio de la partida):
  // descarga todos los chunks y olvida las modificaciones.
  reset() {
    for (const chunk of this.chunks.values()) {
      destroyChunkPhysics(chunk);
      this.container.removeChild(chunk.sprite);
      this.materialContainer.removeChild(chunk.matSprite);
      destroyChunkGraphics(chunk);
    }

    this.chunks.clear();
    this.chunkIndex.clear();
    this.lastLeft = undefined;   // obliga a update() a recalcular
    this.pendingChunks = false;
    this.modified.clear();
    this.physicsDirtyChunks.clear();
    this.textureDirtyChunks.clear();
    this.cellTemp.clear();
    this.cellLatent.clear();
    this.glowing.clear();
  }

  get count() {
    return this.chunks.size;
  }
}
