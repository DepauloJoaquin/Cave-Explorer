// =====================================================================
// ★ NÚCLEO LIQUIDFUN · PARTÍCULAS (líquidos, polvos y gases)
// =====================================================================
// Este archivo es la capa entre el juego y los sistemas de partículas
// de LiquidFun. Hace 5 cosas:
//   1. Crea los sistemas de partículas.
//   2. Crea partículas (spawnParticle, createFluidPool).
//   3. Da acceso rápido a sus buffers en memoria (view).
//   4. Las dibuja cada frame (renderParticles) y calcula sus luces.
//   5. Guarda/recupera las que quedan fuera de los chunks cargados.
//
// Cómo funciona LiquidFun por dentro (resumen):
//   Cada partícula es un círculo de radio fijo con posición y
//   velocidad. En cada world.Step() el motor calcula la PRESIÓN entre
//   partículas vecinas (si están muy juntas se empujan), la
//   viscosidad, la gravedad y los choques contra las fixtures del
//   terreno. Con miles de partículas eso se comporta como un fluido
//   (método parecido a SPH, "smoothed particle hydrodynamics").
//   Los "flags" cambian el comportamiento de cada partícula:
//     b2_waterParticle    agua normal
//     b2_viscousParticle  viscosa (lava, petróleo)
//     b2_powderParticle   polvo: no tiene presión, se apila (arena)
//
// Hay dos sistemas de partículas:
//   0 = materia densa (líquidos y polvos): cae con la gravedad y todos
//       sus elementos chocan entre sí (el agua empuja a la lava, etc.).
//   1 = gases: sin gravedad; cada gas recibe su propio empuje
//       (vapor sube, CO2 baja) en applyGasForces().
//
// El estado de cada partícula se guarda dentro de su color de LiquidFun
// (que viaja con la partícula aunque el buffer se reordene):
//   r     = id del elemento (0 = partícula destruida)
//   g, b  = temperatura en 16 bits ((°C + 300) * 10)
//   a     = progreso del cambio de fase (calor latente acumulado)
// =====================================================================

import { Container, ParticleContainer, Particle, Texture, Rectangle } from 'pixi.js';
import { createSoftBlur } from './metaballs.js';
import { Box2D, METER, world } from '../physics/world.js';
import { ELEMENTS, byId, byKey, incandescentColor } from '../elements/elements.js';
import { CHUNK_PIXELS, BLOCK_PIXELS } from '../terrain/config.js';

// Radio de las partículas: 0.08 m = 8 px (igual a una celda).
// Se puede cambiar desde el menú (Partículas -> radio físico): al
// cambiarlo se reinicia la partida (ver setParticleRadius).
export let PARTICLE_RADIUS = 0.08;
export let RADIUS_PX = PARTICLE_RADIUS * METER;

// Máximo de partículas por sistema [densas, gases] (rendimiento).
// Lo cambia el menú (Partículas -> cantidad máxima).
const MAX_COUNT = [4500, 1800];

// -------------------------------------
// SISTEMAS
// -------------------------------------

// Crear un sistema de partículas dentro del mundo de LiquidFun.
// gravityScale: 1 = gravedad normal, 0 = flotan.
// Sin tope interno de LiquidFun (0 = ilimitado): el tope lo pone
// spawnParticle con MAX_COUNT, así se puede subir o bajar en vivo.
function createSystem(gravityScale) {
    const system = world.CreateParticleSystem(
        new Box2D.b2ParticleSystemDef()
    );
    system.SetRadius(PARTICLE_RADIUS);
    system.SetGravityScale(gravityScale);
    system.SetMaxParticleCount(0);
    return system;
}

export const SYSTEMS = [
    createSystem(1),
    createSystem(0)
];

// -------------------------------------
// AJUSTES DEL MENÚ (Partículas)
// -------------------------------------

// Valores que se leen en los bucles calientes (copiados de settings)
const tune = {
    gasRise: 1,
    gasDiffusion: 1,
    gasDrag: 1,
    smoothing: true
};

// Cambiar el radio físico de TODAS las partículas. LiquidFun avisa que
// cambiarlo con partículas vivas las hace "explotar", por eso main.js
// lo llama justo al reiniciar la partida (sin partículas).
export function setParticleRadius(radius) {
    const r = Math.max(0.04, Math.min(0.16, radius));
    PARTICLE_RADIUS = r;
    RADIUS_PX = r * METER;
    for (const sys of SYSTEMS) sys.SetRadius(r);
}

// Aplicar los ajustes del menú que no necesitan reiniciar
export function applyParticleSettings(s) {
    MAX_COUNT[0] = Math.max(200, s.particleMaxDense | 0);
    MAX_COUNT[1] = Math.max(100, s.particleMaxGas | 0);

    // Si se bajó el tope, sobran partículas: se borran las últimas
    for (let k = 0; k < 2; k++) {
        const v = view(k);
        for (let i = MAX_COUNT[k]; i < v.count; i++) {
            if (Box2D.HEAPU8[v.col + i * 4] !== 0) killParticle(v, i);
        }
    }

    const dense = SYSTEMS[0];
    dense.SetDensity(s.particleDensity);
    dense.SetDamping(s.particleDamping);
    dense.SetGravityScale(s.particleGravity);
    SYSTEMS[1].SetDensity(s.particleDensity);
    SYSTEMS[1].SetDamping(s.particleDamping);

    tune.gasRise = s.gasRise;
    tune.gasDiffusion = s.gasDiffusion;
    tune.gasDrag = s.gasDrag;
    tune.smoothing = !!s.particleSmoothing;

    setVisualSizes(s.liquidSize, s.powderSize, s.gasSize, s.gasOpacity);
}

