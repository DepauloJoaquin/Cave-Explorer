// =====================================================================
// MAIN · PUNTO DE ENTRADA Y CICLO DEL JUEGO
// =====================================================================
// Mapa del proyecto (★ = núcleo del trabajo: terreno + LiquidFun):
//
//   ★ src/terrain/config.js         tamaños de celda y chunk
//   ★ src/terrain/noise.js          ruido determinista (hash, fbm)
//   ★ src/terrain/worldGenerator.js qué material hay en cada celda
//   ★ src/terrain/poolGeometry.js   cámaras donde van las piletas
//   ★ src/terrain/chunk.js          datos + imagen de cada chunk
//   ★ src/terrain/terrainManager.js carga/descarga y cambios del terreno
//   ★ src/terrain/terrainPhysics.js celdas -> colisiones de LiquidFun
//   ★ src/physics/world.js          inicializa LiquidFun (Box2D en wasm)
//   ★ src/fluids/particles.js       sistemas de partículas, dibujo y luces
//   ★ src/fluids/poolGenerator.js   llena las cámaras con líquido
//   ★ src/fluids/metaballs.js       efecto visual de líquido continuo
//
//     src/elements/elements.js      lista de elementos y sus propiedades
//     src/elements/reactions.js     reacciones por contacto
//     src/simulation/simulation.js  temperatura, cambios de fase, reacciones
//     src/tools/tools.js            herramientas del click derecho
//     src/ui/toolPanel.js           panel de herramientas
//     src/player/player.js          personaje, sprite, vida y colisiones
//     src/game/weapon.js            arma: dispara el elemento elegido
//     src/game/enemies.js           criaturas, ataques y reacciones
//     src/game/pathfinding.js       A* sobre la grilla de celdas
//     src/game/sprites.js           carga de sprites (src/assets)
//     src/audio/sound.js            sonidos sintetizados (WebAudio)
//     src/core/camera.js            cámara
//     src/render/pipeline.js        render en GPU: luces/RTX, FSR, FG
//     src/core/settings.js          configuración y presets por GPU
//     src/ui/pauseMenu.js           menú de pausa (Escape)
//     src/game/vfx.js               animaciones pixelfx (tools/export-vfx.mjs)
//
// Orden de cada frame (ver app.ticker.add más abajo):
//   1. Pasos fijos de física a 60 Hz:
//        terrain.syncPhysics() -> applyGasForces() -> world.Step()
//        y cada 2 pasos simulation.tick() (calor y reacciones).
//   2. updateScene(): jugador, cámara, carga de chunks, piletas.
//   3. Herramienta del click derecho y excavación del click izquierdo.
//   4. Dibujo: texturas del terreno, partículas, pincel y luces.
// =====================================================================

import { Application, Container, Graphics } from 'pixi.js';
import { Camera } from './core/camera.js';
import { TerrainManager } from './terrain/terrainManager.js';
import { Player } from './player/player.js';
import { world } from './physics/world.js';
import { RenderPipeline } from './render/pipeline.js';
import { settings, detectGpu, initSettings, onSettingsChange, updateSettings } from './core/settings.js';
import { PauseMenu } from './ui/pauseMenu.js';
import { vfx, loadVfx } from './game/vfx.js';

import { Benchmark } from './debug/benchmark.js';
import { GridOverlay } from './debug/gridOverlay.js';

import {
    particleContainer,
    liquidGraphics,
    createFluidPool,
    createWaterPool,
    renderParticles,
    applyGasForces,
    updateStreaming,
    getFluidLights,
    getParticleCount,
    clearAllParticles,
    setRenderBounds,
    setGasBlur,
    setMaxFluidLights
} from './fluids/particles.js';
import { CHUNK_PIXELS } from './terrain/config.js';

import { setupMetaballs, setFilterResolution } from './fluids/metaballs.js';
import { PoolGenerator } from './fluids/poolGenerator.js';
import { Simulation } from './simulation/simulation.js';
import { ToolPanel } from './ui/toolPanel.js';
import { Hotbar } from './ui/hotbar.js';
import { loadSprites } from './game/sprites.js';
import { EnemyManager, MAX_ENEMIES } from './game/enemies.js';
import { Weapon } from './game/weapon.js';
import { MedkitManager } from './game/medkits.js';
import { sound } from './audio/sound.js';

