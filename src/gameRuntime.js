// =====================================================================
// MAIN · PUNTO DE ENTRADA Y CICLO DEL JUEGO
// =====================================================================
// Mapa del proyecto (★ = núcleo del trabajo: terreno + LiquidFun):
//
//   ★ src/terrain/config.js
//   ★ src/terrain/noise.js
//   ★ src/terrain/worldGenerator.js
//   ★ src/terrain/poolGeometry.js
//   ★ src/terrain/chunk.js
//   ★ src/terrain/terrainManager.js
//   ★ src/terrain/terrainPhysics.js
//   ★ src/physics/world.js
//   ★ src/fluids/particles.js
//   ★ src/fluids/poolGenerator.js
//   ★ src/fluids/metaballs.js
//
// Orden de cada frame:
//   1. Física a paso fijo de 60 Hz.
//   2. Temperatura y reacciones a 30 Hz.
//   3. Actualización de escena y jugador.
//   4. Herramientas, enemigos y efectos.
//   5. Iluminación y render.
// =====================================================================

import { loadingProgress } from './core/loading/LoadingProgress.js';

import { Application, Container, Graphics } from 'pixi.js';

import { Camera } from './core/camera.js';
import { TerrainManager } from './terrain/terrainManager.js';
import { Player } from './player/player.js';

import {
    world,
    wasmFlavor,
    Box2D
} from './physics/world.js';

import {
    RenderPipeline,
    MAT_MARGIN
} from './render/pipeline.js';

import {
    settings,
    detectGpu,
    initSettings,
    onSettingsChange,
    updateSettings,
    FPS_UNLIMITED,
    FPS_VSYNC
} from './core/settings.js';

import {
    AppState,
    getAppState,
    onAppStateChange
} from './core/appState.js';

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

import {
    CHUNK_PIXELS,
    BLOCK_PIXELS
} from './terrain/config.js';

import {
    setupMetaballs,
    setFilterResolution,
    setLiquidThreshold
} from './fluids/metaballs.js';

import { PoolGenerator } from './fluids/poolGenerator.js';

import {
    Simulation,
    updateContactRadius
} from './simulation/simulation.js';

import {
    ToolController,
    ToolChangeType
} from './tools/ToolController.js';

import { ProbeView } from './ui/hud/ProbeView.js';
import { InventoryButton } from './ui/hud/InventoryButton.js';
import { DebugController } from './debug/DebugController.js';
import { Hotbar } from './ui/hotbar.js';

import {
    InventoryController
} from './ui/inventory/InventoryController.js';

import { loadSprites } from './game/sprites.js';

import {
    EnemyManager,
    MAX_ENEMIES
} from './game/enemies.js';

import {
    Weapon,
    shotgunSpread
} from './game/weapon.js';

import { MedkitManager } from './game/medkits.js';
import { sound } from './audio/sound.js';
import { setupUiSounds } from './ui/uiSounds.js';
import { HudTranslator } from './ui/hudTranslator.js';

import { onLanguageChange } from './i18n/i18n.js';

import './styles/explorationHud.css';

import './styles/inventory.css';

import {
    FullscreenController
} from './core/display/FullscreenController.js';

import {
    canHandleKeyboard
} from './core/input/KeyboardPolicy.js';

// =====================================================================
// CONFIGURACIÓN DEL MUNDO
// =====================================================================

const params = new URLSearchParams(window.location.search);

const seed = Number.parseInt(
    params.get('seed') ?? '1739',
    10
) || 1739;


// =====================================================================
// PIXIJS
// =====================================================================

loadingProgress.report(25, 'loading.graphics');

const app = new Application();

await app.init({

    resizeTo: window,

    background: '#080d17',

    antialias: false,

    preference: 'webgl',

    powerPreference: 'high-performance',

    resolution: 1,

    autoDensity: true
});

// El render se ejecuta manualmente para medirlo en el benchmark.
app.ticker.remove(app.render, app);

document.querySelector('#game').appendChild(app.canvas);


// =====================================================================
// CONFIGURACIÓN INICIAL
// =====================================================================

const gpu = detectGpu(app.renderer.gl);

initSettings(gpu);

console.info(
    `GPU: ${gpu.name} (${gpu.tier}) · preset ${settings.preset}`
);

loadingProgress.report(45, 'loading.assets');

await Promise.all([
    loadSprites(),
    loadVfx()
]);

document.querySelector('#seed-label').textContent = seed;


// =====================================================================
// CAPAS DEL JUEGO
// =====================================================================

loadingProgress.report(70, 'loading.world');

const worldLayer = new Container();


// TERRENO

const terrain = new TerrainManager(seed);

worldLayer.addChild(terrain.container);


// ANTORCHAS

const torches = new TorchManager({

    terrain,

    layer: worldLayer,

    seed
});


const poolGenerator = new PoolGenerator(seed);


// SIMULACIÓN

const simulation = new Simulation(terrain);


// JUGADOR

const player = new Player(0, 0, terrain);


// BENCHMARK

const benchmark = new Benchmark();

benchmark.attachGL(app.renderer.gl);

simulation.benchmark = benchmark;


// PARTÍCULAS

worldLayer.addChild(particleContainer);

setupMetaballs(liquidGraphics);


// BOTIQUINES

const medkitLayer = new Container();

worldLayer.addChild(medkitLayer);


// ENEMIGOS

const enemyLayer = new Container();

worldLayer.addChild(enemyLayer);


// JUGADOR

worldLayer.addChild(player.graphic);


// ARMAS

const weaponLayer = new Container();

worldLayer.addChild(weaponLayer);


// VFX

worldLayer.addChild(vfx.layer);


// =====================================================================
// PIPELINE DE RENDER
// =====================================================================

loadingProgress.report(80, 'loading.pipeline');

const pipeline = new RenderPipeline(app, {

    worldLayer,

    occluders: terrain.container,

    materials: terrain.materialContainer
});

pipeline.materialVersion = () => terrain.materialVersion;

pipeline.bench = benchmark;


// MIRA DEL ARMA

