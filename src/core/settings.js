// =====================================================================
// CONFIGURACIÓN (gráficos, sonido, efectos)
// =====================================================================
// Un solo objeto `settings` que lee todo el juego. Se guarda en el
// navegador (localStorage) y el menú de pausa (Escape) lo modifica.
//
// La primera vez se elige un preset según la placa de video:
//   integrada (Intel UHD/Iris, Radeon Graphics/Vega de APU, Apple,
//   móviles)  -> BAJO        dedicada -> ALTO        desconocida -> MEDIO
// =====================================================================

const STORAGE_KEY = 'cave-explorer.settings.v1';

// Escalas internas de render, con los mismos nombres que FSR
export const RENDER_SCALES = [
    { value: 1, label: 'Nativa (100%)' },
    { value: 0.77, label: 'Calidad (77%)' },
    { value: 0.67, label: 'Equilibrado (67%)' },
    { value: 0.5, label: 'Rendimiento (50%)' },
    { value: 0.33, label: 'Ultra rendimiento (33%)' }
];

// Los presets también tocan la FÍSICA de partículas (subpasos del solver
// y zona simulada): medido con el benchmark, en una placa dedicada la GPU
// tarda ~1 ms con cualquier ajuste gráfico y lo que de verdad baja los
// FPS es LiquidFun (sobre todo con el zoom alejado). Antes los presets
// solo cambiaban gráficos y por eso Bajo y Ultra daban los mismos FPS.
export const PRESETS = {
    minimo: {
        renderScale: 0.33, upscaler: 'nearest', sharpness: 0, dprCap: 1,
        rtx: false, rtxQuality: 'bajo', lightRes: 0.25, maxLights: 4,
        liquidQuality: 'bajo', gasBlur: false, frameGen: true, fpsCap: -1,
        particleIterations: 1, particleZone: 0, chunkMargin: 1
    },
    bajo: {
        renderScale: 0.5, upscaler: 'temporal', sharpness: 0.2, dprCap: 1,
        rtx: false, rtxQuality: 'bajo', lightRes: 0.25, maxLights: 10,
        liquidQuality: 'bajo', gasBlur: false, frameGen: true, fpsCap: 60,
        particleIterations: 1, particleZone: 0, chunkMargin: 1
    },
    medio: {
        renderScale: 0.67, upscaler: 'temporal', sharpness: 0.2, dprCap: 1,
        rtx: false, rtxQuality: 'medio', lightRes: 0.33, maxLights: 16,
        liquidQuality: 'medio', gasBlur: true, frameGen: false, fpsCap: 60,
        particleIterations: 2, particleZone: 1, chunkMargin: 2
    },
    alto: {
        renderScale: 1, upscaler: 'fsr', sharpness: 0.35, dprCap: 1.5,
        rtx: true, rtxQuality: 'medio', lightRes: 0.5, maxLights: 22,
        liquidQuality: 'alto', gasBlur: true, frameGen: false, fpsCap: 0,
        particleIterations: 2, particleZone: 1, chunkMargin: 2
    },
    // Física: 3 subpasos (lo que LiquidFun recomienda a 60 Hz). Con 4
    // cada paso costaba ~9 ms con el zoom alejado en 2560x1440 y no se
    // nota la diferencia; zona 1 = un chunk simulado fuera de pantalla.
    // Igual, si la física se pone pesada, main.js baja los subpasos solo
    // (gobernador de física).
    ultra: {
        renderScale: 1, upscaler: 'fsr', sharpness: 0.3, dprCap: 2,
        rtx: true, rtxQuality: 'alto', lightRes: 0.5, maxLights: 28,
        liquidQuality: 'alto', gasBlur: true, frameGen: false, fpsCap: 0,
        particleIterations: 3, particleZone: 1, chunkMargin: 3
    }
};

// Preset con el que arranca el juego (y "Restablecer valores")
export const DEFAULT_PRESET = 'minimo';