// CONFIGURACIÓN DEL MUNDO

const params = new URLSearchParams(window.location.search);

const seed = Number.parseInt(
  params.get('seed') ?? '1739',
  10
) || 1739;

// PIXIJS (motor de dibujo 2D sobre WebGL)

const app = new Application();

await app.init({
  resizeTo: window,
  background: '#080d17',
  antialias: false,
  preference: 'webgl',
  // En notebooks con dos placas pide la dedicada; en una integrada no cambia nada
  powerPreference: 'high-performance',
  resolution: 1,
  autoDensity: true
});

document.querySelector('#game').appendChild(app.canvas);

// Configuración: la primera vez elige el preset según la GPU
// (integrada -> Bajo). Después se recuerda lo que eligió el jugador.
const gpu = detectGpu(app.renderer.gl);
initSettings(gpu);
console.info(`GPU: ${gpu.name} (${gpu.tier}) · preset ${settings.preset}`);

// Sprites del personaje, enemigos y arma (src/assets/sprites) y
// animaciones de efectos (src/assets/vfx, hechas con pixelfx)
await Promise.all([loadSprites(), loadVfx()]);
document.querySelector('#seed-label').textContent = seed;

// CAPAS DEL JUEGO
// worldLayer contiene todo lo que está "en el mundo". La cámara mueve
// este contenedor (no cada objeto) para desplazar la vista.
// Orden de dibujo: terreno -> partículas -> jugador -> pincel.
// NO está en app.stage: el pipeline de render (render/pipeline.js) lo
// dibuja a resolución interna y después compone la pantalla.

const worldLayer = new Container();

// TERRENO

const terrain = new TerrainManager(seed);
worldLayer.addChild(terrain.container);

const poolGenerator = new PoolGenerator(seed);

// SIMULACIÓN DE ELEMENTOS

const simulation = new Simulation(terrain);

// JUGADOR

const player = new Player(0, 0, terrain);

const benchmark = new Benchmark();

// Conectar el profiler
simulation.benchmark = benchmark;

// Capa de partículas
worldLayer.addChild(particleContainer);

// Efecto de Metaballs en los líquidos
setupMetaballs(liquidGraphics);

// Botiquines (detrás de los enemigos)
const medkitLayer = new Container();
worldLayer.addChild(medkitLayer);

// Enemigos (entre el líquido y el personaje)
const enemyLayer = new Container();
worldLayer.addChild(enemyLayer);

// Personaje delante del líquido
worldLayer.addChild(player.graphic);

// Disparos del arma (proyectiles y rayos)
const weaponLayer = new Container();
worldLayer.addChild(weaponLayer);

// Animaciones de efectos (explosiones, chispas, curación...)
worldLayer.addChild(vfx.layer);

// Pipeline de render: escena, luces (RTX), escalado (FSR) y FG
const pipeline = new RenderPipeline(app, { worldLayer, occluders: terrain.container });

// Mira del arma
const brushCursor = new Graphics();
worldLayer.addChild(brushCursor);

const enemies = new EnemyManager({ terrain, player, layer: enemyLayer });
const weapon = new Weapon({ player, sim: simulation, terrain, enemies, layer: weaponLayer });
const medkits = new MedkitManager({ terrain, player, layer: medkitLayer, seed });

// Explosiones de las reacciones químicas (hidrógeno, etc.)
simulation.onExplosion = (x, y, power) => {
  enemies.explosion(x, y, power * 0.6);
  sound.play('explosion', { x, y, pitch: 1.2 });
  weapon.shake = Math.min(1, weapon.shake + 0.3 * power);
  weapon.explosionFx(x, y, power * 0.8);
};

// CÁMARA

const camera = new Camera(player.x, player.y);

// INTERFAZ

const coordsEl = document.querySelector('#coordinates');
const chunksEl = document.querySelector('#chunk-count');
const toolPanel = new ToolPanel(document.body);

// El arma dispara lo que esté elegido en el panel
weapon.setTool(toolPanel.active);

// Barra de habilidades con las teclas 1 a 0
const hotbar = new Hotbar(document.body, toolPanel);