export function getMaxCounts() {
    return MAX_COUNT;
}

// En qué sistema va cada elemento
export function systemIndex(element) {
    return element.state === 'gas' ? 1 : 0;
}

// Flag de comportamiento de LiquidFun según el elemento
export function particleFlags(element) {
    switch (element.flags) {
        case 'viscous': return Box2D.b2_viscousParticle;
        case 'powder': return Box2D.b2_powderParticle;
        default: return Box2D.b2_waterParticle;
    }
}

// -------------------------------------
// TEMPERATURA CODIFICADA
// -------------------------------------

export function encodeTemp(t) {
    const v = Math.round((t + 300) * 10);
    return v < 0 ? 0 : v > 65535 ? 65535 : v;
}

export function decodeTemp(hi, lo) {
    return ((hi << 8) | lo) / 10 - 300;
}

// -------------------------------------
// ACCESO A LOS BUFFERS
// -------------------------------------

// Devuelve offsets dentro de Box2D.HEAPF32 / HEAPU8. Son válidos hasta
// que se cree una partícula nueva o se ejecute world.Step().
//
// Cómo leer la partícula i con lo que devuelve:
//   x   = HEAPF32[pos + i*2]     * METER   (en píxeles)
//   y   = HEAPF32[pos + i*2 + 1] * METER
//   vx  = HEAPF32[vel + i*2]               (en metros/segundo)
//   vy  = HEAPF32[vel + i*2 + 1]
//   r,g,b,a = HEAPU8[col + i*4 + 0..3]     (elemento, temp, temp, latente)
// pos y vel están divididos por 4 (>> 2) porque HEAPF32 se indexa de
// a floats (4 bytes) y getPointer devuelve una dirección en bytes.
//
// OPTIMIZACIÓN: se llama varias veces por frame, así que NO crea un
// objeto nuevo cada vez. Hay un objeto fijo por sistema (VIEWS) que
// se reutiliza y solo se le actualizan los números.
const VIEWS = [
    { sys: SYSTEMS[0], count: 0, pos: 0, vel: 0, col: 0 },
    { sys: SYSTEMS[1], count: 0, pos: 0, vel: 0, col: 0 }
];

export function view(index) {
    const v = VIEWS[index];
    const sys = v.sys;

    v.count = sys.GetParticleCount();

    if (v.count > 0) {
        v.pos = Box2D.getPointer(sys.GetPositionBuffer()) >> 2;
        v.vel = Box2D.getPointer(sys.GetVelocityBuffer()) >> 2;
        v.col = Box2D.getPointer(sys.GetColorBuffer());
    }

    return v;
}

// Bloques de colisión (8x8 celdas, ver config.js) donde hay partículas
// vivas, como ids numéricos (BLOCK_ID_* en terrainManager.js).
// OPTIMIZACIÓN: el terreno solo crea colisiones de LiquidFun en estos
// bloques y alrededor (terrain.syncPhysics): en cada subpaso LiquidFun
// revisa TODOS los rectángulos del terreno que caen dentro de la caja
// que encierra a todas las partículas, y con piletas de punta a punta
// de la pantalla eran ~7000 rectángulos (el 90% del costo de
// world.Step). Set reutilizado: sin basura por paso.
const occupied = new Set();
const BLOCK_ID_SHIFT = 2097152;
const BLOCK_ID_OFFSET = 1048576;

export function occupiedBlocks() {
    occupied.clear();
    const U = Box2D.HEAPU8;
    const F = Box2D.HEAPF32;
    const inv = METER / BLOCK_PIXELS;

    for (let s = 0; s < 2; s++) {
        const v = view(s);
        let last = -1;
        for (let i = 0; i < v.count; i++) {
            if (U[v.col + i * 4] === 0) continue;
            const bx = Math.floor(F[v.pos + i * 2] * inv);
            const by = Math.floor(F[v.pos + i * 2 + 1] * inv);
            const id = (bx + BLOCK_ID_OFFSET) * BLOCK_ID_SHIFT + (by + BLOCK_ID_OFFSET);
            // Las partículas vecinas suelen estar juntas en el buffer
            if (id !== last) {
                occupied.add(id);
                last = id;
            }
        }
    }
    return occupied;
}

// Destruir una partícula y marcarla (r = 0) para que nadie la lea
export function killParticle(v, i) {
    Box2D.HEAPU8[v.col + i * 4] = 0;
    v.sys.DestroyParticle(i);
}