const brushCursor = new Graphics();

worldLayer.addChild(brushCursor);


// =====================================================================
// SISTEMAS DE GAMEPLAY
// =====================================================================

loadingProgress.report(90, 'loading.systems');

const enemies = new EnemyManager({

    terrain,

    player,

    layer: enemyLayer
});


const weapon = new Weapon({

    player,

    sim: simulation,

    terrain,

    enemies,

    layer: weaponLayer
});


const medkits = new MedkitManager({

    terrain,

    player,

    layer: medkitLayer,

    seed
});


simulation.onExplosion = (x, y, power) => {

    enemies.explosion(x, y, power * 0.6);

    sound.play('explosion', {

        x,

        y,

        pitch: 1.2
    });

    weapon.shake = Math.min(

        1,

        weapon.shake + 0.3 * power
    );

    weapon.explosionFx(x, y, power * 0.8);
};


// =====================================================================
// CÁMARA
// =====================================================================

const camera = new Camera(player.x, player.y);

camera.zoom = settings.cameraZoom;

const ZOOM_MIN = 0.5;

const ZOOM_MAX = 4;


// =====================================================================
// INTERFAZ Y HERRAMIENTAS
// =====================================================================

const coordsEl = document.querySelector('#coordinates');

const chunksEl = document.querySelector('#chunk-count');


// Fuente única de estado de herramientas.

const toolController = new ToolController();


// HUD de exploracion.

const explorationHud = document.createElement('div');

explorationHud.className = 'exploration-hud';

document.body.appendChild(explorationHud);

const probeView = new ProbeView(explorationHud);

const debugController = new DebugController(
    explorationHud
);

const unsubscribeHudLanguage = onLanguageChange(() => {

    probeView.refreshLanguage();

    debugController.refreshLanguage();
});


weapon.setTool(toolController.active);


// HOTBAR

const hotbar = new Hotbar(

    document.body,

    toolController
);


// El arma reacciona a los cambios de herramienta.

toolController.subscribe(event => {

    if (event.type !== ToolChangeType.SELECTION) {

        return;
    }

    weapon.setTool(event.current);

    sound.play('select');
});


// =====================================================================
// HUD
// =====================================================================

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


hud.enemies.parentElement.lastChild.textContent =
    `/${MAX_ENEMIES}`;


// =====================================================================
// SONIDO
// =====================================================================

function toggleSound() {

    const muting = !settings.muted;

    if (!muting) {

        updateSettings({

            muted: false
        });
    }

    sound.play(

        muting
            ? 'ui_toggle_off'
            : 'ui_toggle_on'
    );

    if (muting) {

        updateSettings({

            muted: true
        });
    }
}


hud.sound.dataset.sound = 'none';

hud.sound.dataset.hover = 'on';

hud.sound.addEventListener('click', () => {

    if (!canHandleGameplayInput()) return;

    toggleSound();
});


// =====================================================================
// ARMA PRINCIPAL
// =====================================================================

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

gunButton.addEventListener('click', () => {

    if (!canHandleGameplayInput()) return;

    switchGun();
});


// =====================================================================
// ESTADO DEL JUEGO
// =====================================================================

let paused = false;

let deathTimer = 0;

let pendingReset = false;

const DEATH_SCREEN_DELAY = 0.9;

const RESET_DELAY = 3.4;


// ESTADO DEL MOUSE

let digging = false;

let usingTool = false;

let firePressed = false;

let digPressed = false;

let mouseX = 0;

let mouseY = 0;

let capturedPointerId = null;


// =====================================================================
// INPUT
// =====================================================================

function clearGameplayInput() {

    digging = false;

    usingTool = false;

    firePressed = false;

    digPressed = false;

    player.keys.clear();

    if (capturedPointerId !== null) {

        if (app.canvas.hasPointerCapture(capturedPointerId)) {

            app.canvas.releasePointerCapture(
                capturedPointerId
            );
        }

        capturedPointerId = null;
    }
}


function canHandleGameplayInput() {

    return getAppState() === AppState.PLAYING

        && !paused;
}


// =====================================================================
// LÍMITE DE FPS
// =====================================================================
// Se conserva el marcapasos original:
// RAF, temporizador preciso y modo sin límite.
// =====================================================================

const pacer = {

    mode: 'raf',

    cap: 0,

    interval: 0,

    next: 0,

    refreshHz: 60,

    rafDeltas: new Float32Array(31),

    rafCount: 0,

    lastRaf: 0,

    timer: 0,

    channel: new MessageChannel(),

    waiting: false
};


app.ticker.stop();

app.ticker.maxFPS = 0;


function gameTick(now) {

    app.ticker.update(now);
}


function dueFrame(now) {

    if (now + 0.5 < pacer.next) {

        return false;
    }

    pacer.next += pacer.interval;

    if (pacer.next < now) {

        pacer.next = now + pacer.interval;
    }

    return true;
}