// Versión de los valores por defecto: si cambia, a quien ya tenía la
// configuración guardada se le aplican una vez los nuevos (DEFAULT_PATCH)
// sin tocarle volúmenes, cámara, etc.
const SETTINGS_VERSION = 3;

// Pasos del trazado de rayos por calidad (más pasos = sombras más finas)
export const RTX_STEPS = { bajo: 10, medio: 18, alto: 32 };

// Límite de FPS: número = tope, VSYNC = lo que dé el monitor (144, 240...),
// UNLIMITED = sin tope ni V-Sync (mide el rendimiento real del juego)
export const FPS_VSYNC = 0;
export const FPS_UNLIMITED = -1;

// Cámara (pestaña "Cámara" del menú)
export const CAMERA_DEFAULTS = {
    cameraZoom: 1,        // 1 = normal, 2 = el doble de cerca
    cameraSmooth: 8,      // qué tan rápido sigue al jugador (más = más pegada)
    chunkMargin: 1        // chunks cargados más allá del borde de la pantalla
};

// Partículas (pestaña "Partículas"): física de LiquidFun, aspecto y arma
export const PARTICLE_DEFAULTS = {
    particleMaxDense: 4500,   // tope de líquidos + polvos
    particleMaxGas: 1800,     // tope de gases
    particleRadius: 0.05,     // radio físico (m): 0.05 = 5 px (8 px = una celda)
    particleIterations: 1,    // subpasos del solver (0 = automático)
    particleDensity: 1,       // densidad (más = empuja más fuerte)
    particleDamping: 1,       // amortiguación de choques
    particleGravity: 1,       // gravedad de líquidos y polvos
    gasRise: 1,               // fuerza con que suben/bajan los gases
    gasDiffusion: 1,          // movimiento aleatorio de los gases
    gasDrag: 1,               // rozamiento de los gases con el aire
    streamRate: 1,            // caudal del arma
    streamSpeed: 1,           // velocidad del chorro
    liquidSize: 1,            // tamaño visual de cada partícula
    powderSize: 1,
    gasSize: 1,
    gasOpacity: 1,
    liquidCohesion: 0.42,     // umbral de los metaballs (más = gotas más chicas)
    particleSmoothing: true,  // interpolar entre pasos de física (FPS altos)
    particleZone: 0,          // chunks simulados alrededor de la pantalla
    poolsEnabled: true        // piletas en las cuevas
};

const DEFAULTS = {
    showTutorial: true,
    language: 'es',
    preset: DEFAULT_PRESET,
    ...PRESETS[DEFAULT_PRESET],
    ...CAMERA_DEFAULTS,
    ...PARTICLE_DEFAULTS,
    showFps: true,
    materialFx: true,     // shader de materiales del terreno (brillos, vetas, reflejos)
    leftGun: 'ar15',      // arma del click izquierdo: 'ar15' | 'shotgun' (tecla X; se recuerda)
    brightness: 0.5,      // brillo general de la cueva (0 a 1)

    // Sonido (volúmenes de 0 a 1)
    masterVolume: 0.5,
    musicVolume: 0.5,
    sfxVolume: 0.5,
    ambientVolume: 0.5,
    uiVolume: 0.5,
    muted: false,
    musicEnabled: true,     // música de fondo
    dynamicMusic: true,     // pasa a música de combate con criaturas cerca
    spatialAudio: true,     // paneo izquierda/derecha según la posición
    caveReverb: true,       // eco de la cueva en efectos y ambiente
    backgroundAudio: false, // seguir sonando con la ventana en segundo plano
    maxVoices: 32,          // sonidos simultáneos como máximo


    // Main menu audio
    menuMusicEnabled: true,
    menuMusicVolume: 0.5,

    menuSfxEnabled: true,
    menuSfxVolume: 0.5,

    menuBackgroundMode: 'auto',

    // Efectos
    vfx: true,            // animaciones pixelfx (explosiones, chispas...)
    hitStop: false,       // congelar unos ms al golpear (da peso al impacto)
    screenShake: 1,       // 0 = sin temblor
    damageVignette: true
};