// -------------------------------------
// DISPAROS QUE ATRAVIESAN LÍQUIDOS
// -------------------------------------
// Cuánto reacciona cada elemento a una bala (1 = agua). Los viscosos
// casi no se mueven (la bala se "hunde"); los polvos saltan; los gases
// se apartan mucho.
const SHOT_RESPONSE = new Float32Array(256);
for (const e of ELEMENTS) {
    if (e.state === 'solid') continue;
    SHOT_RESPONSE[e.id] = e.shotResponse
        ?? (e.state === 'gas' ? 1.6 : e.state === 'powder' ? 0.8 : e.flags === 'viscous' ? 0.3 : 1);
}

// segs: Float32Array con count tramos de bala de este frame, 7 números
// por tramo: x0, y0, x1, y1 (px), dirX, dirY (unitario), fuerza (m/s).
// Una sola pasada por las partículas para TODAS las balas: primero se
// descarta por la caja que encierra todos los tramos (casi todas las
// partículas quedan afuera con 4 comparaciones).
// Devuelve cuántas partículas tocó y deja en shotHit la posición de
// la primera (para el sonido y la salpicadura).
export const shotHit = { x: 0, y: 0, liquid: 0 };
const SHOT_REACH = 11;     // px alrededor de la línea de la bala

export function shotImpulse(segs, count) {
    if (count === 0) return 0;
    let bx0 = Infinity;
    let by0 = Infinity;
    let bx1 = -Infinity;
    let by1 = -Infinity;
    for (let s = 0; s < count; s++) {
        const o = s * 7;
        bx0 = Math.min(bx0, segs[o], segs[o + 2]);
        bx1 = Math.max(bx1, segs[o], segs[o + 2]);
        by0 = Math.min(by0, segs[o + 1], segs[o + 3]);
        by1 = Math.max(by1, segs[o + 1], segs[o + 3]);
    }
    // A metros (las posiciones de LiquidFun están en metros)
    const R = SHOT_REACH / METER;
    const mx0 = bx0 / METER - R;
    const my0 = by0 / METER - R;
    const mx1 = bx1 / METER + R;
    const my1 = by1 / METER + R;
    const R2 = R * R;

    const F = Box2D.HEAPF32;
    const U = Box2D.HEAPU8;
    let hits = 0;
    shotHit.liquid = 0;

    for (let sys = 0; sys < 2; sys++) {
        const v = view(sys);
        for (let i = 0; i < v.count; i++) {
            const px = F[v.pos + i * 2];
            if (px < mx0 || px > mx1) continue;
            const py = F[v.pos + i * 2 + 1];
            if (py < my0 || py > my1) continue;
            const id = U[v.col + i * 4];
            const resp = SHOT_RESPONSE[id];
            if (resp === 0) continue;

            for (let s = 0; s < count; s++) {
                const o = s * 7;
                const ax = segs[o] / METER;
                const ay = segs[o + 1] / METER;
                const ex = segs[o + 2] / METER - ax;
                const ey = segs[o + 3] / METER - ay;
                const len2 = ex * ex + ey * ey;
                let t = len2 > 0 ? ((px - ax) * ex + (py - ay) * ey) / len2 : 0;
                if (t < 0) t = 0;
                else if (t > 1) t = 1;
                const cx = ax + ex * t;
                const cy = ay + ey * t;
                const dx = px - cx;
                const dy = py - cy;
                const d2 = dx * dx + dy * dy;
                if (d2 > R2) continue;

                // Empuje en la dirección de la bala + hacia afuera de su
                // línea (abre un "túnel") + un poco hacia arriba
                // (salpicadura). Más fuerte cerca de la línea.
                const d = Math.sqrt(d2);
                const fall = 1 - d / R;
                const k = segs[o + 6] * resp * fall;
                const nx = d > 1e-5 ? dx / d : 0;
                const ny = d > 1e-5 ? dy / d : 0;
                const vi = v.vel + i * 2;
                F[vi] += segs[o + 4] * k * 0.7 + nx * k * 0.6 + (Math.random() - 0.5) * k * 0.3;
                F[vi + 1] += segs[o + 5] * k * 0.7 + ny * k * 0.6 - k * 0.35;
                if (hits === 0) {
                    shotHit.x = px * METER;
                    shotHit.y = py * METER;
                }
                if (sys === 0) shotHit.liquid = id;
                hits++;
                break;
            }
        }
    }
    return hits;
}

// ¿Hay algún líquido o polvo a menos de r píxeles de (x, y)?
// (para no poner cosas adentro de una pileta; recorre todo el sistema,
// así que no llamarlo cada frame)
export function denseParticleNear(x, y, r) {
    const v = view(0);
    if (v.count === 0) return false;
    const F = Box2D.HEAPF32;
    const U = Box2D.HEAPU8;
    const mx = x / METER;
    const my = y / METER;
    const rr = (r / METER) * (r / METER);
    for (let i = 0; i < v.count; i++) {
        if (U[v.col + i * 4] === 0) continue;
        const dx = F[v.pos + i * 2] - mx;
        const dy = F[v.pos + i * 2 + 1] - my;
        if (dx * dx + dy * dy < rr) return true;
    }
    return false;
}

export function particleCount() {
    return SYSTEMS[0].GetParticleCount() + SYSTEMS[1].GetParticleCount();
}

// -------------------------------------
// CREACIÓN
// -------------------------------------

