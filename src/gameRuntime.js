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
//     src/core/camera.js            cámara (seguimiento y zoom)
//     src/render/pipeline.js        render en GPU: luces/RTX, FSR, FG
//     src/core/settings.js          configuración y presets por GPU
//     src/ui/pauseMenu.js           menú de pausa (Escape)
//     src/game/vfx.js               animaciones pixelfx (tools/export-vfx.mjs)
//     src/debug/benchmark.js        monitor de rendimiento (F10)
//
// Orden de cada frame (ver frame() más abajo):
//   1. Pasos fijos de física a 60 Hz:
//        terrain.syncPhysics() -> applyGasForces() -> world.Step()
//        y cada 2 pasos simulation.tick() (calor y reacciones).
//   2. updateScene(): jugador, cámara, carga de chunks, piletas.
//   3. Herramienta del click derecho y excavación del click izquierdo.
//   4. Dibujo: texturas del terreno, partículas (interpoladas), pincel,
//      luces y la pantalla final (app.render, medido en el benchmark).
//
// FPS SIN LÍMITE: la lógica y el dibujo corren en cada frame con el
// tiempo real (dt), pero la física SIEMPRE avanza de a 1/60 s. Con más
// FPS no cambia nada de la simulación: solo se dibuja más seguido (las
// partículas se proyectan con su velocidad entre pasos para que no
// se muevan a saltos). Ver setFrameMode() para los modos de límite.
// =====================================================================

import { Application, Container, Graphics } from 'pixi.js';
import { Camera } from './core/camera.js';
import { TerrainManager } from './terrain/terrainManager.js';
import { Player } from './player/player.js';
import { world, wasmFlavor, Box2D } from './physics/world.js';
import { RenderPipeline, MAT_MARGIN } from './render/pipeline.js';
import {
  settings, detectGpu, initSettings, onSettingsChange, updateSettings,
  FPS_UNLIMITED, FPS_VSYNC
} from './core/settings.js';
import { PauseMenu } from './ui/pauseMenu.js';
import { vfx, loadVfx } from './game/vfx.js';
import { TorchManager } from './game/torches.js';

import { Benchmark } from './debug/benchmark.js';
import { GridOverlay } from './debug/gridOverlay.js';

import {
    particleContainer,
    liquidGraphics,
    createFluidPool,
    createWaterPool,
    spawnParticle,
    renderParticles,
    applyGasForces,
    updateStreaming,
    getFluidLights,
    getParticleCount,
    getParticleStats,
    clearAllParticles,
    setRenderBounds,
    setGasBlur,
    setMaxFluidLights,
    applyParticleSettings,
    setParticleRadius,
    occupiedBlocks,
    view as particleView,
    PARTICLE_RADIUS,
    RADIUS_PX
} from './fluids/particles.js';
import { CHUNK_PIXELS, BLOCK_PIXELS } from './terrain/config.js';

import { setupMetaballs, setFilterResolution, setLiquidThreshold } from './fluids/metaballs.js';
import { PoolGenerator } from './fluids/poolGenerator.js';
import { Simulation, updateContactRadius } from './simulation/simulation.js';
import { ToolPanel } from './ui/toolPanel.js';
import { Hotbar } from './ui/hotbar.js';
import { loadSprites } from './game/sprites.js';
import { EnemyManager, MAX_ENEMIES } from './game/enemies.js';
import { Weapon, shotgunSpread } from './game/weapon.js';
import { MedkitManager } from './game/medkits.js';
import { sound } from './audio/sound.js';
import { setupUiSounds } from './ui/uiSounds.js';
import { HudTranslator } from './ui/hudTranslator.js';

import {
    translate,
    onLanguageChange
} from './i18n/i18n.js';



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

// Pixi dibuja la pantalla solo en cada tick. Se saca ese dibujo
// automático y se hace a mano al final de frame(): así se puede medir
// en el benchmark ("Render final") y funciona igual en el modo sin límite.
app.ticker.remove(app.render, app);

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
// y escala (zoom) este contenedor (no cada objeto) para desplazar la vista.
// Orden de dibujo: terreno -> partículas -> jugador -> pincel.
// NO está en app.stage: el pipeline de render (render/pipeline.js) lo
// dibuja a resolución interna y después compone la pantalla.

const worldLayer = new Container();

// TERRENO

const terrain = new TerrainManager(seed);
worldLayer.addChild(terrain.container);

// Antorchas en la pared del fondo (detrás de líquidos y personajes)
const torches = new TorchManager({ terrain, layer: worldLayer, seed });

const poolGenerator = new PoolGenerator(seed);

// SIMULACIÓN DE ELEMENTOS

const simulation = new Simulation(terrain);

// JUGADOR

const player = new Player(0, 0, terrain);

const benchmark = new Benchmark();
benchmark.attachGL(app.renderer.gl);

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
const pipeline = new RenderPipeline(app, { worldLayer, occluders: terrain.container, materials: terrain.materialContainer });
pipeline.materialVersion = () => terrain.materialVersion;
pipeline.bench = benchmark;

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
camera.zoom = settings.cameraZoom;

// Límites del zoom (menú -> Cámara, teclas + / -, Ctrl + rueda)
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;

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

// Activar / silenciar (tecla N o botón ♪). El "click" suena antes de
// que se corte el audio (sound.setMuted espera un instante al silenciar)
function toggleSound() {
  const muting = !settings.muted;
  if (!muting) updateSettings({ muted: false });
  sound.play(muting ? 'ui_toggle_off' : 'ui_toggle_on');
  if (muting) updateSettings({ muted: true });
}