toolPanel.onSelect = (tool) => {
  weapon.setTool(tool);
  hotbar.sync(tool);
  sound.play('select');
};

// HUD: vida, bajas, criaturas, sonido, pantalla de muerte
const hud = {
  fill: document.querySelector('#health-fill'),
  ghost: document.querySelector('#health-ghost'),
  text: document.querySelector('#health-text'),
  kills: document.querySelector('#kill-count'),
  enemies: document.querySelector('#enemy-count'),
  vignette: document.querySelector('#damage-vignette'),
  death: document.querySelector('#death-screen'),
  deathKills: document.querySelector('#death-kills'),
  sound: document.querySelector('#sound-toggle')
};

hud.enemies.parentElement.lastChild.textContent = `/${MAX_ENEMIES}`;

function toggleSound() {
  updateSettings({ muted: !settings.muted });
}

hud.sound.addEventListener('click', toggleSound);

// -------------------------------------
// APLICAR LA CONFIGURACIÓN (al iniciar y cada vez que cambia)
// -------------------------------------

const fpsEl = document.querySelector('#fps');
const FILTER_SCALE = { bajo: 0.5, medio: 0.75, alto: 1 };
let lastRenderKey = '';

function applySettings() {
  // Tamaños de render: solo si cambió algo que los afecta
  const renderKey = `${settings.renderScale}|${settings.dprCap}|${settings.lightRes}|${settings.upscaler}`;
  if (renderKey !== lastRenderKey) {
    lastRenderKey = renderKey;
    pipeline.resize();
  } else {
    pipeline.applySettings();
  }

  // Filtros de líquidos y gases a la resolución elegida
  setFilterResolution(Math.max(0.3, pipeline.sceneResolution * (FILTER_SCALE[settings.liquidQuality] ?? 1)));
  setGasBlur(settings.gasBlur);
  setMaxFluidLights(settings.maxLights);

  app.ticker.maxFPS = settings.fpsCap;

  sound.setMuted(settings.muted);
  sound.setVolumes({ master: settings.masterVolume, sfx: settings.sfxVolume, ambient: settings.ambientVolume });
  hud.sound.textContent = settings.muted ? '♪ OFF' : '♪ ON';
  hud.sound.classList.toggle('off', settings.muted);

  vfx.enabled = settings.vfx;
  vfx.hitStopEnabled = settings.hitStop;
  if (!settings.vfx) vfx.reset();

  fpsEl.hidden = !settings.showFps;
  fpsEl.previousElementSibling.hidden = !settings.showFps;
}

applySettings();
onSettingsChange(applySettings);
window.addEventListener('resize', () => setFilterResolution(Math.max(0.3, pipeline.sceneResolution * (FILTER_SCALE[settings.liquidQuality] ?? 1))));

// -------------------------------------
// PAUSA (Escape)
// -------------------------------------

let paused = false;

const pauseMenu = new PauseMenu({
  onOpen() {
    paused = true;
    digging = false;
    usingTool = false;
    player.keys.clear();
    sound.pause();
  },
  onClose() {
    paused = false;
    sound.resume();
  },
  onRestart() {
    pendingReset = true;
  }
});

function updateHud() {
  const hp = Math.max(0, player.hp);
  const pct = `${(hp / player.maxHp) * 100}%`;
  hud.fill.style.width = pct;
  hud.ghost.style.width = pct;
  hud.fill.classList.toggle('mid', hp <= 60 && hp > 30);
  hud.fill.classList.toggle('low', hp <= 30);
  hud.text.textContent = Math.ceil(hp);
  hud.kills.textContent = enemies.kills;
  hud.enemies.textContent = enemies.alive;
  hud.vignette.style.opacity = settings.damageVignette
    ? Math.min(1, player.hurtTimer * 1.2 + (hp < 30 && !player.dead ? 0.25 : 0))
    : 0;
}

// Contador de FPS (promedio cada medio segundo)
let fpsFrames = 0;
let fpsTime = 0;