// Objetos reutilizables: crear objetos de Box2D reserva memoria en
// WebAssembly que JavaScript no libera solo, así que se crean una vez.
const tmpPos = new Box2D.b2Vec2(0, 0);
const tmpVel = new Box2D.b2Vec2(0, 0);
const tmpColor = new Box2D.b2ParticleColor(1, 0, 0, 0);
const particleDef = new Box2D.b2ParticleDef();

// Crear UNA partícula del elemento en (x, y) píxeles.
// Devuelve su índice, o -1 si no se pudo (sólido o sistema lleno).
export function spawnParticle(keyOrElement, x, y, temperature, vx = 0, vy = 0) {
    const element = typeof keyOrElement === 'string'
        ? byKey[keyOrElement]
        : keyOrElement;

    if (!element || element.state === 'solid') return -1;

    const s = systemIndex(element);
    const sys = SYSTEMS[s];

    if (sys.GetParticleCount() >= MAX_COUNT[s]) return -1;

    const t = encodeTemp(temperature ?? element.temp);

    tmpPos.Set(x / METER, y / METER);
    tmpVel.Set(vx, vy);
    tmpColor.Set(element.id, t >> 8, t & 255, 0);

    particleDef.set_position(tmpPos);
    particleDef.set_velocity(tmpVel);
    particleDef.set_color(tmpColor);
    particleDef.set_flags(particleFlags(element));

    return sys.CreateParticle(particleDef);
}

// Pileta: { type, positions:[{x,y}] } o { type, x, y, width, height }
export function createFluidPool(pool) {
    const element = byKey[pool.type];
    if (!element) return 0;

    let positions = pool.positions;

    // Prueba manual (tecla P): generar posiciones en una cuadrícula
    if (!Array.isArray(positions)) {
        positions = [];
        const spacing = 13;
        for (let py = pool.y + spacing / 2; py < pool.y + pool.height; py += spacing) {
            for (let px = pool.x + spacing / 2; px < pool.x + pool.width; px += spacing) {
                positions.push({ x: px, y: py });
            }
        }
    }

    const s = systemIndex(element);
    if (positions.length > MAX_COUNT[s] - SYSTEMS[s].GetParticleCount()) {
        console.warn('No hay capacidad para este depósito:', pool.id);
        return 0;
    }

    for (const p of positions) {
        spawnParticle(element, p.x, p.y);
    }

    return positions.length;
}

export function createWaterPool(x, y) {
    return createFluidPool({
        type: 'water',
        x,
        y,
        width: 156,
        height: 104
    });
}

// -------------------------------------
// FUERZAS DE LOS GASES (cada paso de física)
// -------------------------------------

// El sistema de gases no tiene gravedad: acá se escribe directo en el
// buffer de velocidades de LiquidFun para que cada gas suba o baje
// según su "buoyancy" (flotación), con un poco de movimiento aleatorio
// (difusión) y rozamiento con el aire.
export function applyGasForces(dt) {
    const v = view(1);
    if (v.count === 0) return;

    const F = Box2D.HEAPF32;
    const U = Box2D.HEAPU8;
    const drag = Math.max(0, 1 - 1.6 * tune.gasDrag * dt);
    const diffusion = 6 * tune.gasDiffusion * dt;
    const rise = 10 * tune.gasRise * dt;

    for (let i = 0; i < v.count; i++) {
        const element = byId[U[v.col + i * 4]];
        if (!element) continue;

        const vi = v.vel + i * 2;

        F[vi] = (F[vi] + (Math.random() - 0.5) * diffusion) * drag;
        F[vi + 1] = (F[vi + 1] - element.buoyancy * rise) * drag;
    }
}

// -------------------------------------
// CONGELAR PARTÍCULAS FUERA DE LA ZONA CARGADA
// -------------------------------------
// Si una partícula queda en un chunk descargado (sin colisiones) se
// guarda y se elimina; cuando el chunk vuelve a cargarse, reaparece.

const frozen = new Map(); // "cx,cy" -> [{ id, x, y, temp }]

// zone (opcional): rectángulo de chunks { cx0, cx1, cy0, cy1 } donde las
// partículas se SIMULAN. Fuera de él se guardan aunque el chunk esté
// cargado: el terreno se carga con más margen (es barato) pero simular
// partículas lejos de la pantalla es lo que cuesta (LiquidFun,
// temperatura y dibujo crecen con la cantidad de partículas).
function inZone(zone, cx, cy) {
    return !zone || (cx >= zone.cx0 && cx <= zone.cx1 && cy >= zone.cy0 && cy <= zone.cy1);
}