// ---------------------------------------------------------------------
// DETECCIÓN DE GPU
// ---------------------------------------------------------------------

const INTEGRATED = /(intel|uhd|iris|hd graphics|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|apple|mali|adreno|powervr|swiftshader|llvmpipe|microsoft basic|software)/i;
const DEDICATED = /(nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|radeon r9|arc a\d)/i;

export function detectGpu(gl) {
    let name = 'Desconocida';
    try {
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        name = (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER)) || name;
    } catch {
        // algunos navegadores bloquean el nombre de la GPU
    }

    // "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 ...)" -> más legible
    const clean = String(name).replace(/^ANGLE \(/, '').replace(/\)$/, '').replace(/ Direct3D.*$/, '').replace(/ \(0x[0-9a-f]+\)/i, '');

    let tier = 'desconocida';
    if (DEDICATED.test(clean)) tier = 'dedicada';
    else if (INTEGRATED.test(clean)) tier = 'integrada';

    // Pocos núcleos o poca memoria: tratar como equipo modesto
    const lowEnd = (navigator.hardwareConcurrency ?? 8) <= 4 || (navigator.deviceMemory ?? 8) <= 4;

    let preset = 'medio';
    if (tier === 'integrada' || lowEnd) preset = 'bajo';
    else if (tier === 'dedicada') preset = 'alto';

    return { name: clean, tier, preset };
}

// ---------------------------------------------------------------------
// GUARDADO
// ---------------------------------------------------------------------

function load() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export const settings = { ...DEFAULTS };
const listeners = new Set();
let saved = load();
let initialized = false;

// Se llama una vez al arrancar, cuando ya se conoce la GPU
export function initPreferences() {
    if (initialized) return settings;

    if (saved) {
        Object.assign(settings, DEFAULTS, saved);

        if (saved.settingsVersion !== SETTINGS_VERSION) {

            if ((saved.settingsVersion ?? 1) < 2) {
                Object.assign(settings, DEFAULT_PATCH);
            }

            const preset = PRESETS[settings.preset];

            if (preset) {
                settings.particleIterations =
                    preset.particleIterations;

                settings.particleZone =
                    preset.particleZone;

                settings.chunkMargin =
                    preset.chunkMargin;
            }

            persist();
        }

    } else {
        Object.assign(settings, DEFAULTS);
    }

    initialized = true;

    return settings;
}

export function initSettings(gpu) {
    initPreferences();

    settings.gpu = gpu;

    return settings;
}

// Lo que cambió en la versión 2 de los valores por defecto
const DEFAULT_PATCH = {
    ...PRESETS[DEFAULT_PRESET],
    preset: DEFAULT_PRESET,
    particleRadius: PARTICLE_DEFAULTS.particleRadius,
    hitStop: false
};

function persist() {
    try {
        const { gpu, ...rest } = settings;
        rest.settingsVersion = SETTINGS_VERSION;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
        saved = rest;
    } catch {
        // sin almacenamiento (modo privado): se usa solo esta sesión
    }
}

// Cambiar uno o más valores. Si cambia algo de gráficos a mano, el
// preset pasa a "personalizado".
export function updateSettings(patch, { fromPreset = false } = {}) {
    Object.assign(settings, patch);
    if (!fromPreset && Object.keys(patch).some((k) => k in PRESETS.medio)) {
        settings.preset = 'personalizado';
    }
    persist();
    for (const fn of listeners) fn(settings, patch);
}

export function applyPreset(name) {
    if (!PRESETS[name]) return;
    updateSettings({ ...PRESETS[name], preset: name }, { fromPreset: true });
}

export function resetSettings() {
    updateSettings({ ...DEFAULTS }, { fromPreset: true });
}

// Restablecer solo una pestaña (cámara o partículas)
export function resetGroup(defaults) {
    updateSettings({ ...defaults });
}

export function onSettingsChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