hud.sound.dataset.sound = 'none';
hud.sound.dataset.hover = 'on';
hud.sound.addEventListener('click', toggleSound);

// Arma del click izquierdo: escopeta / AR15 (tecla X o botón del HUD)
const gunButton = document.querySelector('#gun-toggle');

const hudTranslator = new HudTranslator({
    weapon: gunButton,
    sound: hud.sound,
    chunks: chunksEl,
    deathKills: hud.deathKills
});

function switchGun() {
    weapon.setGun();

    hudTranslator.setWeapon(weapon.gun);

    updateSettings({
        leftGun: weapon.gun
    });
}

hudTranslator.setWeapon(weapon.gun);

gunButton.dataset.sound = 'none';
gunButton.dataset.hover = 'on';
gunButton.addEventListener('click', switchGun);

// -------------------------------------
// ESTADO DEL JUEGO
// (declarado antes de applySettings, que puede pedir un reinicio)
// -------------------------------------

let paused = false;

// Muerte y reinicio
let deathTimer = 0;
let pendingReset = false;
const DEATH_SCREEN_DELAY = 0.9;
const RESET_DELAY = 3.4;

// Estado del mouse
let digging = false;
let usingTool = false;   // click derecho apretado: dispara
let firePressed = false; // se apretó en este frame (granadas)
let digPressed = false;  // click izquierdo en este frame (un click rápido igual dispara)
let mouseX = 0;
let mouseY = 0;

// -------------------------------------
// LÍMITE DE FPS (marcapasos propio)
// -------------------------------------
// requestAnimationFrame (lo que usa Pixi) NUNCA da más FPS que los Hz
// de la pantalla donde está la ventana: en un monitor (o una ventana)
// de 60 Hz, los topes de 120, 144 o 240 quedaban todos en 60. Por eso
// el juego ya no usa el reloj de Pixi: este marcapasos decide cuándo
// hacer cada frame (app.ticker.update) según el modo:
//
//   'raf'        V-Sync, o tope MENOR O IGUAL a los Hz del monitor:
//                requestAnimationFrame (frames alineados con la pantalla,
//                lo más suave). Con tope menor salta frames de pantalla.
//   'timer'      tope MAYOR a los Hz del monitor (p. ej. 144 en 60 Hz):
//                temporizador preciso. setTimeout para esperar casi todo
//                y un MessageChannel para los últimos ~4 ms (setTimeout
//                se atrasa hasta 4 ms). La pantalla sigue mostrando a sus
//                Hz, pero el juego calcula los FPS pedidos.
//   'unlimited'  sin tope: MessageChannel pide el frame siguiente apenas
//                termina el anterior (rendimiento real).
//
// Los Hz del monitor se miden todo el tiempo con requestAnimationFrame
// (mediana de los últimos frames), así que si la ventana pasa a otro
// monitor el modo se ajusta solo. Con la pestaña oculta o en pausa se
// usa 'raf' para no gastar CPU de más.

const pacer = {
  mode: 'raf',
  cap: 0,
  interval: 0,        // ms entre frames con tope
  next: 0,            // cuándo toca el próximo frame (modo timer / raf con tope)
  refreshHz: 60,      // Hz medidos del monitor
  rafDeltas: new Float32Array(31),
  rafCount: 0,
  lastRaf: 0,
  timer: 0,
  channel: new MessageChannel(),
  waiting: false
};

// El juego avanza solo cuando el marcapasos lo pide
app.ticker.stop();
app.ticker.maxFPS = 0;

function gameTick(now) {
  app.ticker.update(now);
}

// ¿Toca frame en este momento? (modos con tope). Corrige el atraso sin
// acumularlo: si se perdió mucho tiempo, reprograma desde ahora.
function dueFrame(now) {
  if (now + 0.5 < pacer.next) return false;
  pacer.next += pacer.interval;
  if (pacer.next < now) pacer.next = now + pacer.interval;
  return true;
}

function onAnimationFrame(t) {
  requestAnimationFrame(onAnimationFrame);

  // Medir los Hz del monitor (mediana de 31 frames: ignora tirones)
  if (pacer.lastRaf > 0) {
    const d = t - pacer.lastRaf;
    if (d > 1 && d < 100) {
      pacer.rafDeltas[pacer.rafCount % 31] = d;
      pacer.rafCount++;
      if (pacer.rafCount % 31 === 0) {
        const sorted = Array.from(pacer.rafDeltas).sort((a, b) => a - b);
        const hz = Math.round(1000 / sorted[15]);
        if (Math.abs(hz - pacer.refreshHz) > 2) {
          pacer.refreshHz = hz;
          setFrameMode(settings.fpsCap);
        }
      }
    }
  }
  pacer.lastRaf = t;

  if (pacer.mode !== 'raf') return;

  if (pacer.cap > 0) {
    // Con tope: la mitad de un frame de pantalla de tolerancia, si no
    // un tope igual a los Hz salteaba frames por el temblor del reloj
    const now = performance.now();
    if (now + 500 / pacer.refreshHz < pacer.next) return;
    pacer.next = Math.max(pacer.next + pacer.interval, now);
  }

  gameTick(performance.now());
}