export function updateStreaming(terrain, zone = null) {
    const U = Box2D.HEAPU8;
    const F = Box2D.HEAPF32;

    for (let s = 0; s < 2; s++) {
        const v = view(s);

        for (let i = 0; i < v.count; i++) {
            const base = v.col + i * 4;
            const id = U[base];
            if (id === 0) continue;

            const x = F[v.pos + i * 2] * METER;
            const y = F[v.pos + i * 2 + 1] * METER;

            const cx = Math.floor(x / CHUNK_PIXELS);
            const cy = Math.floor(y / CHUNK_PIXELS);

            if (terrain.isLoadedAt(x, y) && inZone(zone, cx, cy)) continue;

            const key = `${cx},${cy}`;

            if (!frozen.has(key)) frozen.set(key, []);

            frozen.get(key).push({
                id,
                x,
                y,
                temp: decodeTemp(U[base + 1], U[base + 2])
            });

            killParticle(v, i);
        }
    }

    for (const [key, list] of frozen) {
        if (!terrain.chunks.has(key)) continue;

        if (zone) {
            const comma = key.indexOf(',');
            const cx = +key.slice(0, comma);
            const cy = +key.slice(comma + 1);
            if (!inZone(zone, cx, cy)) continue;
        }

        for (const p of list) {
            spawnParticle(byId[p.id], p.x, p.y, p.temp);
        }

        frozen.delete(key);
    }
}

// Partículas guardadas fuera de la zona simulada (para el benchmark)
export function frozenCount() {
    let n = 0;
    for (const list of frozen.values()) n += list.length;
    return n;
}

// -------------------------------------
// RENDER
// -------------------------------------

// LiquidFun no dibuja nada: solo calcula posiciones. Cada frame se
// leen las posiciones y se ubica un sprite por partícula en un
// ParticleContainer de PixiJS (uno por elemento, para darle a cada uno
// su filtro: metaballs a los líquidos, desenfoque a los gases).
//
// OPTIMIZACIÓN (gráficos integrados): antes era un Graphics con un
// circle() por partícula. Pixi tenía que convertir CADA círculo en
// triángulos en cada frame (miles de círculos = varios ms de CPU) y
// subir toda esa geometría. Un ParticleContainer reutiliza los mismos
// sprites y solo sube posición y color: es un único lote para la GPU.
export const particleContainer = new Container();
export const liquidGraphics = [];

// Texturas: un círculo de 16 px (radio 8 = una partícula) y un cuadrado
function circleTexture(radius) {
    const size = radius * 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(radius, radius, radius, 0, Math.PI * 2);
    ctx.fill();
    return Texture.from(canvas);
}

const CIRCLE_TEX = circleTexture(8);
const SQUARE_TEX = Texture.WHITE;

// -------------------------------------
// TABLAS PRECALCULADAS (se arman UNA vez al cargar el archivo)
// -------------------------------------
// Consejo del profesor: en las funciones que corren cada frame no usar
// strings, no crear objetos/arrays/funciones nuevas y precalcular todo
// lo posible. Por eso todo lo que renderParticles necesita saber de un
// elemento se guarda acá en arrays indexados por su id (un número):
// leer KIND[id] es mucho más barato que comparar element.state === 'gas'.

const KIND_NONE = 0;    // sólido o id inexistente: no se dibuja
const KIND_LIQUID = 1;
const KIND_POWDER = 2;
const KIND_GAS = 3;

const KIND = new Uint8Array(256);         // id -> tipo de dibujo
const DRAW_COLOR = new Uint32Array(256);  // id -> color de render
const DRAW_ALPHA = new Float32Array(256); // id -> transparencia (gases)
const INCANDESCENT = new Uint8Array(256); // id -> 1 si el color depende de la temperatura
const layerById = [];                     // id -> capa (ParticleContainer + sprites)
const layerList = [];                     // las mismas capas, sin huecos

const GAS_SCALE = 1.15;      // los gases se ven un poco más grandes
const POWDER_SIZE = 7;

// Tamaño visual del sprite según el radio físico (8 px = 1)
function radiusScale() {
    return RADIUS_PX / 8;
}

// Una capa por elemento: el contenedor y su reserva de sprites. Los
// sprites NO se crean ni se destruyen cada frame: el sprite k de la
// reserva siempre ocupa el lugar k del contenedor.
function createLayer(kind, alpha) {
    const powder = kind === KIND_POWDER;
    const container = new ParticleContainer({
        texture: powder ? SQUARE_TEX : CIRCLE_TEX,
        dynamicProperties: { position: true, color: true, vertex: false, rotation: false, uvs: false }
    });
    // ParticleContainer no calcula su tamaño. Los filtros (metaballs,
    // desenfoque) necesitan saber qué zona procesar: se usa filterArea,
    // en coordenadas del mundo, con la caja que ocupan las partículas.
    //
    // OJO: NO usar boundsArea. En PixiJS 8 los filtros calculan su zona
    // con getFastGlobalBounds(), que aplica la posición de la cámara
    // (worldLayer) DOS veces cuando hay boundsArea: la zona del filtro
    // quedaba corrida y el líquido se cortaba en línea recta o
    // desaparecía según dónde estuviera la cámara.
    const area = new Rectangle(0, 0, 0, 0);
    container.filterArea = area;
    const baseScale = powder ? POWDER_SIZE : kind === KIND_GAS ? GAS_SCALE : 1;
    return {
        container,
        area,
        kind,
        x0: 0, y0: 0, x1: 0, y1: 0,
        pool: [],
        used: 0,
        texture: powder ? SQUARE_TEX : CIRCLE_TEX,
        baseScale,
        scale: baseScale,
        baseAlpha: alpha,
        alpha
    };
}

