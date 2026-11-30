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

export const PRESETS = {
    bajo: {
        renderScale: 0.5, upscaler: 'temporal', sharpness: 0.2, dprCap: 1,
        rtx: false, rtxQuality: 'bajo', lightRes: 0.25, maxLights: 10,
        liquidQuality: 'bajo', gasBlur: false, frameGen: true, fpsCap: 60
    },
    medio: {
        renderScale: 0.67, upscaler: 'temporal', sharpness: 0.2, dprCap: 1,
        rtx: false, rtxQuality: 'medio', lightRes: 0.33, maxLights: 16,
        liquidQuality: 'medio', gasBlur: true, frameGen: false, fpsCap: 60
    },
    alto: {
        renderScale: 1, upscaler: 'fsr', sharpness: 0.35, dprCap: 1.5,
        rtx: true, rtxQuality: 'medio', lightRes: 0.5, maxLights: 22,
        liquidQuality: 'alto', gasBlur: true, frameGen: false, fpsCap: 0
    },
    ultra: {
        renderScale: 1, upscaler: 'fsr', sharpness: 0.3, dprCap: 2,
        rtx: true, rtxQuality: 'alto', lightRes: 0.5, maxLights: 28,
        liquidQuality: 'alto', gasBlur: true, frameGen: false, fpsCap: 0
    }
};

// Pasos del trazado de rayos por calidad (más pasos = sombras más finas)
export const RTX_STEPS = { bajo: 10, medio: 18, alto: 32 };

const DEFAULTS = {
    preset: 'medio',
    ...PRESETS.medio,
    showFps: true,

    // Sonido (0 a 1)
    masterVolume: 0.7,
    sfxVolume: 1,
    ambientVolume: 0.8,
    muted: false,

    // Efectos
    vfx: true,            // animaciones pixelfx (explosiones, chispas...)
    hitStop: true,        // congelar unos ms al golpear (da peso al impacto)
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

// Se llama una vez al arrancar, cuando ya se conoce la GPU
export function initSettings(gpu) {
    if (saved) {
        Object.assign(settings, DEFAULTS, saved);
    } else {
        Object.assign(settings, DEFAULTS, PRESETS[gpu.preset], { preset: gpu.preset });
    }
    settings.gpu = gpu;
    return settings;
}

function persist() {
    try {
        const { gpu, ...rest } = settings;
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
    const gpu = settings.gpu;
    updateSettings({ ...DEFAULTS, ...PRESETS[gpu.preset], preset: gpu.preset }, { fromPreset: true });
}

export function onSettingsChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}