pacer.channel.port1.onmessage = () => {
  pacer.waiting = false;
  if (pacer.mode === 'unlimited') {
    gameTick(performance.now());
    schedulePacer();
  } else if (pacer.mode === 'timer') {
    timerStep();
  }
};

function timerStep() {
  pacer.timer = 0;
  if (pacer.mode !== 'timer') return;
  const now = performance.now();
  if (dueFrame(now)) gameTick(now);
  schedulePacer();
}

function schedulePacer() {
  if (pacer.mode === 'unlimited') {
    if (!pacer.waiting) {
      pacer.waiting = true;
      pacer.channel.port2.postMessage(0);
    }
    return;
  }

  if (pacer.mode !== 'timer' || pacer.timer || pacer.waiting) return;

  const wait = pacer.next - performance.now();
  if (wait > 5) {
    // Esperar dormido casi todo (sin gastar CPU)...
    pacer.timer = setTimeout(timerStep, wait - 4);
  } else {
    // ...y los últimos ms con mensajes (precisión de ~0,1 ms)
    pacer.waiting = true;
    pacer.channel.port2.postMessage(0);
  }
}

function setFrameMode(cap) {
  let mode = 'raf';
  // En pausa / pestaña oculta: no tiene sentido dibujar miles de frames
  if (!document.hidden && !paused) {
    if (cap === FPS_UNLIMITED) mode = 'unlimited';
    else if (cap > pacer.refreshHz + 2) mode = 'timer';
  }

  const limited = cap > 0 && !(mode === 'raf' && cap >= pacer.refreshHz - 2);
  pacer.cap = limited ? cap : 0;
  pacer.interval = limited ? 1000 / cap : 0;
  if (pacer.mode !== mode) pacer.next = performance.now();
  pacer.mode = mode;

  if (pacer.timer) {
    clearTimeout(pacer.timer);
    pacer.timer = 0;
  }
  schedulePacer();
}

requestAnimationFrame(onAnimationFrame);
document.addEventListener('visibilitychange', () => setFrameMode(settings.fpsCap));

function fpsModeLabel() {
  const hz = `monitor ${pacer.refreshHz} Hz`;
  if (settings.fpsCap === FPS_UNLIMITED) return `sin límite · ${hz}`;
  if (settings.fpsCap === FPS_VSYNC) return `V-Sync · ${hz}`;
  const how = pacer.mode === 'timer' ? 'temporizador' : 'V-Sync';
  return `${settings.fpsCap} FPS (${how}) · ${hz}`;
}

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
  setLiquidThreshold(settings.liquidCohesion);

  setFrameMode(settings.fpsCap);

  // Partículas: lo que se aplica en vivo
  applyParticleSettings(settings);

  // El radio físico solo se puede cambiar sin partículas: reinicia la partida
  if (Math.abs(settings.particleRadius - PARTICLE_RADIUS) > 1e-4) {
    pendingReset = true;
  }

  sound.setMuted(settings.muted);
  sound.setVolumes({
    master: settings.masterVolume,
    music: settings.musicVolume,
    sfx: settings.sfxVolume,
    ambient: settings.ambientVolume,
    ui: settings.uiVolume
  });
  sound.setOptions({
    musicEnabled: settings.musicEnabled,
    dynamicMusic: settings.dynamicMusic,
    spatial: settings.spatialAudio,
    reverb: settings.caveReverb,
    backgroundAudio: settings.backgroundAudio,
    maxVoices: settings.maxVoices
  });
  hudTranslator.setMuted(settings.muted);

  vfx.enabled = settings.vfx;
  vfx.hitStopEnabled = settings.hitStop;
  if (!settings.vfx) vfx.reset();

  fpsEl.hidden = !settings.showFps;
  fpsEl.previousElementSibling.hidden = !settings.showFps;
}

applySettings();
onSettingsChange(applySettings);
window.addEventListener('resize', () => setFilterResolution(Math.max(0.3, pipeline.sceneResolution * (FILTER_SCALE[settings.liquidQuality] ?? 1))));

function setZoom(z) {
  const value = Math.round(Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z)) * 100) / 100;
  if (value === settings.cameraZoom) return;
  // Más agudo al acercar, más grave al alejar
  sound.play('ui_zoom', { pitch: 0.75 + (value - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN) * 0.7 });
  updateSettings({ cameraZoom: value });
}

// Botones, pestañas, sliders e interruptores de toda la página
setupUiSounds();

// Sonidos de ambiente según lo que hay cerca (antorchas, lava). Se
// recalcula 10 veces por segundo: es suficiente para el oído y no
// depende de los FPS.
let ambienceTime = 0;

function updateAmbience(dt) {
  ambienceTime += dt;
  if (ambienceTime < 0.1) return;
  ambienceTime = 0;

  // Antorcha más cercana
  let torchD = Infinity;
  for (const l of torches.lights) {
    const d = Math.hypot(l.x - player.x, l.y - player.y);
    if (d < torchD) torchD = d;
  }
  sound.loop('torch', torchD < 260 ? (1 - torchD / 260) ** 1.5 : 0);

  // Líquidos calientes (luces rojizas de lava / metal fundido) cerca
  let hot = 0;
  for (const l of fluidLightsCache) {
    const r = (l.color >> 16) & 255;
    const g = (l.color >> 8) & 255;
    if (r < g + 60) continue;
    const d = Math.hypot(l.x - player.x, l.y - player.y);
    if (d < 380) hot = Math.max(hot, 1 - d / 380);
  }
  sound.loop('lava_near', hot);

  // Música: peligro = criaturas que te ven o atacan, o que están encima
  // (todas cazan siempre, así que estar "persiguiendo" no alcanza)
  let threat = 0;
  if (!player.dead) {
    for (const e of enemies.enemies) {
      if (e.state === 'dead' || e.state === 'spawn') continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      const engaged = e.sawPlayer || e.state === 'attack';
      if ((engaged && d < 560) || d < 180) threat = Math.max(threat, 1 - d / 560);
    }
  }
  sound.setThreat(threat);
  sound.update(0.1);
}