// Tamaño visual (menú -> Partículas). Cambia los sprites ya creados.
function setVisualSizes(liquid = 1, powder = 1, gas = 1, gasOpacity = 1) {
    const r = radiusScale();
    for (const layer of layerList) {
        const mult = layer.kind === KIND_POWDER ? powder : layer.kind === KIND_GAS ? gas : liquid;
        const scale = layer.baseScale * mult * r;
        const alpha = layer.kind === KIND_GAS ? Math.min(1, layer.baseAlpha * gasOpacity) : layer.alpha;
        if (scale === layer.scale && alpha === layer.alpha) continue;
        layer.scale = scale;
        layer.alpha = alpha;
        for (const p of layer.pool) {
            p.scaleX = scale;
            p.scaleY = scale;
            p.alpha = alpha;
        }
        // La escala es una propiedad "estática" del ParticleContainer:
        // hay que avisarle que la vuelva a subir a la GPU
        layer.container.update();
    }
}

function layerSprite(layer, k) {
    let p = layer.pool[k];
    if (!p) {
        p = new Particle({
            texture: layer.texture,
            anchorX: 0.5,
            anchorY: 0.5,
            scaleX: layer.scale,
            scaleY: layer.scale,
            alpha: layer.alpha
        });
        layer.pool[k] = p;
    }
    return p;
}

// Orden de dibujo: líquidos abajo, después polvos y gases arriba.
// (Este bloque corre una sola vez, al importar el archivo.)
const DRAW_ORDER = [KIND_LIQUID, KIND_POWDER, KIND_GAS];
const STATE_TO_KIND = { liquid: KIND_LIQUID, powder: KIND_POWDER, gas: KIND_GAS };

for (const kind of DRAW_ORDER) {
    for (const element of ELEMENTS) {
        if (STATE_TO_KIND[element.state] !== kind) continue;

        const id = element.id;
        KIND[id] = kind;
        DRAW_COLOR[id] = element.color ?? 0xffffff;
        DRAW_ALPHA[id] = element.alpha ?? 0.5;
        INCANDESCENT[id] = element.incandescent ? 1 : 0;

        const layer = createLayer(kind, kind === KIND_GAS ? DRAW_ALPHA[id] : 1);
        layerById[id] = layer;
        layerList.push(layer);
        const view = layer.container;

        if (kind === KIND_LIQUID) {
            // metaballs.js elige el estilo pixel art según el líquido
            view.liquidKey = element.key;
            liquidGraphics.push(view);
        } else if (kind === KIND_GAS) {
            // Desenfoque propio (ver metaballs.js: el BlurFilter de Pixi
            // dejaba restos de frames anteriores)
            layer.blur = createSoftBlur(2.2);
            view.filters = layer.blur;
            if (element.blend === 'add') view.blendMode = 'add';
        }

        particleContainer.addChild(view);
    }
}

// Desenfoque de los gases: se puede apagar (menú -> Gráficos)
export function setGasBlur(on) {
    for (const layer of layerList) {
        if (layer.blur) layer.container.filters = on ? layer.blur : null;
    }
}

// Rectángulo visible (mundo) + margen: lo de afuera no se dibuja.
// main.js lo actualiza cada frame con setRenderBounds().
let viewX0 = -Infinity;
let viewY0 = -Infinity;
let viewX1 = Infinity;
let viewY1 = Infinity;

export function setRenderBounds(x0, y0, x1, y1) {
    viewX0 = x0;
    viewY0 = y0;
    viewX1 = x1;
    viewY1 = y1;
}

// Margen alrededor de las partículas para la zona del filtro: el radio
// de la partícula (los filtros suman su propio padding para el blur)
const AREA_MARGIN = 12;

// Cuántas partículas se dibujaron en el último frame (benchmark)
let lastDrawn = 0;