function updateFps(dtMS) {
  fpsFrames++;
  fpsTime += dtMS;
  if (fpsTime < 500) return;
  const fps = Math.round((fpsFrames * 1000) / fpsTime);
  fpsFrames = 0;
  fpsTime = 0;
  if (!settings.showFps) return;
  fpsEl.textContent = settings.frameGen ? `${fps} FPS (FG)` : `${fps} FPS`;
  fpsEl.classList.toggle('mid', fps < 50 && fps >= 30);
  fpsEl.classList.toggle('low', fps < 30);
}

// Vista de depuración: grilla de celdas (G) y bordes de chunks (C)
const gridOverlay = new GridOverlay(document.querySelector('#game'));

toolPanel.addToggle('Grilla de celdas', 'g', (on) => {
  gridOverlay.showCells = on;
}, '#5cf2ff');

toolPanel.addToggle('Chunks', 'c', (on) => {
  gridOverlay.showChunks = on;
}, '#ffc43d');

// M: rectángulos de colisión del greedy meshing (terrainPhysics.js)
toolPanel.addToggle('Greedy meshing', 'm', (on) => {
  gridOverlay.showMesh = on;
}, '#9dff7a');

let infoInterval = 0;
let streamingInterval = 0;

// Zona donde se simulan partículas (ver updateScene)
const particleZone = { cx0: 0, cx1: 0, cy0: 0, cy1: 0 };
let lastZoneKey = '';
let lastCameraX = 0;
let lastCameraY = 0;
let cameraVX = 0;
let cameraVY = 0;

// Estado del mouse
let digging = false;
let usingTool = false;   // click derecho apretado: dispara
let firePressed = false; // se apretó en este frame (granadas)
let mouseX = 0;
let mouseY = 0;

// Muerte y reinicio
let deathTimer = 0;
let pendingReset = false;
const DEATH_SCREEN_DELAY = 0.9;
const RESET_DELAY = 3.4;

// GAME LOOP

// Pedir piletas para los chunks recién cargados y crear sus partículas
function generatePools(chunkKeys) {
  for (const key of chunkKeys) {
    const [chunkX, chunkY] = key.split(',').map(Number);

    const pools = poolGenerator.generateForChunk(
        terrain,
        chunkX,
        chunkY
    );

    for (const pool of pools) {
        // Sin lugar en LiquidFun: se vuelve a intentar la próxima vez
        // que se cargue ese chunk (en vez de perder la pileta)
        if (createFluidPool(pool) === 0) {
            poolGenerator.generatedChunks.delete(pool.id);
        }
    }
  }
}