// -------------------------------------
// PAUSA (Escape)
// -------------------------------------

const pauseMenu = new PauseMenu({
  onOpen() {
    paused = true;
    digging = false;
    usingTool = false;
    player.keys.clear();
    sound.pause();
    setFrameMode(settings.fpsCap);
  },
  onClose() {
    paused = false;
    sound.resume();
    setFrameMode(settings.fpsCap);
  },
  onRestart() {
    pendingReset = true;
  }
});

// HUD: solo se tocan los elementos de la página si cambió el valor
// (escribir estilos en cada frame obliga al navegador a recalcular la
// página: a 240 FPS eran 240 recálculos por segundo para nada)
const hudCache = { hp: -1, tier: '', kills: -1, alive: -1, vignette: -1 };

function updateHud() {
  const hp = Math.max(0, player.hp);
  const shown = Math.ceil(hp * 2) / 2;
  const c = hudCache;

  if (shown !== c.hp) {
    c.hp = shown;
    const pct = `${(hp / player.maxHp) * 100}%`;
    hud.fill.style.width = pct;
    hud.ghost.style.width = pct;
    hud.text.textContent = Math.ceil(hp);
    const tier = hp <= 30 ? 'low' : hp <= 60 ? 'mid' : '';
    if (tier !== c.tier) {
      c.tier = tier;
      hud.fill.classList.toggle('mid', tier === 'mid');
      hud.fill.classList.toggle('low', tier === 'low');
    }
  }

  if (enemies.kills !== c.kills) {
    c.kills = enemies.kills;
    hud.kills.textContent = enemies.kills;
  }

  if (enemies.alive !== c.alive) {
    c.alive = enemies.alive;
    hud.enemies.textContent = enemies.alive;
  }

  const vignette = settings.damageVignette
    ? Math.round(Math.min(1, player.hurtTimer * 1.2 + (hp < 30 && !player.dead ? 0.25 : 0)) * 50) / 50
    : 0;
  if (vignette !== c.vignette) {
    c.vignette = vignette;
    hud.vignette.style.opacity = vignette;
  }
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

// Rectángulo visible en coordenadas del mundo (lo usan enemigos y
// antorchas; un solo objeto reutilizado)
const viewRect = { x0: 0, x1: 0, y0: 0, y1: 0 };

// GAME LOOP

// Pedir piletas para los chunks recién cargados y crear sus partículas
function generatePools(chunkKeys) {
  if (!settings.poolsEnabled) return;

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

  // Zoom suave hacia el valor elegido (igual a cualquier FPS)
  const targetZoom = settings.cameraZoom;
  if (camera.zoom !== targetZoom) {
    camera.zoom += (targetZoom - camera.zoom) * (1 - Math.exp(-14 * dt));
    if (Math.abs(camera.zoom - targetZoom) < 0.002 || dt === 0) camera.zoom = targetZoom;
  }
  const zoom = camera.zoom;

  // Actualizar personaje (apunta al cursor)
  player.aimAt(...mouseWorld());
  player.update(dt);
  sound.setListener(player.x, player.y);

  // Seguir al jugador suavemente
  camera.follow(player.x, player.y, dt, settings.cameraSmooth);

  // Lo que se ve, en px del MUNDO (con zoom 2 es la mitad de la pantalla)
  const width = app.screen.width / zoom;
  const height = app.screen.height / zoom;

  viewRect.x0 = camera.x - width / 2;
  viewRect.x1 = camera.x + width / 2;
  viewRect.y0 = camera.y - height / 2;
  viewRect.y1 = camera.y + height / 2;

  // Generación procedural (las piletas solo en chunks nuevos)
  const created = benchmark.measure('Terreno procedural', () => {
      return terrain.update(
          camera.x,
          camera.y,
          width,
          height,
          settings.chunkMargin
      );
  });

  if (created.length > 0) {
    benchmark.measure('Generacion de piletas', () => { generatePools(created); });

    // Botiquines en las regiones recién cargadas
    medkits.onChunksCreated(created);
    torches.onChunksCreated(created);
  }

  // Solo se dibujan los chunks que se ven (+ margen por el temblor y el
  // margen del mapa de materiales): los del margen de carga existen para
  // la física, no para la imagen
  const cullMargin = 24 + MAT_MARGIN / zoom;
  terrain.cull(viewRect.x0 - cullMargin, viewRect.y0 - cullMargin, viewRect.x1 + cullMargin, viewRect.y1 + cullMargin);

  // ZONA DE PARTÍCULAS
  // El terreno se carga 2 chunks más allá de la pantalla, pero las
  // partículas solo se SIMULAN en la pantalla + particleZone chunks
  // (menú -> Partículas), y + 1 chunk más hacia donde se mueve la
  // cámara (al caer, el de abajo). Así no se ve aparecer el líquido y
  // no se simula todo el anillo exterior.
  if (dt > 0) {
    const vx = (camera.x - lastCameraX) / dt;
    const vy = (camera.y - lastCameraY) / dt;
    const k = 1 - Math.exp(-6 * dt);
    cameraVX += (vx - cameraVX) * k;
    cameraVY += (vy - cameraVY) * k;
  }
  lastCameraX = camera.x;
  lastCameraY = camera.y;

  const LEAD = 0.8;          // segundos de anticipación
  const leadX = Math.max(-CHUNK_PIXELS, Math.min(CHUNK_PIXELS, cameraVX * LEAD));
  const leadY = Math.max(-CHUNK_PIXELS, Math.min(CHUNK_PIXELS, cameraVY * LEAD));
  const zm = settings.particleZone;

  const zone = particleZone;
  zone.cx0 = Math.floor((viewRect.x0 + Math.min(0, leadX)) / CHUNK_PIXELS) - zm;
  zone.cx1 = Math.floor((viewRect.x1 + Math.max(0, leadX)) / CHUNK_PIXELS) + zm;
  zone.cy0 = Math.floor((viewRect.y0 + Math.min(0, leadY)) / CHUNK_PIXELS) - zm;
  zone.cy1 = Math.floor((viewRect.y1 + Math.max(0, leadY)) / CHUNK_PIXELS) + zm;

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
    viewRect.x0 - 48,
    viewRect.y0 - 48,
    viewRect.x1 + 48,
    viewRect.y1 + 48
  );

  // Desplazamiento visual del mundo (+ temblor por explosiones)
  camera.apply(worldLayer, app.screen.width, app.screen.height);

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

    hudTranslator.setChunks(terrain.count);

    toolPanel.showProbe(simulation.probe(...mouseWorld()));

    infoInterval = 0;
  }
}