// Se ejecuta CADA FRAME, una vez por partícula: acá adentro solo hay
// números, lecturas de arrays y variables ya creadas.
//
// ahead: segundos desde el último paso de física (0 a 1/60). La física
// corre a 60 pasos fijos por segundo, pero con un monitor de 144/240 Hz
// se dibujan 2-4 frames por paso: sin esto las partículas avanzan "a
// saltos" de 60 Hz. Se proyecta cada una con su velocidad
// (posición + velocidad * ahead): se mueven suave a cualquier FPS sin
// cambiar la simulación.
export function renderParticles(ahead = 0) {
    for (let g = 0; g < layerList.length; g++) {
        const layer = layerList[g];
        layer.used = 0;
        layer.x0 = Infinity;
        layer.y0 = Infinity;
        layer.x1 = -Infinity;
        layer.y1 = -Infinity;
    }

    const F = Box2D.HEAPF32;
    const U = Box2D.HEAPU8;
    const t = tune.smoothing ? Math.max(0, Math.min(ahead, 1 / 30)) : 0;
    let drawn = 0;

    for (let s = 0; s < 2; s++) {
        const v = view(s);
        const pos = v.pos;
        const vel = v.vel;
        const col = v.col;

        for (let i = 0; i < v.count; i++) {
            const base = col + i * 4;
            const id = U[base];
            const kind = KIND[id];
            if (kind === KIND_NONE) continue;

            const i2 = i * 2;
            const x = (F[pos + i2] + F[vel + i2] * t) * METER;
            if (x < viewX0 || x > viewX1) continue;
            const y = (F[pos + i2 + 1] + F[vel + i2 + 1] * t) * METER;
            if (y < viewY0 || y > viewY1) continue;
            drawn++;

            const layer = layerById[id];
            const sprite = layerSprite(layer, layer.used++);

            sprite.x = x;
            sprite.y = y;

            // Caja que ocupan las partículas de este elemento
            if (x < layer.x0) layer.x0 = x;
            if (x > layer.x1) layer.x1 = x;
            if (y < layer.y0) layer.y0 = y;
            if (y > layer.y1) layer.y1 = y;
            sprite.tint = INCANDESCENT[id] === 1
                ? incandescentColor(decodeTemp(U[base + 1], U[base + 2]))
                : DRAW_COLOR[id];
        }
    }

    lastDrawn = drawn;

    // El sprite k siempre está en el lugar k: solo cambia cuántos hay
    for (let g = 0; g < layerList.length; g++) {
        const layer = layerList[g];
        const children = layer.container.particleChildren;
        const n = layer.used;

        if (children.length !== n) {
            for (let k = children.length; k < n; k++) children[k] = layer.pool[k];
            children.length = n;
            layer.container.update();
        }

        // Sin partículas: no gastar los filtros de esta capa
        layer.container.visible = n > 0;

        // Zona del filtro: solo donde hay partículas (mucho menos trabajo
        // que filtrar toda la pantalla por cada líquido)
        if (n > 0) {
            const a = layer.area;
            a.x = layer.x0 - AREA_MARGIN;
            a.y = layer.y0 - AREA_MARGIN;
            a.width = layer.x1 - layer.x0 + AREA_MARGIN * 2;
            a.height = layer.y1 - layer.y0 + AREA_MARGIN * 2;
        }
    }
}

// -------------------------------------
// LUCES
// -------------------------------------

// Las partículas que emiten luz (lava, ácido, fuego...) se agrupan en
// una grilla de 100 px y cada grupo produce UNA luz en su centro, para
// no dibujar una luz por partícula. lighting.js las dibuja.
//
// OPTIMIZADO (consejos del profesor). Antes, cada frame:
//   - armaba un STRING "id,gx,gy" por cada partícula que brilla,
//   - creaba un Map, un objeto por grupo, un objeto por luz,
//   - ordenaba con una función nueva (sort) y copiaba el array (slice).
// Ahora todo se crea una sola vez acá arriba y se reutiliza:
//   - la clave del grupo es un NÚMERO,
//   - los grupos son arrays tipados (sumX, sumY, count...),
//   - las luces son 18 objetos fijos que solo cambian sus valores.

const LIGHT_GRID = 100;      // tamaño de cada grupo (px)
const MAX_LIGHTS = 32;       // tope absoluto (objetos reservados)
let maxFluidLights = 18;     // tope actual (menú -> Gráficos -> luces)

export function setMaxFluidLights(n) {
    maxFluidLights = Math.max(0, Math.min(MAX_LIGHTS, n | 0));
}
const MAX_DISTANCE = 1100;   // solo luces cerca del jugador

// Cuántas casillas de grupo entran en el área alrededor del jugador
// (2 * 1100 / 100 = 22, +2 por redondeo). Con esto la clave del grupo
// es un número chico y acotado.
const LIGHT_SPAN = Math.ceil((MAX_DISTANCE * 2) / LIGHT_GRID) + 2;   // 24
const LIGHT_CELLS = LIGHT_SPAN * LIGHT_SPAN;

// Tabla clave -> número de grupo + 1 (0 = todavía no existe).
// clave = id * LIGHT_CELLS + gy * LIGHT_SPAN + gx   (solo números)
const groupOfKey = new Int32Array(256 * LIGHT_CELLS);

// Datos de los grupos (arrays tipados que crecen si hace falta)
let groupCapacity = 256;
let groupKey = new Int32Array(groupCapacity);
let groupId = new Uint8Array(groupCapacity);
let groupSumX = new Float64Array(groupCapacity);
let groupSumY = new Float64Array(groupCapacity);
let groupCount = new Int32Array(groupCapacity);
let groupDist = new Float64Array(groupCapacity);
let groupUsed = new Uint8Array(groupCapacity);

function growGroups() {
    const n = groupCapacity * 2;
    const grow = (old, Type) => { const a = new Type(n); a.set(old); return a; };
    groupKey = grow(groupKey, Int32Array);
    groupId = grow(groupId, Uint8Array);
    groupSumX = grow(groupSumX, Float64Array);
    groupSumY = grow(groupSumY, Float64Array);
    groupCount = grow(groupCount, Int32Array);
    groupDist = new Float64Array(n);
    groupUsed = new Uint8Array(n);
    groupCapacity = n;
}

// id -> 1 si emite luz (precalculado, para no leer element.light cada vez)
const EMITS_LIGHT = new Uint8Array(256);
for (const element of ELEMENTS) {
    if (element.light) EMITS_LIGHT[element.id] = 1;
}