// Todo lo que se actualiza una vez por frame (no a paso fijo)
function updateScene(dt) {

  // Actualizar personaje (apunta al cursor)
  player.aimAt(...mouseWorld());
  player.update(dt);
  sound.setListener(player.x, player.y);

  // Seguir al jugador suavemente
  const followSpeed = Math.min(1, 8 * dt);

  camera.x += (player.x - camera.x) * followSpeed;
  camera.y += (player.y - camera.y) * followSpeed;

  // Dimensiones de pantalla
  const width = app.screen.width;
  const height = app.screen.height;

  // Generación procedural (las piletas solo en chunks nuevos)
    const created = benchmark.measure('Terreno procedural', () => {
      return terrain.update(
          camera.x,
          camera.y,
          width,
          height
      );
  });

  benchmark.measure('Generacion de piletas', () => { generatePools(created); });

  // Botiquines en las regiones recién cargadas
  if (created.length > 0) medkits.onChunksCreated(created);

  // ZONA DE PARTÍCULAS
  // El terreno se carga 2 chunks más allá de la pantalla, pero las
  // partículas solo se SIMULAN en la pantalla + 1 chunk, y + 1 chunk
  // más hacia donde se mueve la cámara (al caer, el de abajo). Así no
  // se ve aparecer el líquido y no se simula todo el anillo exterior,
  // que casi duplicaba las partículas (y el costo de LiquidFun).
  if (dt > 0) {
    const vx = (camera.x - lastCameraX) / dt;
    const vy = (camera.y - lastCameraY) / dt;
    cameraVX += (vx - cameraVX) * Math.min(1, dt * 6);
    cameraVY += (vy - cameraVY) * Math.min(1, dt * 6);
  }
  lastCameraX = camera.x;
  lastCameraY = camera.y;

  const LEAD = 0.8;          // segundos de anticipación
  const leadX = Math.max(-CHUNK_PIXELS, Math.min(CHUNK_PIXELS, cameraVX * LEAD));
  const leadY = Math.max(-CHUNK_PIXELS, Math.min(CHUNK_PIXELS, cameraVY * LEAD));

  const zone = particleZone;
  zone.cx0 = Math.floor((camera.x - width / 2 + Math.min(0, leadX)) / CHUNK_PIXELS) - 1;
  zone.cx1 = Math.floor((camera.x + width / 2 + Math.max(0, leadX)) / CHUNK_PIXELS) + 1;
  zone.cy0 = Math.floor((camera.y - height / 2 + Math.min(0, leadY)) / CHUNK_PIXELS) - 1;
  zone.cy1 = Math.floor((camera.y + height / 2 + Math.max(0, leadY)) / CHUNK_PIXELS) + 1;

  const zoneKey = `${zone.cx0},${zone.cx1},${zone.cy0},${zone.cy1}`;
  const zoneChanged = zoneKey !== lastZoneKey;
  lastZoneKey = zoneKey;

  // Guardar/recuperar partículas: enseguida si cambió la zona o hay
  // chunks nuevos (así aparecen antes de entrar en pantalla)
  streamingInterval += dt;
  if (streamingInterval > 0.25 || created.length > 0 || zoneChanged) {
    benchmark.measure('Streaming de fluidos', () => {
        updateStreaming(terrain, zone);
    });

    streamingInterval = 0;
  }

  // Solo se dibujan las partículas visibles (+ margen del desenfoque)
  setRenderBounds(
    camera.x - width / 2 - 48,
    camera.y - height / 2 - 48,
    camera.x + width / 2 + 48,
    camera.y + height / 2 + 48
  );

  // Desplazamiento visual del mundo (+ temblor por explosiones)
  camera.apply(worldLayer, width, height);

  if (weapon.shake > 0 && settings.screenShake > 0) {
    const s = weapon.shake * weapon.shake * 7 * settings.screenShake;
    worldLayer.x += Math.round((Math.random() - 0.5) * s);
    worldLayer.y += Math.round((Math.random() - 0.5) * s);
  }

  // Actualizar información
  infoInterval += dt;

  if (infoInterval > 0.12) {
    coordsEl.textContent =
      `X ${Math.round(player.x)} · Y ${Math.round(player.y)}`;

    chunksEl.textContent =
      `${terrain.count} chunks`;

    toolPanel.showProbe(simulation.probe(...mouseWorld()));

    infoInterval = 0;
  }
}

updateScene(0);

// -------------------------------------
// MUERTE Y REINICIO DE LA SIMULACIÓN
// -------------------------------------

function updateDeath(dt) {
  if (!player.dead) return;

  deathTimer += dt;

  if (deathTimer > DEATH_SCREEN_DELAY) {
    hud.deathKills.textContent = `CRIATURAS ELIMINADAS: ${enemies.kills}`;
    hud.death.classList.add('visible');
  }

  if (deathTimer > RESET_DELAY && !pendingReset) {
    pendingReset = true;
  }
}

// Vuelve todo al estado inicial: terreno de la seed, piletas, sin
// partículas sueltas ni enemigos, jugador con la vida llena.
function resetWorld() {
  pendingReset = false;
  deathTimer = 0;

  clearAllParticles();
  terrain.reset();
  poolGenerator.generatedChunks.clear();
  simulation.reset();
  enemies.reset();
  weapon.reset();
  medkits.reset();
  vfx.reset();

  player.respawn(0, 0);
  camera.x = player.x;
  camera.y = player.y;
  accumulator = 0;

  hud.death.classList.remove('visible');
  sound.play('respawn');
  warpIn();
}

// Teletransporte del astronauta (al empezar y al reaparecer)
function warpIn() {
  vfx.spawn('warp', player.x, player.y + player.height / 2, {
    scale: 0.85,
    // El haz acompaña al astronauta si cae o se mueve mientras aparece
    follow: (fx) => fx.sprite.position.set(Math.round(player.x), Math.round(player.y + player.height / 2))
  });
}