updateScene(0);

hudTranslator.setChunks(terrain.count);

// -------------------------------------
// MUERTE Y REINICIO DE LA SIMULACIÓN
// -------------------------------------

function updateDeath(dt) {
  if (!player.dead) return;

  // La música se apaga al morir
  if (deathTimer === 0) sound.setMusicMode('silent');

  deathTimer += dt;

  if (deathTimer > DEATH_SCREEN_DELAY && !hud.death.classList.contains('visible')) {
    hudTranslator.setDeathKills(enemies.kills);
    hud.death.classList.add('visible');
    sound.play('game_over');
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

  // Radio físico nuevo (menú -> Partículas): se aplica sin partículas
  if (Math.abs(settings.particleRadius - PARTICLE_RADIUS) > 1e-4) {
    setParticleRadius(settings.particleRadius);
    updateContactRadius();
    applyParticleSettings(settings);
  }

  terrain.reset();
  poolGenerator.generatedChunks.clear();
  simulation.reset();
  enemies.reset();
  weapon.reset();
  medkits.reset();
  torches.reset();
  vfx.reset();

  player.respawn(0, 0);
  camera.x = player.x;
  camera.y = player.y;
  accumulator = 0;

  hud.death.classList.remove('visible');
  sound.play('respawn');
  sound.setMusicMode('explore');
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
  pipeline, settings, vfx, updateSettings, torches, camera, world, Box2D,
  // Partículas del mismo módulo que usa el juego (importarlo de nuevo
  // desde la consola crea OTRA copia de LiquidFun)
  fluids: { spawnParticle, createWaterPool, createFluidPool, getParticleStats, clearAllParticles, view: particleView },
  resetWorld,
  setZoom,
  step(n = 1, ms = 1000 / 60) {
    if (!fakeTime) fakeTime = app.ticker.lastTime || performance.now();
    for (let k = 0; k < n; k++) {
      fakeTime += ms;
      app.ticker.update(fakeTime);
    }
  },
  setMouse(worldX, worldY) {
    mouseX = worldX * worldLayer.scale.x + worldLayer.x;
    mouseY = worldY * worldLayer.scale.y + worldLayer.y;
  },
  setFiring(on) { if (on && !usingTool) firePressed = true; usingTool = on; },
  setDigging(on) { digging = on; }
};

// PASO FIJO DE FÍSICA
// La física siempre avanza de a 1/60 s, aunque el juego corra a 30 o
// a 240 FPS. El "acumulador" junta el tiempo real transcurrido y se
// ejecutan tantos pasos fijos como entren. Así LiquidFun es estable y
// se comporta igual en cualquier computadora. A 240 FPS la mayoría de
// los frames no hacen ningún paso: solo se dibuja (con interpolación).
const FIXED_DT = 1 / 60;
const MAX_STEPS = 2;

// GOBERNADOR DE FÍSICA: LiquidFun corre 60 veces por segundo pase lo
// que pase, así que si un paso tarda 16 ms la física sola ya se come
// todo el segundo y el juego cae a ~27 FPS (con 2 pasos por frame).
// Se mide cuánto tarda cada paso (promedio móvil) y:
//   - si pasa de PHYSICS_SLOW_MS, se baja un subpaso del solver (el
//     costo es casi proporcional a los subpasos); si baja de
//     PHYSICS_FAST_MS, se devuelve de a uno hasta el valor del menú.
//   - si pasa de PHYSICS_ONE_STEP_MS, como mucho 1 paso por frame: la
//     física va un poco más lenta en vez de que los FPS se desplomen.
const PHYSICS_SLOW_MS = 6;
const PHYSICS_FAST_MS = 2.5;
const PHYSICS_ONE_STEP_MS = 9;
const physicsLoad = { ms: 0, cut: 0, cooldown: 0, iterations: 1 };

function governPhysics(stepMs, requested) {
    const load = physicsLoad;
    load.ms += (stepMs - load.ms) * 0.08;
    if (load.cooldown > 0) {
        load.cooldown--;
        return;
    }
    if (load.ms > PHYSICS_SLOW_MS && requested - load.cut > 1) {
        load.cut++;
        load.cooldown = 30;            // medio segundo para ver el efecto
    } else if (load.ms < PHYSICS_FAST_MS && load.cut > 0) {
        load.cut--;
        load.cooldown = 120;           // subir de nuevo, con calma
    }
}

// Subiteraciones del solver de partículas que LiquidFun recomienda
// (menú -> Partículas: "Calidad de la física", 0 = esta)
const autoParticleIterations =
    world.CalculateReasonableParticleIterations(FIXED_DT);

let accumulator = 0;
let stepCount = 0;
let tickPending = 0;   // ticks de temperatura que esperan un frame sin física
let lastPhysicsSteps = 0;
const allLights = [];

// Luz suave alrededor del personaje
const playerLight = { x: 0, y: 0, radius: 130, color: 0xffe4ab, intensity: 0.9 };

// Contadores del benchmark: se arman cada 250 ms (no en cada frame)
const counters = {};
let countersTime = 0;

function updateCounters() {
  const now = performance.now();
  if (now - countersTime < 250) return;
  countersTime = now;

  const ps = getParticleStats();
  counters.particles = ps.dense + ps.gas;
  counters.particleDense = ps.dense;
  counters.particleGas = ps.gas;
  counters.maxDense = ps.maxDense;
  counters.maxGas = ps.maxGas;
  counters.particlesDrawn = ps.drawn;
  counters.particlesFrozen = ps.frozen;
  counters.contacts = ps.contacts;
  counters.bodyContacts = ps.bodyContacts;
  counters.chunks = terrain.count;
  counters.physicsChunks = terrain.physicsCount;
  counters.physicsIterations = physicsLoad.iterations;
  counters.physicsStepMs = physicsLoad.ms;
  counters.zoneChunks = (particleZone.cx1 - particleZone.cx0 + 1) * (particleZone.cy1 - particleZone.cy0 + 1);
  counters.thermalCells = terrain.cellTemp.size;
  counters.thermalProcessed = simulation.lastThermalCellCount ?? 0;
  counters.enemies = enemies.alive;
  counters.vfx = vfx.active.length;
  counters.lights = pipeline.lightCount ?? 0;
  counters.torches = torches.lights.length;
  counters.zoom = camera.zoom;
  counters.renderRes = `${pipeline.sceneRT.source.pixelWidth}×${pipeline.sceneRT.source.pixelHeight}`;
  counters.fpsMode = fpsModeLabel();
  counters.wasm = wasmFlavor === 'simd' ? 'WebAssembly SIMD' : 'WebAssembly (sin SIMD)';
}

benchmark.settingsSnapshot = () => {
  const { gpu, ...rest } = settings;
  return { ...rest, gpu: gpu?.name };
};

// Un frame completo del juego. Devuelve false si no hubo juego (pausa).
function frame(ticker) {

    // Tiempo del frame
    const dt = Math.min(ticker.deltaMS / 1000, 0.05);
    updateFps(ticker.deltaMS);
    lastPhysicsSteps = 0;

    // Reinicio pendiente (al principio del frame: así LiquidFun borra
    // las partículas viejas en el próximo Step antes de crear piletas)
    if (pendingReset) resetWorld();

    // Pausa (menú de Escape): la pantalla sigue mostrando el último frame
    if (paused) return false;

    // Hit-stop: todo queda quieto unos milisegundos al golpear fuerte
    if (vfx.freeze > 0) {
        vfx.freeze -= dt;
        return true;
    }

    // Frame generation: en los frames generados no se dibuja la escena
    // (ni partículas ni luces); el pipeline re-proyecta el anterior
    const generated = pipeline.beginFrame();

    accumulator += dt;

    let physicsSteps = 0;
    const requestedIterations = settings.particleIterations > 0
        ? settings.particleIterations
        : autoParticleIterations;
    if (physicsLoad.cut > requestedIterations - 1) physicsLoad.cut = Math.max(0, requestedIterations - 1);
    const particleIterations = requestedIterations - physicsLoad.cut;
    physicsLoad.iterations = particleIterations;
    const maxSteps = physicsLoad.ms > PHYSICS_ONE_STEP_MS ? 1 : MAX_STEPS;

    // -------------------------------------
    // FÍSICA A PASO FIJO
    // -------------------------------------

    // Máximo MAX_STEPS pasos por frame. Sin este tope, un frame lento
    // obliga a hacer 3 pasos de física en el siguiente, que lo hacen
    // todavía más lento ("espiral de la muerte": LiquidFun pasaba de
    // 2 ms a 30 ms y el juego caía a 8 FPS). Si no alcanza, la física
    // va un poco más lenta en vez de trabar el juego.
    while (accumulator >= FIXED_DT && physicsSteps < maxSteps) {

        physicsSteps++;

        // Colisiones del terreno: solo alrededor de las partículas (y
        // rehechas donde se excavó). LiquidFun no deja que una partícula
        // se mueva más de un diámetro por subpaso: el margen (en bloques)
        // cubre todo lo que puede recorrer en este paso.
        benchmark.measure('Colisiones del terreno', () => {
            const reach = particleIterations * RADIUS_PX * 2;
            terrain.syncPhysics(occupiedBlocks(), Math.max(1, Math.ceil(reach / BLOCK_PIXELS)));
        });

        // Simulación de gases
        benchmark.measure('Fuerzas de gases', () => {
            applyGasForces(FIXED_DT);
        });

        const stepStart = performance.now();
        benchmark.measure('LiquidFun', () => {
            world.Step(
                FIXED_DT,
                8,
                3,
                particleIterations
            );
        });
        governPhysics(performance.now() - stepStart, requestedIterations);

        // Temperatura y reacciones a 30 Hz
        stepCount++;
        if (stepCount % 2 === 0) tickPending++;

        accumulator -= FIXED_DT;
    }

    // OPTIMIZACIÓN (tirones): el tick de temperatura ya no corre en el
    // MISMO frame que el paso de LiquidFun (los dos son los trabajos más
    // pesados: juntos hacían un frame de 5-10 ms cada 33 ms). Con FPS
    // altos se hace en el frame siguiente, que no tiene paso de física.
    // Con FPS bajos (casi todos los frames tienen paso) no se espera.
    if (tickPending > 0 && (physicsSteps === 0 || dt > 1 / 90 || tickPending > 1)) {
        const ticks = Math.min(tickPending, 2);
        tickPending = 0;
        benchmark.measure('Temperatura y reacciones', () => {
            simulation.tick(FIXED_DT * 2 * ticks);
        });
    }

    // El tiempo que no se llegó a simular se descarta
    if (accumulator > FIXED_DT) accumulator = FIXED_DT * 0.5;

    lastPhysicsSteps = physicsSteps;

    // -------------------------------------
    // ACTUALIZACIÓN DEL MUNDO
    // -------------------------------------

    benchmark.measure('Escena y jugador', () => {
        updateScene(dt);
    });

    // Arma (click derecho) y excavación (click izquierdo)
    benchmark.measure('Herramientas', () => {
        // Click izquierdo: el arma dispara el cortador que rompe la roca
        weapon.update(dt, usingTool && !player.dead, firePressed, toolPanel.radius, digging || digPressed);
        firePressed = false;
        digPressed = false;
    });

    // Enemigos: aparición, persecución, ataques y reacciones
    benchmark.measure('Enemigos', () => {
        enemies.update(dt, viewRect);
    });

    benchmark.measure('Botiquines', () => medkits.update(dt));
    benchmark.measure('Efectos (VFX)', () => vfx.update(dt));
    benchmark.measure('Antorchas', () => torches.update(dt, viewRect));

    // Sonido de las reacciones (vapor, lava que se enfría)
    if (simulation.events.sizzle > 0) {
        const ev = simulation.events;
        sound.play('sizzle', { x: ev.x, y: ev.y, amount: Math.min(1, 0.3 + ev.sizzle / 12) });
        ev.sizzle = 0;
    }

    updateDeath(dt);
    benchmark.measure('HUD', updateHud);
    benchmark.measure('Sonido ambiente', () => updateAmbience(dt));

    if (!generated) {
        // Actualizar texturas modificadas
        benchmark.measure('Texturas del terreno', () => {
            terrain.flushTextures();
        });

        // Dibujar partículas (proyectadas el tiempo que pasó desde el
        // último paso de física: se mueven suave a cualquier FPS)
        benchmark.measure('Graficos de fluidos', () => {
            renderParticles(accumulator);
        });

        // Dibujar indicador del pincel
        drawBrush();
    }

    // -------------------------------------
    // ILUMINACIÓN Y RENDER (pipeline de GPU)
    // -------------------------------------

    if (!generated) {
        benchmark.measure('Recoleccion de luces', () => {
            // Luz del personaje + líquidos + enemigos + botiquines +
            // arma + efectos (array reutilizado, objetos fijos)
            allLights.length = 0;
            allLights.push(playerLight);
            playerLight.x = player.x;
            playerLight.y = player.y;

            // Luces PRIORITARIAS (no cuentan para el límite del menú):
            // antorchas cercanas, arma (balas del cortador, fogonazo,
            // impactos) y efectos (explosiones...). Van primero para que
            // las luces de los líquidos nunca les quiten el lugar.
            for (let k = 0; k < torches.lights.length; k++) allLights.push(torches.lights[k]);
            weapon.collectLights(allLights);
            vfx.collectLights(allLights);
            priorityLights = allLights.length - 1;

            // Las luces de los líquidos recorren todas las partículas:
            // solo cambian cuando se mueven (en los pasos de física)
            const fluidLights = physicsSteps > 0 || !fluidLightsReady
                ? getFluidLights(player.x, player.y)
                : fluidLightsCache;
            fluidLightsCache = fluidLights;
            fluidLightsReady = true;
            for (let k = 0; k < fluidLights.length; k++) allLights.push(fluidLights[k]);
            for (let k = 0; k < enemies.lights.length; k++) allLights.push(enemies.lights[k]);
            for (let k = 0; k < medkits.lights.length; k++) allLights.push(medkits.lights[k]);
        });
    }

    pipeline.render(allLights, priorityLights);

    // Grilla de celdas y chunks (si están activadas)
    benchmark.measure('Depuracion', () => {
        if (gridOverlay.showMesh) terrain.refreshDebugRects();
        gridOverlay.draw(worldLayer, mouseWorld(), terrain);
    });

    return true;
}

let fluidLightsCache = [];
let fluidLightsReady = false;
let priorityLights = 0;

app.ticker.add((ticker) => {
    benchmark.frameStart();

    const played = frame(ticker);

    // Dibujar la pantalla (composición final: escena + luces + FSR)
    benchmark.measure('Render final (Pixi)', () => app.render());

    benchmark.frameEnd();

    // -------------------------------------
    // REGISTRAR MÉTRICAS
    // -------------------------------------
    if (played) {
        updateCounters();
        benchmark.recordFrame(ticker.elapsedMS, counters, lastPhysicsSteps);
    }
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

// Posición del mouse en coordenadas del mundo (deshace el zoom)
function mouseWorld() {
  const z = worldLayer.scale.x;
  return [(mouseX - worldLayer.x) / z, (mouseY - worldLayer.y) / z];
}

// (El click izquierdo ya no excava en el cursor: el arma dispara el
// cortador de roca, ver weapon.js -> fireDig / digImpact)

// Mira del arma, del color del elemento elegido. El tamaño muestra el
// caudal (rueda del mouse). Con zoom se dibuja más fina para que se vea
// del mismo grosor en pantalla.
function drawBrush() {
  const [x, y] = mouseWorld();
  const z = worldLayer.scale.x;
  const color = Number.parseInt(toolPanel.active.color.slice(1, 7), 16);
  const r = (5 + toolPanel.radius * 0.12) / z;
  const gap = 3 / z;
  const tick = 5 / z;
  const line = 1.5 / z;
  const alpha = usingTool ? 1 : 0.75;

  brushCursor.clear()
    .circle(x, y, r)
    .stroke({ width: line, color, alpha })
    .moveTo(x - r - tick, y).lineTo(x - r + gap, y)
    .moveTo(x + r - gap, y).lineTo(x + r + tick, y)
    .moveTo(x, y - r - tick).lineTo(x, y - r + gap)
    .moveTo(x, y + r - gap).lineTo(x, y + r + tick)
    .stroke({ width: line, color: 0xffffff, alpha: alpha * 0.85 })
    .circle(x, y, 1 / z)
    .fill({ color, alpha });

  // Escopeta: el abanico de los perdigones (cambia con la rueda)
  if ((toolPanel.active.id === 'shotgun' || weapon.gun === 'shotgun') && !player.dead) {
    const mx = player.muzzleX;
    const my = player.muzzleY;
    const dist = Math.hypot(x - mx, y - my);
    const base = Math.atan2(y - my, x - mx);
    const half = shotgunSpread(toolPanel.radius) / 2;
    brushCursor
      .moveTo(mx + Math.cos(base - half) * 14, my + Math.sin(base - half) * 14)
      .lineTo(mx + Math.cos(base - half) * dist, my + Math.sin(base - half) * dist)
      .moveTo(mx + Math.cos(base + half) * 14, my + Math.sin(base + half) * 14)
      .lineTo(mx + Math.cos(base + half) * dist, my + Math.sin(base + half) * dist)
      .stroke({ width: line, color, alpha: 0.28 });
  }
}

// Evitar el menú del navegador al hacer click derecho
canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
});

canvas.addEventListener('pointerdown', (event) => {
  updateMouse(event);

  if (event.button === 0) {
    digging = true;
    digPressed = true;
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

// Rueda del mouse: tamaño del pincel. Ctrl + rueda: zoom de la cámara.
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  if (event.ctrlKey) {
    setZoom(settings.cameraZoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
    return;
  }
  const before = toolPanel.radius;
  toolPanel.changeRadius(event.deltaY < 0 ? 4 : -4);
  // Tic del caudal: más agudo cuanto más grande
  if (toolPanel.radius !== before) {
    sound.play('ui_slider', { pitch: 0.7 + (toolPanel.radius - 8) / 88 * 0.8 });
  }
}, { passive: false });

// Pantalla completa (F)
document.addEventListener('fullscreenchange', () => {
  sound.play('ui_panel', { pitch: document.fullscreenElement ? 1.1 : 0.9 });
});


// -------------------------------------
// TECLADO
// -------------------------------------

window.addEventListener('keydown', (event) => {

    const key = event.key.toLowerCase();

    if (key === 'p' && !event.repeat) {

        createWaterPool(
            player.x - 75,
            player.y - 150
        );
        sound.play('react_wet', { x: player.x, y: player.y - 150 });
    }

    // N: activar / silenciar el sonido
    if (key === 'n' && !event.repeat) toggleSound();

    // X: cambiar entre escopeta y AR15
    if (key === 'x' && !event.repeat && !paused) switchGun();

    // Q / E: elemento anterior / siguiente
    if (key === 'q' && !event.repeat) toolPanel.cycle(-1);
    if (key === 'e' && !event.repeat) toolPanel.cycle(1);

    // + / -: zoom de la cámara
    if (paused) return;
    if (key === '+' || key === '=' || event.code === 'NumpadAdd') setZoom(settings.cameraZoom + 0.25);
    if (key === '-' || event.code === 'NumpadSubtract') setZoom(settings.cameraZoom - 0.25);

});