// Las 18 luces que se devuelven: objetos fijos, reutilizados
const LIGHT_POOL = [];
for (let k = 0; k < MAX_LIGHTS; k++) {
    LIGHT_POOL.push({ x: 0, y: 0, color: 0, intensity: 0, radius: 0 });
}
const lightsOut = [];   // mismo array todos los frames

export function getFluidLights(playerX, playerY) {
    const F = Box2D.HEAPF32;
    const U = Box2D.HEAPU8;

    // Esquina (en casillas) del área alrededor del jugador
    const gx0 = Math.floor((playerX - MAX_DISTANCE) / LIGHT_GRID);
    const gy0 = Math.floor((playerY - MAX_DISTANCE) / LIGHT_GRID);

    let groups = 0;

    // 1. Agrupar las partículas que brillan
    for (let s = 0; s < 2; s++) {
        const v = view(s);
        const pos = v.pos;
        const col = v.col;

        for (let i = 0; i < v.count; i++) {
            const id = U[col + i * 4];
            if (EMITS_LIGHT[id] === 0) continue;

            const x = F[pos + i * 2] * METER;
            const y = F[pos + i * 2 + 1] * METER;

            const dx = x - playerX;
            const dy = y - playerY;
            if (dx > MAX_DISTANCE || dx < -MAX_DISTANCE ||
                dy > MAX_DISTANCE || dy < -MAX_DISTANCE) {
                continue;
            }

            // Casilla del mundo, relativa al área del jugador (0..23)
            const gx = Math.floor(x / LIGHT_GRID) - gx0;
            const gy = Math.floor(y / LIGHT_GRID) - gy0;
            const key = id * LIGHT_CELLS + gy * LIGHT_SPAN + gx;

            let g = groupOfKey[key] - 1;

            if (g < 0) {
                if (groups === groupCapacity) growGroups();
                g = groups++;
                groupOfKey[key] = g + 1;
                groupKey[g] = key;
                groupId[g] = id;
                groupSumX[g] = 0;
                groupSumY[g] = 0;
                groupCount[g] = 0;
            }

            groupSumX[g] += x;
            groupSumY[g] += y;
            groupCount[g]++;
        }
    }

    // 2. Centro de cada grupo y su distancia al jugador.
    //    De paso se limpia la tabla de claves para el próximo frame
    //    (solo las casillas usadas, no la tabla entera).
    for (let g = 0; g < groups; g++) {
        groupOfKey[groupKey[g]] = 0;
        groupSumX[g] /= groupCount[g];
        groupSumY[g] /= groupCount[g];
        const dx = groupSumX[g] - playerX;
        const dy = groupSumY[g] - playerY;
        groupDist[g] = dx * dx + dy * dy;   // al cuadrado: no hace falta la raíz
        groupUsed[g] = 0;
    }

    // 3. Elegir las 18 más cercanas (sin sort ni funciones nuevas):
    //    se busca la más cercana no usada, 18 veces como máximo.
    const total = groups < maxFluidLights ? groups : maxFluidLights;
    lightsOut.length = total;

    for (let k = 0; k < total; k++) {
        let best = -1;
        let bestDist = Infinity;

        for (let g = 0; g < groups; g++) {
            if (groupUsed[g] === 0 && groupDist[g] < bestDist) {
                bestDist = groupDist[g];
                best = g;
            }
        }

        groupUsed[best] = 1;

        const element = byId[groupId[best]];
        const light = LIGHT_POOL[k];
        light.x = groupSumX[best];
        light.y = groupSumY[best];
        light.color = element.light.color;
        light.intensity = element.light.intensity;
        light.radius = Math.min(200, 95 + Math.sqrt(groupCount[best]) * 7);
        lightsOut[k] = light;
    }

    // Se devuelve SIEMPRE el mismo array (lighting.js solo lo lee)
    return lightsOut;
}

export function getParticleCount() {
    return particleCount();
}

// Números para el benchmark (todo barato: contadores que ya existen)
const statsOut = {
    dense: 0, gas: 0, drawn: 0, frozen: 0,
    maxDense: 0, maxGas: 0,
    contacts: 0, bodyContacts: 0
};

export function getParticleStats() {
    statsOut.dense = SYSTEMS[0].GetParticleCount();
    statsOut.gas = SYSTEMS[1].GetParticleCount();
    statsOut.drawn = lastDrawn;
    statsOut.frozen = frozenCount();
    statsOut.maxDense = MAX_COUNT[0];
    statsOut.maxGas = MAX_COUNT[1];
    statsOut.contacts = SYSTEMS[0].GetContactCount() + SYSTEMS[1].GetContactCount();
    statsOut.bodyContacts = SYSTEMS[0].GetBodyContactCount() + SYSTEMS[1].GetBodyContactCount();
    return statsOut;
}

// Borrar TODAS las partículas (reinicio de la partida). LiquidFun las
// destruye de verdad en el próximo world.Step().
export function clearAllParticles() {
    for (let s = 0; s < 2; s++) {
        const v = view(s);
        for (let i = 0; i < v.count; i++) {
            if (Box2D.HEAPU8[v.col + i * 4] !== 0) killParticle(v, i);
        }
    }
    frozen.clear();
}