warpIn();

// Acceso desde la consola del navegador para depurar.
// game.step(n) avanza n frames a mano (útil si la pestaña está oculta).
let fakeTime = 0;
window.game = {
  app, simulation, terrain, player, toolPanel, enemies, weapon, sound, medkits, benchmark,
  pipeline, settings, vfx, updateSettings,
  resetWorld,
  step(n = 1, ms = 1000 / 60) {
    if (!fakeTime) fakeTime = app.ticker.lastTime || performance.now();
    for (let k = 0; k < n; k++) {
      fakeTime += ms;
      app.ticker.update(fakeTime);
    }
  },
  setMouse(worldX, worldY) {
    mouseX = worldX + worldLayer.x;
    mouseY = worldY + worldLayer.y;
  },
  setFiring(on) { if (on && !usingTool) firePressed = true; usingTool = on; },
  setDigging(on) { digging = on; }
};

// PASO FIJO DE FÍSICA
// La física siempre avanza de a 1/60 s, aunque el juego corra a 30 o
// a 144 FPS. El "acumulador" junta el tiempo real transcurrido y se
// ejecutan tantos pasos fijos como entren. Así LiquidFun es estable y
// se comporta igual en cualquier computadora.
const FIXED_DT = 1 / 60;
const MAX_STEPS = 2;

// Subiteraciones del solver de partículas que LiquidFun recomienda
const particleIterations =
    world.CalculateReasonableParticleIterations(FIXED_DT);

let accumulator = 0;
let stepCount = 0;
const allLights = [];

// Luz suave alrededor del personaje
const playerLight = { x: 0, y: 0, radius: 110, color: 0xffe4ab, intensity: 0.9 };

let physicsStepsTotal = 0;
let physicsFrames = 0;
let physicsMaxSteps = 0;
let physicsReportTime = performance.now();


let physicsTimeTotal = 0;
let physicsStepTotal = 0;
let physicsReportStart = performance.now();