function onAnimationFrame(t) {

    requestAnimationFrame(onAnimationFrame);


    // Medición de frecuencia del monitor.

    if (pacer.lastRaf > 0) {

        const d = t - pacer.lastRaf;

        if (d > 1 && d < 100) {

            pacer.rafDeltas[
                pacer.rafCount % 31
            ] = d;

            pacer.rafCount++;

            if (pacer.rafCount % 31 === 0) {

                const sorted = Array.from(

                    pacer.rafDeltas

                ).sort((a, b) => a - b);


                const hz = Math.round(
                    1000 / sorted[15]
                );


                if (
                    Math.abs(hz - pacer.refreshHz) > 2
                ) {

                    pacer.refreshHz = hz;

                    setFrameMode(settings.fpsCap);
                }
            }
        }
    }


    pacer.lastRaf = t;


    if (pacer.mode !== 'raf') return;


    if (pacer.cap > 0) {

        const now = performance.now();

        if (

            now + 500 / pacer.refreshHz

            < pacer.next

        ) return;


        pacer.next = Math.max(

            pacer.next + pacer.interval,

            now
        );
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

    if (dueFrame(now)) {

        gameTick(now);
    }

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


    if (

        pacer.mode !== 'timer' ||

        pacer.timer ||

        pacer.waiting

    ) return;


    const wait = pacer.next - performance.now();


    if (wait > 5) {

        pacer.timer = setTimeout(

            timerStep,

            wait - 4
        );

    } else {

        pacer.waiting = true;

        pacer.channel.port2.postMessage(0);
    }
}


function setFrameMode(cap) {

    let mode = 'raf';


    if (!document.hidden && !paused) {

        if (cap === FPS_UNLIMITED) {

            mode = 'unlimited';

        } else if (cap > pacer.refreshHz + 2) {

            mode = 'timer';
        }
    }


    const limited =

        cap > 0 &&

        !(

            mode === 'raf' &&

            cap >= pacer.refreshHz - 2
        );


    pacer.cap = limited ? cap : 0;

    pacer.interval = limited ? 1000 / cap : 0;


    if (pacer.mode !== mode) {

        pacer.next = performance.now();
    }


    pacer.mode = mode;


    if (pacer.timer) {

        clearTimeout(pacer.timer);

        pacer.timer = 0;
    }


    schedulePacer();
}


requestAnimationFrame(onAnimationFrame);


document.addEventListener(

    'visibilitychange',

    () => setFrameMode(settings.fpsCap)
);


function fpsModeLabel() {

    const hz = `monitor ${pacer.refreshHz} Hz`;


    if (settings.fpsCap === FPS_UNLIMITED) {

        return `sin límite · ${hz}`;
    }


    if (settings.fpsCap === FPS_VSYNC) {

        return `V-Sync · ${hz}`;
    }


    const how = pacer.mode === 'timer'

        ? 'temporizador'

        : 'V-Sync';


    return `${settings.fpsCap} FPS (${how}) · ${hz}`;
}


// =====================================================================
// CONFIGURACIÓN
// =====================================================================

const fpsEl = document.querySelector('#fps');


const FILTER_SCALE = {

    bajo: 0.5,

    medio: 0.75,

    alto: 1
};


let lastRenderKey = '';


function applySettings() {

    const renderKey =

        `${settings.renderScale}|` +

        `${settings.dprCap}|` +

        `${settings.lightRes}|` +

        `${settings.upscaler}`;


    if (renderKey !== lastRenderKey) {

        lastRenderKey = renderKey;

        pipeline.resize();

    } else {

        pipeline.applySettings();
    }


    setFilterResolution(

        Math.max(

            0.3,

            pipeline.sceneResolution *

            (FILTER_SCALE[settings.liquidQuality] ?? 1)
        )
    );


    setGasBlur(settings.gasBlur);

    setMaxFluidLights(settings.maxLights);

    setLiquidThreshold(settings.liquidCohesion);

    setFrameMode(settings.fpsCap);

    applyParticleSettings(settings);


    if (

        Math.abs(

            settings.particleRadius - PARTICLE_RADIUS

        ) > 1e-4

    ) {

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


    if (!settings.vfx) {

        vfx.reset();
    }


    fpsEl.hidden = !settings.showFps;

    fpsEl.previousElementSibling.hidden =
        !settings.showFps;
}


applySettings();

onSettingsChange(applySettings);


window.addEventListener('resize', () => {

    setFilterResolution(

        Math.max(

            0.3,

            pipeline.sceneResolution *

            (FILTER_SCALE[settings.liquidQuality] ?? 1)
        )
    );
});


// =====================================================================
// ZOOM
// =====================================================================

function setZoom(z) {

    const value = Math.round(

        Math.max(

            ZOOM_MIN,

            Math.min(ZOOM_MAX, z)

        ) * 100

    ) / 100;


    if (value === settings.cameraZoom) return;


    sound.play('ui_zoom', {

        pitch:

            0.75 +

            (value - ZOOM_MIN) /

            (ZOOM_MAX - ZOOM_MIN) * 0.7
    });


    updateSettings({

        cameraZoom: value
    });
}


// =====================================================================
// SONIDOS DE INTERFAZ
// =====================================================================

setupUiSounds();


// =====================================================================
// SONIDO AMBIENTAL
// =====================================================================

let ambienceTime = 0;


function updateAmbience(dt) {

    ambienceTime += dt;

    if (ambienceTime < 0.1) return;

    ambienceTime = 0;


    let torchD = Infinity;


    for (const l of torches.lights) {

        const d = Math.hypot(

            l.x - player.x,

            l.y - player.y
        );

        if (d < torchD) {

            torchD = d;
        }
    }


    sound.loop(

        'torch',

        torchD < 260

            ? (1 - torchD / 260) ** 1.5

            : 0
    );


    let hot = 0;


    for (const l of fluidLightsCache) {

        const r = (l.color >> 16) & 255;

        const g = (l.color >> 8) & 255;

        if (r < g + 60) continue;


        const d = Math.hypot(

            l.x - player.x,

            l.y - player.y
        );


        if (d < 380) {

            hot = Math.max(

                hot,

                1 - d / 380
            );
        }
    }


    sound.loop('lava_near', hot);


    let threat = 0;


    if (!player.dead) {

        for (const e of enemies.enemies) {

            if (

                e.state === 'dead' ||

                e.state === 'spawn'

            ) continue;


            const d = Math.hypot(

                e.x - player.x,

                e.y - player.y
            );


            const engaged =

                e.sawPlayer ||

                e.state === 'attack';


            if (

                (engaged && d < 560) ||

                d < 180

            ) {

                threat = Math.max(

                    threat,

                    1 - d / 560
                );
            }
        }
    }


    sound.setThreat(threat);

    sound.update(0.1);
}


// =====================================================================
// PAUSA DE LA SIMULACIÓN
// =====================================================================

function pauseSimulation() {

    if (paused) return;

    paused = true;

    clearGameplayInput();

    sound.pause();

    setFrameMode(settings.fpsCap);
}


function resumeSimulation() {

    if (!paused) return;

    clearGameplayInput();

    paused = false;

    sound.resume();

    setFrameMode(settings.fpsCap);
}


// =====================================================================
// MENÚ DE PAUSA
// =====================================================================

let fullscreenController = null;

const pauseMenu = new PauseMenu({

    shouldIgnoreEscape: () => {

        return fullscreenController
            ?.shouldIgnoreEscape() ?? false;
    },

    onOpen() {

        pauseSimulation();
    },

    onClose() {

        resumeSimulation();
    },

    onRestart() {

        pendingReset = true;
    }
});



// =====================================================================
// INVENTARIO
// =====================================================================

const inventory = new InventoryController(

    document.body,

    toolController,

    hotbar,

    {

        canOpen: () => {

            return !player.dead

                && !paused

                && !document.body.classList.contains(
                    'cinematic-mode'
                );
        }
    }
);


// Sincronización entre la máquina de estados y la simulación.

onAppStateChange((current, previous) => {

    if (
        current === AppState.INVENTORY ||
        current === AppState.TUTORIAL
    ) {

        pauseSimulation();

    } else if (

        (
            previous === AppState.INVENTORY ||
            previous === AppState.TUTORIAL
        ) &&

        current === AppState.PLAYING

    ) {

        resumeSimulation();
    }
});


// Acceso al inventario.

const inventoryButton = new InventoryButton(

    explorationHud,

    () => inventory.open()
);


// =====================================================================
// HUD CACHE
// =====================================================================
// Solo se actualiza el DOM cuando cambia un valor.
// =====================================================================

const hudCache = {

    hp: -1,

    tier: '',

    kills: -1,

    alive: -1,

    vignette: -1
};


function updateHud() {

    const hp = Math.max(0, player.hp);

    const shown = Math.ceil(hp * 2) / 2;

    const c = hudCache;


    if (shown !== c.hp) {

        c.hp = shown;


        const pct =

            `${(hp / player.maxHp) * 100}%`;


        hud.fill.style.width = pct;

        hud.ghost.style.width = pct;

        hud.text.textContent = Math.ceil(hp);


        const tier = hp <= 30

            ? 'low'

            : hp <= 60

                ? 'mid'

                : '';


        if (tier !== c.tier) {

            c.tier = tier;

            hud.fill.classList.toggle(

                'mid',

                tier === 'mid'
            );

            hud.fill.classList.toggle(

                'low',

                tier === 'low'
            );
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

        ? Math.round(

            Math.min(

                1,

                player.hurtTimer * 1.2 +

                (hp < 30 && !player.dead ? 0.25 : 0)

            ) * 50

        ) / 50

        : 0;


    if (vignette !== c.vignette) {

        c.vignette = vignette;

        hud.vignette.style.opacity = vignette;
    }
}


// =====================================================================
// FPS
// =====================================================================

let fpsFrames = 0;

let fpsTime = 0;


function updateFps(dtMS) {

    fpsFrames++;

    fpsTime += dtMS;


    if (fpsTime < 500) return;


    const fps = Math.round(

        (fpsFrames * 1000) / fpsTime
    );


    fpsFrames = 0;

    fpsTime = 0;


    if (!settings.showFps) return;


    fpsEl.textContent = settings.frameGen

        ? `${fps} FPS (FG)`

        : `${fps} FPS`;


    fpsEl.classList.toggle(

        'mid',

        fps < 50 && fps >= 30
    );


    fpsEl.classList.toggle(

        'low',

        fps < 30
    );
}


// =====================================================================
// DEBUG
// =====================================================================

const gridOverlay = new GridOverlay(

    document.querySelector('#game')
);


debugController.addToggle(

    'Grilla de celdas',

    'g',

    on => {

        gridOverlay.showCells = on;
    },

    '#5cf2ff'
);


debugController.addToggle(

    'Chunks',

    'c',

    on => {

        gridOverlay.showChunks = on;
    },

    '#ffc43d'
);


debugController.addToggle(

    'Greedy meshing',

    'm',

    on => {

        gridOverlay.showMesh = on;
    },

    '#9dff7a'
);


// =====================================================================
// STREAMING Y ZONA DE PARTÍCULAS
// =====================================================================

let infoInterval = 0;

let streamingInterval = 0;


const particleZone = {

    cx0: 0,

    cx1: 0,

    cy0: 0,

    cy1: 0
};


let lastZoneKey = '';

let lastCameraX = 0;

let lastCameraY = 0;

let cameraVX = 0;

let cameraVY = 0;


const viewRect = {

    x0: 0,

    x1: 0,

    y0: 0,

    y1: 0
};


// =====================================================================
// GENERACIÓN DE PILETAS
// =====================================================================

function generatePools(chunkKeys) {

    if (!settings.poolsEnabled) return;


    for (const key of chunkKeys) {

        const [chunkX, chunkY] =

            key.split(',').map(Number);


        const pools = poolGenerator.generateForChunk(

            terrain,

            chunkX,

            chunkY
        );


        for (const pool of pools) {

            if (createFluidPool(pool) === 0) {

                poolGenerator.generatedChunks.delete(

                    pool.id
                );
            }
        }
    }
}


// =====================================================================
// ACTUALIZACIÓN DE ESCENA
// =====================================================================

function updateScene(dt) {

    // Zoom suave e independiente de los FPS.

    const targetZoom = settings.cameraZoom;


    if (camera.zoom !== targetZoom) {

        camera.zoom +=

            (targetZoom - camera.zoom) *

            (1 - Math.exp(-14 * dt));


        if (

            Math.abs(camera.zoom - targetZoom) < 0.002 ||

            dt === 0

        ) {

            camera.zoom = targetZoom;
        }
    }


    const zoom = camera.zoom;


    // Jugador

    player.aimAt(...mouseWorld());

    player.update(dt);

    sound.setListener(player.x, player.y);


    // Cámara

    camera.follow(

        player.x,

        player.y,

        dt,

        settings.cameraSmooth
    );


    const width = app.screen.width / zoom;

    const height = app.screen.height / zoom;


    viewRect.x0 = camera.x - width / 2;

    viewRect.x1 = camera.x + width / 2;

    viewRect.y0 = camera.y - height / 2;

    viewRect.y1 = camera.y + height / 2;


    // Terreno procedural

    const created = benchmark.measure(

        'Terreno procedural',

        () => {

            return terrain.update(

                camera.x,

                camera.y,

                width,

                height,

                settings.chunkMargin
            );
        }
    );


    if (created.length > 0) {

        benchmark.measure(

            'Generacion de piletas',

            () => {

                generatePools(created);
            }
        );


        medkits.onChunksCreated(created);

        torches.onChunksCreated(created);
    }


    // Culling

    const cullMargin = 24 + MAT_MARGIN / zoom;


    terrain.cull(

        viewRect.x0 - cullMargin,

        viewRect.y0 - cullMargin,

        viewRect.x1 + cullMargin,

        viewRect.y1 + cullMargin
    );


    // Zona de simulación de partículas.
    // Se conserva la anticipación de movimiento de cámara.

    if (dt > 0) {

        const vx =

            (camera.x - lastCameraX) / dt;


        const vy =

            (camera.y - lastCameraY) / dt;


        const k = 1 - Math.exp(-6 * dt);


        cameraVX += (vx - cameraVX) * k;

        cameraVY += (vy - cameraVY) * k;
    }


    lastCameraX = camera.x;

    lastCameraY = camera.y;


    const LEAD = 0.8;


    const leadX = Math.max(

        -CHUNK_PIXELS,

        Math.min(

            CHUNK_PIXELS,

            cameraVX * LEAD
        )
    );


    const leadY = Math.max(

        -CHUNK_PIXELS,

        Math.min(

            CHUNK_PIXELS,

            cameraVY * LEAD
        )
    );


    const zm = settings.particleZone;

    const zone = particleZone;


    zone.cx0 = Math.floor(

        (viewRect.x0 + Math.min(0, leadX)) /

        CHUNK_PIXELS

    ) - zm;


    zone.cx1 = Math.floor(

        (viewRect.x1 + Math.max(0, leadX)) /

        CHUNK_PIXELS

    ) + zm;


    zone.cy0 = Math.floor(

        (viewRect.y0 + Math.min(0, leadY)) /

        CHUNK_PIXELS

    ) - zm;


    zone.cy1 = Math.floor(

        (viewRect.y1 + Math.max(0, leadY)) /

        CHUNK_PIXELS

    ) + zm;


    const zoneKey =

        `${zone.cx0},${zone.cx1},${zone.cy0},${zone.cy1}`;


    const zoneChanged = zoneKey !== lastZoneKey;

    lastZoneKey = zoneKey;


    // Streaming de fluidos

    streamingInterval += dt;


    if (

        streamingInterval > 0.25 ||

        created.length > 0 ||

        zoneChanged

    ) {

        benchmark.measure(

            'Streaming de fluidos',

            () => {

                updateStreaming(terrain, zone);
            }
        );


        streamingInterval = 0;
    }


    // Límites de render de partículas

    setRenderBounds(

        viewRect.x0 - 48,

        viewRect.y0 - 48,

        viewRect.x1 + 48,

        viewRect.y1 + 48
    );


    camera.apply(

        worldLayer,

        app.screen.width,

        app.screen.height
    );


    // Screen shake

    if (

        weapon.shake > 0 &&

        settings.screenShake > 0

    ) {

        const s =

            weapon.shake *

            weapon.shake *

            7 *

            settings.screenShake;


        worldLayer.x += Math.round(

            (Math.random() - 0.5) * s
        );


        worldLayer.y += Math.round(

            (Math.random() - 0.5) * s
        );
    }


    // Información del HUD.
    // Se actualiza cada 120 ms y no en cada frame.

    infoInterval += dt;


    if (infoInterval > 0.12) {

        coordsEl.textContent =

            `X ${Math.round(player.x)} · Y ${Math.round(player.y)}`;


        hudTranslator.setChunks(terrain.count);


        probeView.update(

            simulation.probe(...mouseWorld())
        );


        infoInterval = 0;
    }
}


updateScene(0);

hudTranslator.setChunks(terrain.count);


// =====================================================================
// MUERTE Y REINICIO
// =====================================================================

function updateDeath(dt) {

    if (!player.dead) return;


    if (deathTimer === 0) {

        sound.setMusicMode('silent');
    }


    deathTimer += dt;


    if (

        deathTimer > DEATH_SCREEN_DELAY &&

        !hud.death.classList.contains('visible')

    ) {

        hudTranslator.setDeathKills(enemies.kills);

        hud.death.classList.add('visible');

        sound.play('game_over');
    }


    if (

        deathTimer > RESET_DELAY &&

        !pendingReset

    ) {

        pendingReset = true;
    }
}


// =====================================================================
// RESET DEL MUNDO
// =====================================================================

function resetWorld() {

    pendingReset = false;

    deathTimer = 0;

    clearGameplayInput();


    clearAllParticles();


    if (

        Math.abs(

            settings.particleRadius - PARTICLE_RADIUS

        ) > 1e-4

    ) {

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


// =====================================================================
// EFECTO DE REAPARICIÓN
// =====================================================================

function warpIn() {

    vfx.spawn(

        'warp',

        player.x,

        player.y + player.height / 2,

        {

            scale: 0.85,

            follow: fx => {

                fx.sprite.position.set(

                    Math.round(player.x),

                    Math.round(

                        player.y + player.height / 2
                    )
                );
            }
        }
    );
}


warpIn();


// =====================================================================
// ACCESO DE DEPURACIÓN
// =====================================================================

let fakeTime = 0;


window.game = {

    app,

    simulation,

    terrain,

    player,

    probeView,
    debugController,
    inventoryButton,

    toolController,

    hotbar,

    inventory,

    enemies,

    weapon,

    sound,

    medkits,

    benchmark,

    pipeline,

    settings,

    vfx,

    updateSettings,

    torches,

    camera,

    world,

    Box2D,


    fluids: {

        spawnParticle,

        createWaterPool,

        createFluidPool,

        getParticleStats,

        clearAllParticles,

        view: particleView
    },


    resetWorld,

    setZoom,


    step(n = 1, ms = 1000 / 60) {

        if (!fakeTime) {

            fakeTime =

                app.ticker.lastTime ||

                performance.now();
        }


        for (let k = 0; k < n; k++) {

            fakeTime += ms;

            app.ticker.update(fakeTime);
        }
    },


    setMouse(worldX, worldY) {

        mouseX =

            worldX * worldLayer.scale.x +

            worldLayer.x;


        mouseY =

            worldY * worldLayer.scale.y +

            worldLayer.y;
    },


    setFiring(on) {

        if (on && !usingTool) {

            firePressed = true;
        }

        usingTool = on;
    },


    setDigging(on) {

        digging = on;
    }
};


// =====================================================================
// FÍSICA A PASO FIJO
// =====================================================================

const FIXED_DT = 1 / 60;

const MAX_STEPS = 2;


// =====================================================================
// GOBERNADOR DE FÍSICA
// =====================================================================
// Reduce dinámicamente el coste del solver cuando
// la simulación supera los tiempos establecidos.
// =====================================================================

const PHYSICS_SLOW_MS = 6;

const PHYSICS_FAST_MS = 2.5;

const PHYSICS_ONE_STEP_MS = 9;


const physicsLoad = {

    ms: 0,

    cut: 0,

    cooldown: 0,

    iterations: 1
};


function governPhysics(stepMs, requested) {

    const load = physicsLoad;


    load.ms +=

        (stepMs - load.ms) * 0.08;


    if (load.cooldown > 0) {

        load.cooldown--;

        return;
    }


    if (

        load.ms > PHYSICS_SLOW_MS &&

        requested - load.cut > 1

    ) {

        load.cut++;

        load.cooldown = 30;

    } else if (

        load.ms < PHYSICS_FAST_MS &&

        load.cut > 0

    ) {

        load.cut--;

        load.cooldown = 120;
    }
}


const autoParticleIterations =

    world.CalculateReasonableParticleIterations(

        FIXED_DT
    );


let accumulator = 0;

let stepCount = 0;

let tickPending = 0;

let lastPhysicsSteps = 0;


const allLights = [];


const playerLight = {

    x: 0,

    y: 0,

    radius: 130,

    color: 0xffe4ab,

    intensity: 0.9
};


// =====================================================================
// CONTADORES DEL BENCHMARK
// =====================================================================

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


    counters.zoneChunks =

        (particleZone.cx1 - particleZone.cx0 + 1) *

        (particleZone.cy1 - particleZone.cy0 + 1);


    counters.thermalCells = terrain.cellTemp.size;


    counters.thermalProcessed =

        simulation.lastThermalCellCount ?? 0;


    counters.enemies = enemies.alive;

    counters.vfx = vfx.active.length;

    counters.lights = pipeline.lightCount ?? 0;

    counters.torches = torches.lights.length;

    counters.zoom = camera.zoom;


    counters.renderRes =

        `${pipeline.sceneRT.source.pixelWidth}×${pipeline.sceneRT.source.pixelHeight}`;


    counters.fpsMode = fpsModeLabel();


    counters.wasm = wasmFlavor === 'simd'

        ? 'WebAssembly SIMD'

        : 'WebAssembly (sin SIMD)';
}


benchmark.settingsSnapshot = () => {

    const { gpu, ...rest } = settings;

    return {

        ...rest,

        gpu: gpu?.name
    };
};


// =====================================================================
// GAME LOOP
// =====================================================================

function frame(ticker) {

    const dt = Math.min(

        ticker.deltaMS / 1000,

        0.05
    );


    updateFps(ticker.deltaMS);


    lastPhysicsSteps = 0;


    // Reinicios pendientes

    if (pendingReset) {

        resetWorld();
    }


    // Pausa e inventario

    if (
        paused ||
        getAppState() === AppState.LOADING ||
        getAppState() === AppState.TUTORIAL
    ) return false;


    // Hit stop

    if (vfx.freeze > 0) {

        vfx.freeze -= dt;

        return true;
    }


    // Frame generation

    const generated = pipeline.beginFrame();


    accumulator += dt;


    let physicsSteps = 0;


    const requestedIterations =

        settings.particleIterations > 0

            ? settings.particleIterations

            : autoParticleIterations;


    if (

        physicsLoad.cut >

        requestedIterations - 1

    ) {

        physicsLoad.cut = Math.max(

            0,

            requestedIterations - 1
        );
    }


    const particleIterations =

        requestedIterations - physicsLoad.cut;


    physicsLoad.iterations = particleIterations;


    const maxSteps =

        physicsLoad.ms > PHYSICS_ONE_STEP_MS

            ? 1

            : MAX_STEPS;


    // ==================================================
    // FÍSICA
    // ==================================================

    while (

        accumulator >= FIXED_DT &&

        physicsSteps < maxSteps

    ) {

        physicsSteps++;


        benchmark.measure(

            'Colisiones del terreno',

            () => {

                const reach =

                    particleIterations *

                    RADIUS_PX *

                    2;


                terrain.syncPhysics(

                    occupiedBlocks(),

                    Math.max(

                        1,

                        Math.ceil(

                            reach / BLOCK_PIXELS
                        )
                    )
                );
            }
        );


        benchmark.measure(

            'Fuerzas de gases',

            () => {

                applyGasForces(FIXED_DT);
            }
        );


        const stepStart = performance.now();


        benchmark.measure(

            'LiquidFun',

            () => {

                world.Step(

                    FIXED_DT,

                    8,

                    3,

                    particleIterations
                );
            }
        );


        governPhysics(

            performance.now() - stepStart,

            requestedIterations
        );


        stepCount++;


        if (stepCount % 2 === 0) {

            tickPending++;
        }


        accumulator -= FIXED_DT;
    }


    // ==================================================
    // TEMPERATURA Y REACCIONES
    // ==================================================
    // Se conserva el desacoplamiento temporal entre
    // los pasos de LiquidFun y la simulación térmica.

    if (

        tickPending > 0 &&

        (

            physicsSteps === 0 ||

            dt > 1 / 90 ||

            tickPending > 1
        )

    ) {

        const ticks = Math.min(

            tickPending,

            2
        );


        tickPending = 0;


        benchmark.measure(

            'Temperatura y reacciones',

            () => {

                simulation.tick(

                    FIXED_DT * 2 * ticks
                );
            }
        );
    }


    if (accumulator > FIXED_DT) {

        accumulator = FIXED_DT * 0.5;
    }


    lastPhysicsSteps = physicsSteps;


    // ==================================================
    // ESCENA
    // ==================================================

    benchmark.measure(

        'Escena y jugador',

        () => {

            updateScene(dt);
        }
    );


    // ==================================================
    // HERRAMIENTAS
    // ==================================================

    benchmark.measure(

        'Herramientas',

        () => {

            weapon.update(

                dt,

                usingTool && !player.dead,

                firePressed,

                toolController.radius,

                digging || digPressed
            );


            firePressed = false;

            digPressed = false;
        }
    );


    // ==================================================
    // ENEMIGOS
    // ==================================================

    benchmark.measure(

        'Enemigos',

        () => {

            enemies.update(dt, viewRect);
        }
    );


    benchmark.measure(

        'Botiquines',

        () => medkits.update(dt)
    );


    benchmark.measure(

        'Efectos (VFX)',

        () => vfx.update(dt)
    );


    benchmark.measure(

        'Antorchas',

        () => torches.update(dt, viewRect)
    );


    // ==================================================
    // SONIDO DE REACCIONES
    // ==================================================

    if (simulation.events.sizzle > 0) {

        const ev = simulation.events;


        sound.play('sizzle', {

            x: ev.x,

            y: ev.y,

            amount: Math.min(

                1,

                0.3 + ev.sizzle / 12
            )
        });


        ev.sizzle = 0;
    }


    updateDeath(dt);


    benchmark.measure(

        'HUD',

        updateHud
    );


    benchmark.measure(

        'Sonido ambiente',

        () => updateAmbience(dt)
    );


    // ==================================================
    // RENDER DE ESCENA
    // ==================================================

    if (!generated) {

        benchmark.measure(

            'Texturas del terreno',

            () => {

                terrain.flushTextures();
            }
        );


        benchmark.measure(

            'Graficos de fluidos',

            () => {

                renderParticles(accumulator);
            }
        );


        drawBrush();
    }


    // ==================================================
    // ILUMINACIÓN
    // ==================================================

    if (!generated) {

        benchmark.measure(

            'Recoleccion de luces',

            () => {

                allLights.length = 0;


                allLights.push(playerLight);


                playerLight.x = player.x;

                playerLight.y = player.y;


                for (

                    let k = 0;

                    k < torches.lights.length;

                    k++

                ) {

                    allLights.push(

                        torches.lights[k]
                    );
                }


                weapon.collectLights(allLights);

                vfx.collectLights(allLights);


                priorityLights = allLights.length - 1;


                const fluidLights =

                    physicsSteps > 0 ||

                    !fluidLightsReady

                        ? getFluidLights(

                            player.x,

                            player.y
                        )

                        : fluidLightsCache;


                fluidLightsCache = fluidLights;

                fluidLightsReady = true;


                for (

                    let k = 0;

                    k < fluidLights.length;

                    k++

                ) {

                    allLights.push(

                        fluidLights[k]
                    );
                }


                for (

                    let k = 0;

                    k < enemies.lights.length;

                    k++

                ) {

                    allLights.push(

                        enemies.lights[k]
                    );
                }


                for (

                    let k = 0;

                    k < medkits.lights.length;

                    k++

                ) {

                    allLights.push(

                        medkits.lights[k]
                    );
                }
            }
        );
    }


    pipeline.render(

        allLights,

        priorityLights
    );


    // ==================================================
    // DEBUG OVERLAY
    // ==================================================

    benchmark.measure(

        'Depuracion',

        () => {

            if (gridOverlay.showMesh) {

                terrain.refreshDebugRects();
            }


            gridOverlay.draw(

                worldLayer,

                mouseWorld(),

                terrain
            );
        }
    );


    return true;
}


// =====================================================================
// CACHÉ DE LUCES
// =====================================================================

let fluidLightsCache = [];

let fluidLightsReady = false;

let priorityLights = 0;


// =====================================================================
// TICKER
// =====================================================================

app.ticker.add(ticker => {

    benchmark.frameStart();


    const played = frame(ticker);


    benchmark.measure(

        'Render final (Pixi)',

        () => app.render()
    );


    benchmark.frameEnd();


    if (played) {

        updateCounters();


        benchmark.recordFrame(

            ticker.elapsedMS,

            counters,

            lastPhysicsSteps
        );
    }
});


// =====================================================================
// MOUSE
// =====================================================================

const canvas = app.canvas;


canvas.style.setProperty(

    'cursor',

    'crosshair',

    'important'
);


function updateMouse(event) {

    const rect = canvas.getBoundingClientRect();


    mouseX =

        (event.clientX - rect.left) *

        (app.screen.width / rect.width);


    mouseY =

        (event.clientY - rect.top) *

        (app.screen.height / rect.height);
}


function mouseWorld() {

    const z = worldLayer.scale.x;


    return [

        (mouseX - worldLayer.x) / z,

        (mouseY - worldLayer.y) / z
    ];
}


// =====================================================================
// MIRA
// =====================================================================

function drawBrush() {

    const [x, y] = mouseWorld();

    const z = worldLayer.scale.x;


    const color = Number.parseInt(

        toolController.active.color.slice(1, 7),

        16
    );


    const r =

        (5 + toolController.radius * 0.12) / z;


    const gap = 3 / z;

    const tick = 5 / z;

    const line = 1.5 / z;

    const alpha = usingTool ? 1 : 0.75;


    brushCursor.clear()

        .circle(x, y, r)

        .stroke({

            width: line,

            color,

            alpha
        })

        .moveTo(x - r - tick, y)

        .lineTo(x - r + gap, y)

        .moveTo(x + r - gap, y)

        .lineTo(x + r + tick, y)

        .moveTo(x, y - r - tick)

        .lineTo(x, y - r + gap)

        .moveTo(x, y + r - gap)

        .lineTo(x, y + r + tick)

        .stroke({

            width: line,

            color: 0xffffff,

            alpha: alpha * 0.85
        })

        .circle(x, y, 1 / z)

        .fill({

            color,

            alpha
        });


    if (

        (

            toolController.active.id === 'shotgun' ||

            weapon.gun === 'shotgun'
        ) &&

        !player.dead

    ) {

        const mx = player.muzzleX;

        const my = player.muzzleY;


        const dist = Math.hypot(

            x - mx,

            y - my
        );


        const base = Math.atan2(

            y - my,

            x - mx
        );


        const half =

            shotgunSpread(toolController.radius) / 2;


        brushCursor

            .moveTo(

                mx + Math.cos(base - half) * 14,

                my + Math.sin(base - half) * 14
            )

            .lineTo(

                mx + Math.cos(base - half) * dist,

                my + Math.sin(base - half) * dist
            )

            .moveTo(

                mx + Math.cos(base + half) * 14,

                my + Math.sin(base + half) * 14
            )

            .lineTo(

                mx + Math.cos(base + half) * dist,

                my + Math.sin(base + half) * dist
            )

            .stroke({

                width: line,

                color,

                alpha: 0.28
            });
    }
}


// =====================================================================
// EVENTOS DEL MOUSE
// =====================================================================

canvas.addEventListener('contextmenu', event => {

    event.preventDefault();
});


canvas.addEventListener('pointerdown', event => {

    if (!canHandleGameplayInput()) return;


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

    capturedPointerId = event.pointerId;
});


canvas.addEventListener('pointermove', event => {

    if (!canHandleGameplayInput()) return;


    updateMouse(event);


    if (!(event.buttons & 1)) {

        digging = false;
    }


    if (!(event.buttons & 2)) {

        usingTool = false;
    }


    if (

        (event.buttons & 2) &&

        !usingTool &&

        canvas.hasPointerCapture(event.pointerId)

    ) {

        usingTool = true;
    }
});


window.addEventListener('pointerup', event => {

    if (!(event.buttons & 1)) {

        digging = false;
    }


    if (!(event.buttons & 2)) {

        usingTool = false;
    }
});


canvas.addEventListener(

    'lostpointercapture',

    event => {

        if (capturedPointerId === event.pointerId) {

            capturedPointerId = null;

            digging = false;

            usingTool = false;
        }
    }
);


canvas.addEventListener(

    'pointercancel',

    clearGameplayInput
);


window.addEventListener(

    'blur',

    clearGameplayInput
);


// =====================================================================
// RUEDA DEL MOUSE
// =====================================================================

canvas.addEventListener(

    'wheel',

    event => {

        event.preventDefault();


        if (!canHandleGameplayInput()) return;


        if (event.ctrlKey) {

            setZoom(

                settings.cameraZoom *

                (event.deltaY < 0 ? 1.1 : 1 / 1.1)
            );

            return;
        }


        const before = toolController.radius;


        toolController.changeRadius(

            event.deltaY < 0 ? 4 : -4
        );


        if (toolController.radius !== before) {

            sound.play('ui_slider', {

                pitch:

                    0.7 +

                    (toolController.radius - 8) /

                    88 * 0.8
            });
        }
    },

    {

        passive: false
    }
);


// =====================================================================
// FULLSCREEN
// =====================================================================

fullscreenController = new FullscreenController({

    onExit: () => {

        console.log(
            '[Fullscreen] Estado actual:',
            getAppState()
        );

        if (getAppState() !== AppState.PLAYING) {

            return;
        }

        pauseMenu.show();

        console.log(
            '[Fullscreen] Estado posterior:',
            getAppState()
        );
    }
});

fullscreenController.init();


// ==================================================
// FULLSCREEN KEYBOARD SHORTCUT
// ==================================================

window.addEventListener('keydown', event => {

    if (event.code !== 'KeyF') return;

    if (!canHandleKeyboard(event, {

        states: [
            AppState.PLAYING,
            AppState.PAUSED,
            AppState.INVENTORY
        ]

    })) return;

    event.preventDefault();

    void fullscreenController.toggle();
});


// ==================================================
// FULLSCREEN TRANSITION SOUND
// ==================================================

document.addEventListener(

    'fullscreenchange',

    () => {

        sound.play('ui_panel', {

            pitch: document.fullscreenElement
                ? 1.1
                : 0.9
        });
    }
);


// =====================================================================
// TECLADO
// =====================================================================

window.addEventListener('keydown', event => {

    if (!canHandleGameplayInput()) return;


    if (

        event.ctrlKey ||

        event.altKey ||

        event.metaKey

    ) return;


    if (

        event.target instanceof HTMLElement &&

        event.target.closest(

            'input, select, textarea, [contenteditable]'
        )

    ) return;


    const key = event.key.toLowerCase();


    // P: herramienta de depuración.

    if (key === 'p' && !event.repeat) {

        createWaterPool(

            player.x - 75,

            player.y - 150
        );


        sound.play('react_wet', {

            x: player.x,

            y: player.y - 150
        });
    }


    // N: activar o silenciar sonido.

    if (key === 'n' && !event.repeat) {

        toggleSound();
    }


    // X: cambiar arma principal.

    if (key === 'x' && !event.repeat) {

        switchGun();
    }


    // Q / E: cambiar habilidad.

    if (key === 'q' && !event.repeat) {

        toolController.cycle(-1);
    }


    if (key === 'e' && !event.repeat) {

        toolController.cycle(1);
    }


    // Zoom de cámara.

    if (

        key === '+' ||

        key === '=' ||

        event.code === 'NumpadAdd'

    ) {

        setZoom(settings.cameraZoom + 0.25);
    }


    if (

        key === '-' ||

        event.code === 'NumpadSubtract'

    ) {

        setZoom(settings.cameraZoom - 0.25);
    }
});