app.ticker.add((ticker) => {

    // Tiempo del frame
    const dt = Math.min(ticker.deltaMS / 1000, 0.05);
    updateFps(ticker.deltaMS);

    // Reinicio pendiente (al principio del frame: así LiquidFun borra
    // las partículas viejas en el próximo Step antes de crear piletas)
    if (pendingReset) resetWorld();

    // Pausa (menú de Escape): la pantalla sigue mostrando el último frame
    if (paused) return;

    // Hit-stop: todo queda quieto unos milisegundos al golpear fuerte
    if (vfx.freeze > 0) {
        vfx.freeze -= dt;
        return;
    }

    // Frame generation: en los frames generados no se dibuja la escena
    // (ni partículas ni luces); el pipeline re-proyecta el anterior
    const generated = pipeline.beginFrame();

    accumulator += dt;

    let physicsSteps = 0;

    // -------------------------------------
    // FÍSICA A PASO FIJO
    // -------------------------------------

    // Máximo MAX_STEPS pasos por frame. Sin este tope, un frame lento
    // obliga a hacer 3 pasos de física en el siguiente, que lo hacen
    // todavía más lento ("espiral de la muerte": LiquidFun pasaba de
    // 2 ms a 30 ms y el juego caía a 8 FPS). Si no alcanza, la física
    // va un poco más lenta en vez de trabar el juego.
    while (accumulator >= FIXED_DT && physicsSteps < MAX_STEPS) {

        physicsSteps++;

        // Reconstrucción de colisiones del terreno
        benchmark.measure('Colisiones del terreno', () => {
            terrain.syncPhysics();
        });

        // Simulación de gases
        benchmark.measure('Fuerzas de gases', () => {
            applyGasForces(FIXED_DT);
        });

       const physicsStart = performance.now();

        benchmark.measure('LiquidFun', () => {
            world.Step(
                FIXED_DT,
                8,
                3,
                particleIterations
            );
        });

        physicsTimeTotal += performance.now() - physicsStart;
        physicsStepTotal++;

        // Temperatura y reacciones a 30 Hz
        stepCount++;

        if (stepCount % 2 === 0) {
            benchmark.measure('Temperatura y reacciones', () => {
                simulation.tick(FIXED_DT * 2);
            });
        }

        accumulator -= FIXED_DT;
    }

    // El tiempo que no se llegó a simular se descarta
    if (accumulator > FIXED_DT) accumulator = FIXED_DT * 0.5;



    if (performance.now() - physicsReportStart >= 5000) {

    console.table({
    'Pasos promedio por frame':
        physicsFrames > 0
            ? (physicsStepsTotal / physicsFrames).toFixed(2)
            : '0.00',

    'Máximo de pasos por frame': physicsMaxSteps,
    'Frames analizados': physicsFrames,

    'Celdas termicas activas':
        terrain.cellTemp.size,

    'Celdas termicas procesadas':
        simulation.lastThermalCellCount ?? 0,

    'Consultas a vecinos':
        simulation.lastNeighborChecks ?? 0,

    'Celdas termicas omitidas':
        simulation.lastSkippedThermalCells ?? 0,

    // NUEVAS MÉTRICAS
    'Celdas termicas vacias':
        simulation.lastEmptyThermalCells ?? 0,

    'Celdas termicas descargadas':
        simulation.lastUnloadedThermalCells ?? 0
});

    physicsTimeTotal = 0;
    physicsStepTotal = 0;
    physicsReportStart = performance.now();
}




    physicsStepsTotal += physicsSteps;
    physicsFrames++;

    physicsMaxSteps = Math.max(
        physicsMaxSteps,
        physicsSteps
    );

    const now = performance.now();

    if (now - physicsReportTime >= 5000) {

        console.table({
            'Pasos promedio por frame': (
                physicsStepsTotal / physicsFrames
            ).toFixed(2),

            'Máximo de pasos por frame': physicsMaxSteps,

            'Frames analizados': physicsFrames
        });

        physicsStepsTotal = 0;
        physicsFrames = 0;
        physicsMaxSteps = 0;
        physicsReportTime = now;
    }

    // -------------------------------------
    // ACTUALIZACIÓN DEL MUNDO
    // -------------------------------------

    benchmark.measure('Escena y jugador', () => {
        updateScene(dt);
    });

    // Arma (click derecho) y excavación (click izquierdo)
    benchmark.measure('Herramientas', () => {
        // Click izquierdo: el arma dispara el cortador que rompe la roca
        weapon.update(dt, usingTool && !player.dead, firePressed, toolPanel.radius, digging);
        firePressed = false;
    });

    // Enemigos: aparición, persecución, ataques y reacciones
    benchmark.measure('Enemigos', () => {
        const halfW = app.screen.width / 2;
        const halfH = app.screen.height / 2;
        enemies.update(dt, {
            x0: camera.x - halfW,
            x1: camera.x + halfW,
            y0: camera.y - halfH,
            y1: camera.y + halfH
        });
    });

    medkits.update(dt);
    vfx.update(dt);

    // Sonido de las reacciones (vapor, lava que se enfría)
    if (simulation.events.sizzle > 0) {
        const ev = simulation.events;
        sound.play('sizzle', { x: ev.x, y: ev.y, amount: Math.min(1, 0.3 + ev.sizzle / 12) });
        ev.sizzle = 0;
    }

    updateDeath(dt);
    updateHud();

    if (!generated) {
        // Actualizar texturas modificadas
        benchmark.measure('Texturas del terreno', () => {
            terrain.flushTextures();
        });

        // Dibujar partículas
        benchmark.measure('Graficos de fluidos', () => {
            renderParticles();
        });

        // Dibujar indicador del pincel
        drawBrush();
    }

    // -------------------------------------
    // ILUMINACIÓN Y RENDER (pipeline de GPU)
    // -------------------------------------

    benchmark.measure('Iluminacion', () => {
        if (!generated) {
            // Luz del personaje + líquidos + enemigos + botiquines +
            // arma + efectos (array reutilizado, objetos fijos)
            allLights.length = 0;
            allLights.push(playerLight);
            playerLight.x = player.x;
            playerLight.y = player.y;

            const fluidLights = getFluidLights(player.x, player.y);
            for (let k = 0; k < fluidLights.length; k++) allLights.push(fluidLights[k]);
            for (let k = 0; k < enemies.lights.length; k++) allLights.push(enemies.lights[k]);
            for (let k = 0; k < medkits.lights.length; k++) allLights.push(medkits.lights[k]);
            weapon.collectLights(allLights);
            vfx.collectLights(allLights);
        }

        pipeline.render(allLights);
    });

    // Grilla de celdas y chunks (si están activadas)
    gridOverlay.draw(worldLayer, mouseWorld(), terrain);

    // -------------------------------------
    // REGISTRAR MÉTRICAS
    // -------------------------------------

    // Contar partículas de los sistemas de LiquidFun
    

      benchmark.recordFrame(
      ticker.elapsedMS,
      getParticleCount(),
      terrain.count
    );
});




// -------------------------------------
// MOUSE
// -------------------------------------

const canvas = app.canvas;

canvas.style.setProperty('cursor', 'crosshair', 'important');

// Posición del mouse en píxeles de la pantalla del juego
function updateMouse(event) {
  const rect = canvas.getBoundingClientRect();

  mouseX = (event.clientX - rect.left) *
    (app.screen.width / rect.width);

  mouseY = (event.clientY - rect.top) *
    (app.screen.height / rect.height);
}

// Posición del mouse en coordenadas del mundo
function mouseWorld() {
  return [mouseX - worldLayer.x, mouseY - worldLayer.y];
}

// (El click izquierdo ya no excava en el cursor: el arma dispara el
// cortador de roca, ver weapon.js -> fireDig / digImpact)

// Mira del arma, del color del elemento elegido. El tamaño muestra el
// caudal (rueda del mouse).
function drawBrush() {
  const [x, y] = mouseWorld();
  const color = Number.parseInt(toolPanel.active.color.slice(1, 7), 16);
  const r = 5 + toolPanel.radius * 0.12;
  const gap = 3;
  const alpha = usingTool ? 1 : 0.75;

  brushCursor.clear()
    .circle(x, y, r)
    .stroke({ width: 1.5, color, alpha })
    .moveTo(x - r - 5, y).lineTo(x - r + gap, y)
    .moveTo(x + r - gap, y).lineTo(x + r + 5, y)
    .moveTo(x, y - r - 5).lineTo(x, y - r + gap)
    .moveTo(x, y + r - gap).lineTo(x, y + r + 5)
    .stroke({ width: 1.5, color: 0xffffff, alpha: alpha * 0.85 })
    .circle(x, y, 1)
    .fill({ color, alpha });
}

// Evitar el menú del navegador al hacer click derecho
canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

canvas.addEventListener('pointerdown', (event) => {
  updateMouse(event);

  if (event.button === 0) {
    digging = true;
  } else if (event.button === 2) {
    usingTool = true;
    firePressed = true;
  } else {
    return;
  }

  canvas.setPointerCapture(event.pointerId);
});

canvas.addEventListener('pointermove', (event) => {
  updateMouse(event);

  // Botones que se sueltan o se agregan mientras otro sigue apretado
  if (!(event.buttons & 1)) digging = false;
  if (!(event.buttons & 2)) usingTool = false;
  if ((event.buttons & 2) && !usingTool && canvas.hasPointerCapture(event.pointerId)) {
    usingTool = true;
  }
});

window.addEventListener('pointerup', (event) => {
  if (!(event.buttons & 1)) digging = false;
  if (!(event.buttons & 2)) usingTool = false;
});

window.addEventListener('blur', () => {
  digging = false;
  usingTool = false;
});

// Rueda del mouse: tamaño del pincel
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  toolPanel.changeRadius(event.deltaY < 0 ? 4 : -4);
}, { passive: false });


// -------------------------------------
// PRUEBA DE AGUA
// -------------------------------------

window.addEventListener('keydown', (event) => {

    const key = event.key.toLowerCase();

    if (key === 'p' && !event.repeat) {

        createWaterPool(
            player.x - 75,
            player.y - 150
        );
    }

    // N: activar / silenciar el sonido
    if (key === 'n' && !event.repeat) toggleSound();

    // Q / E: elemento anterior / siguiente
    if (key === 'q' && !event.repeat) toolPanel.cycle(-1);
    if (key === 'e' && !event.repeat) toolPanel.cycle(1);

});
