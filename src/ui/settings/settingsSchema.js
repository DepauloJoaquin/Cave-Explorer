import {
    RENDER_SCALES,
    FPS_VSYNC,
    FPS_UNLIMITED
} from '../../core/settings.js';

const percentage = (value) =>
    `${Math.round(value * 100)}%`;

const integer = (value) =>
    `${value}`;

const FPS_OPTIONS = [
    { value: 30, label: '30' },
    { value: 60, label: '60' },
    { value: 120, label: '120' },
    { value: 144, label: '144' },
    { value: 165, label: '165' },
    { value: 240, label: '240' },
    { value: 360, label: '360' },
    {
        value: FPS_VSYNC,
        label: 'V-Sync (lo que dé el monitor)'
    },
    {
        value: FPS_UNLIMITED,
        label: 'Sin límite (sin V-Sync · rendimiento real)'
    }
];

const PRESET_OPTIONS = [
    {
        value: 'minimo',
        label: 'Mínimo · todo al mínimo, sin límite de FPS'
    },
    {
        value: 'bajo',
        label: 'Bajo · gráficos integrados'
    },
    { value: 'medio', label: 'Medio' },
    { value: 'alto', label: 'Alto' },
    { value: 'ultra', label: 'Ultra' },
    {
        value: 'personalizado',
        label: 'Personalizado',
        disabled: true
    }
];

const UPSCALERS = [
    {
        value: 'temporal',
        label: 'FSR temporal · estilo FSR 2/3 (acumula frames)'
    },
    {
        value: 'fsr',
        label: 'FSR 1 · espacial + nitidez (CAS)'
    },
    {
        value: 'nearest',
        label: 'Pixel perfecto (vecino más cercano)'
    },
    {
        value: 'fsr4',
        label: 'FSR 4.1 · IA: requiere RDNA 4 y app nativa',
        disabled: true
    },
    {
        value: 'dlss',
        label: 'DLSS · requiere app nativa y GPU NVIDIA',
        disabled: true
    }
];

export const GRAPHICS_SCHEMA = [
    {
        id: 'quality',
        label: 'Calidad',

        controls: [
            {
                type: 'select',
                key: 'preset',
                label: 'Preset',
                options: PRESET_OPTIONS,
                action: 'applyPreset',

                hint:
                    'BAJO está pensado para gráficos integrados ' +
                    '(Intel UHD/Iris, Radeon Vega). Los presets ' +
                    'también ajustan la física de partículas ' +
                    '(subpasos y zona simulada), que en placas ' +
                    'dedicadas es lo que más pesa.'
            },
            {
                type: 'select',
                key: 'fpsCap',
                label: 'Límite de FPS',
                options: FPS_OPTIONS,

                hint:
                    'V-Sync: tantos FPS como Hz tenga tu monitor. ' +
                    'Sin límite: el juego calcula todos los frames ' +
                    'que puede (la física sigue a 60 pasos fijos ' +
                    'por segundo, así que nada cambia de velocidad).'
            },
            {
                type: 'select',
                key: 'dprCap',
                label: 'Densidad de píxeles',

                options: [
                    {
                        value: 1,
                        label: '1x (recomendado en integradas)'
                    },
                    {
                        value: 1.5,
                        label: '1.5x'
                    },
                    {
                        value: 2,
                        label: '2x (pantallas retina)'
                    }
                ]
            },
            {
                type: 'toggle',
                key: 'showFps',
                label: 'Mostrar FPS'
            }
        ]
    },
    {
        id: 'upscaling',
        label: 'Escalado (FSR)',

        controls: [
            {
                type: 'select',
                key: 'renderScale',
                label: 'Resolución de render',
                options: RENDER_SCALES,

                hint:
                    'Dibuja el mundo a menos resolución y lo escala. ' +
                    '50% = 4 veces menos píxeles.'
            },
            {
                type: 'select',
                key: 'upscaler',
                label: 'Escalador',
                options: UPSCALERS,

                hint:
                    'Temporal reconstruye resolución completa juntando ' +
                    'varios frames (con escala menor a 100%). ' +
                    'FSR 4.1 y DLSS usan IA dentro del driver con SDK ' +
                    'nativos (DX12/Vulkan): los navegadores no los exponen.'
            },
            {
                type: 'slider',
                key: 'sharpness',
                label: 'Nitidez',
                min: 0,
                max: 1,
                step: 0.05,
                format: percentage
            }
        ]
    },
    {
        id: 'frameGeneration',
        label: 'Frame generation',

        controls: [
            {
                type: 'toggle',
                key: 'frameGen',
                label: 'Frame generation (FG)',

                hint:
                    'Dibuja 1 de cada 2 frames; el otro se genera ' +
                    're-proyectando el anterior con el movimiento ' +
                    'de la cámara.'
            }
        ]
    },
    {
        id: 'lighting',
        label: 'Iluminación',

        controls: [
            {
                type: 'slider',
                key: 'brightness',
                label: 'Brillo de la cueva',
                min: 0,
                max: 1,
                step: 0.05,
                format: percentage,

                hint:
                    'Cuánto se ve lo que no está iluminado ' +
                    'por ninguna luz.'
            },
            {
                type: 'toggle',
                key: 'rtx',
                label: 'RTX · trazado de rayos 2D',

                hint:
                    'Sombras suaves por rayo, oclusión ambiental ' +
                    'y haces de luz en el aire.'
            },
            {
                type: 'select',
                key: 'rtxQuality',
                label: 'Calidad de rayos',

                options: [
                    {
                        value: 'bajo',
                        label: 'Baja (10 pasos)'
                    },
                    {
                        value: 'medio',
                        label: 'Media (18 pasos)'
                    },
                    {
                        value: 'alto',
                        label: 'Alta (32 pasos)'
                    }
                ]
            },
            {
                type: 'select',
                key: 'lightRes',
                label: 'Resolución de luces',

                options: [
                    { value: 0.25, label: '25%' },
                    { value: 0.33, label: '33%' },
                    { value: 0.5, label: '50%' },
                    { value: 0.75, label: '75%' }
                ]
            },
            {
                type: 'slider',
                key: 'maxLights',
                label: 'Luces de partículas',
                min: 4,
                max: 31,
                step: 1,
                format: integer
            },
            {
                type: 'toggle',
                key: 'materialFx',
                label: 'Shaders de materiales',

                hint:
                    'Vidrio, hielo, cuarzo, metal y obsidiana ' +
                    'brillan con la luz; madera con vetas y ' +
                    'roca con relieve. Cuesta una pasada extra ' +
                    'de la GPU (casi nada).'
            }
        ]
    },
    {
        id: 'fluids',
        label: 'Fluidos',

        controls: [
            {
                type: 'select',
                key: 'liquidQuality',
                label: 'Calidad de líquidos',

                options: [
                    {
                        value: 'bajo',
                        label: 'Baja (filtro a 50%)'
                    },
                    {
                        value: 'medio',
                        label: 'Media (filtro a 75%)'
                    },
                    {
                        value: 'alto',
                        label: 'Alta (filtro completo)'
                    }
                ]
            },
            {
                type: 'toggle',
                key: 'gasBlur',
                label: 'Desenfoque de gases'
            }
        ]
    }
];


// ==================================================
// HELPERS
// ==================================================

const multiplier = (value) => `${value.toFixed(2)}x`;

const select = (key, label, options, hint = null) => ({
    type: 'select',
    key,
    label,
    options,
    hint
});

const toggle = (key, label, hint = null) => ({
    type: 'toggle',
    key,
    label,
    hint
});

const slider = (
    key, label, min, max, step,
    format, hint = null, commit = false
) => ({
    type: 'slider',
    key,
    label,
    min,
    max,
    step,
    format,
    hint,
    commit
});

const group = (id, label, controls) => ({
    id,
    label,
    controls
});


// ==================================================
// CAMERA
// ==================================================

export const CAMERA_SCHEMA = [

    group('zoom', 'Zoom', [
        slider(
            'cameraZoom', 'Zoom al personaje',
            0.5, 4, 0.25, multiplier,
            'Más zoom = se ve menos mundo y se cargan menos chunks.'
        )
    ]),

    group('tracking', 'Seguimiento', [
        slider(
            'cameraSmooth', 'Rapidez de seguimiento',
            2, 20, 1, integer,
            'Más alto = la cámara se pega más al personaje.'
        )
    ]),

    group('worldLoading', 'Carga del mundo', [
        select(
            'chunkMargin',
            'Chunks extra alrededor de la vista',
            [
                { value: 1, label: '1 (menos memoria y CPU)' },
                { value: 2, label: '2 (recomendado)' },
                { value: 3, label: '3 (mayor distancia de carga)' }
            ],
            'Terreno que se carga fuera de la pantalla.'
        )
    ])
];


// ==================================================
// PARTICLES
// ==================================================

export const PARTICLES_SCHEMA = [

    group('quantity', 'Cantidad', [

        slider(
            'particleMaxDense', 'Máximo de líquidos y polvos',
            500, 12000, 250, integer,
            'Al bajarlo se borran las que sobran. Más partículas = LiquidFun más lento.'
        ),

        slider(
            'particleMaxGas', 'Máximo de gases',
            200, 6000, 100, integer
        ),

        toggle(
            'poolsEnabled', 'Piletas en las cuevas',
            'Lagos de agua, lava, ácido y petróleo en los chunks nuevos.'
        )
    ]),

    group('appearance', 'Tamaño y aspecto', [

        slider(
            'particleRadius', 'Radio físico',
            0.05, 0.14, 0.01,
            (v) => `${Math.round(v * 100)} px`,
            'Tamaño físico en LiquidFun. Durante una partida, al aplicarlo se reinicia el mundo.',
            true
        ),

        slider(
            'liquidSize', 'Tamaño visual de líquidos',
            0.5, 2, 0.05, percentage
        ),

        slider(
            'powderSize', 'Tamaño visual de polvos',
            0.5, 2, 0.05, percentage
        ),

        slider(
            'gasSize', 'Tamaño visual de gases',
            0.5, 3, 0.05, percentage
        ),

        slider(
            'gasOpacity', 'Opacidad de gases',
            0.2, 2, 0.05, percentage
        ),

        slider(
            'liquidCohesion', 'Cohesión visual de líquidos',
            0.2, 0.8, 0.02,
            (v) => v.toFixed(2),
            'Más bajo = líquido más unido.'
        )
    ]),

    group('physics', 'Física (LiquidFun)', [

        select(
            'particleIterations', 'Calidad de la física',
            [
                { value: 0, label: 'Automática (recomendada)' },
                { value: 1, label: '1 subpaso (más rápido)' },
                { value: 2, label: '2 subpasos' },
                { value: 3, label: '3 subpasos' },
                { value: 4, label: '4 subpasos (más estable)' }
            ],
            'Subpasos del solver por cada paso de física.'
        ),

        slider(
            'particleDensity', 'Densidad',
            0.25, 4, 0.05, multiplier,
            'Cuánto empujan las partículas.'
        ),

        slider(
            'particleGravity', 'Gravedad de líquidos y polvos',
            0, 3, 0.05, multiplier
        ),

        slider(
            'particleDamping', 'Amortiguación de choques',
            0, 3, 0.05, multiplier,
            'Más alto = rebotan menos entre ellas.'
        )
    ]),

    group('gases', 'Gases', [

        slider(
            'gasRise', 'Fuerza de subida / bajada',
            0, 3, 0.05, multiplier
        ),

        slider(
            'gasDiffusion', 'Dispersión',
            0, 4, 0.05, multiplier,
            'Movimiento aleatorio.'
        ),

        slider(
            'gasDrag', 'Rozamiento con el aire',
            0, 3, 0.05, multiplier
        )
    ]),

    group('stream', 'Arma (chorro)', [

        slider(
            'streamRate', 'Caudal',
            0.25, 4, 0.05, multiplier,
            'Partículas por segundo.'
        ),

        slider(
            'streamSpeed', 'Velocidad del chorro',
            0.25, 3, 0.05, multiplier
        )
    ]),

    group('performance', 'Rendimiento', [

        select(
            'particleZone',
            'Chunks simulados alrededor de la vista',
            [
                { value: 0, label: '0 (solo lo visible)' },
                { value: 1, label: '1 (recomendado)' },
                { value: 2, label: '2 (simula más lejos)' }
            ],
            'Fuera de esta zona las partículas se guardan.'
        ),

        toggle(
            'particleSmoothing',
            'Movimiento suave a FPS altos',
            'Suaviza el movimiento entre los pasos de física.'
        )
    ])
];


// ==================================================
// SOUND
// ==================================================

export const SOUND_SCHEMA = [

    group('volume', 'Volumen', [

        slider(
            'masterVolume', 'Volumen general',
            0, 1, 0.05, percentage
        ),

        slider(
            'musicVolume', 'Música',
            0, 1, 0.05, percentage
        ),

        slider(
            'sfxVolume', 'Efectos',
            0, 1, 0.05, percentage
        ),

        slider(
            'ambientVolume', 'Ambiente de la cueva',
            0, 1, 0.05, percentage
        ),

        slider(
            'uiVolume', 'Interfaz',
            0, 1, 0.05, percentage
        ),

        toggle('muted', 'Silenciar todo (N)')
    ]),

    group('music', 'Música', [

        toggle('musicEnabled', 'Música de fondo'),

        toggle(
            'dynamicMusic', 'Música dinámica',
            'Cambia la música según el peligro durante la partida.'
        )
    ]),

    group('advanced', 'Avanzado', [

        toggle(
            'caveReverb', 'Eco de la cueva',
            'Reverberación natural de los efectos y el ambiente.'
        ),

        toggle(
            'spatialAudio', 'Sonido estéreo posicional',
            'Distribuye los sonidos según su posición en el mundo.'
        ),

        toggle(
            'backgroundAudio', 'Sonar en segundo plano',
            'Mantiene el audio cuando la ventana pierde el foco.'
        ),

        select(
            'maxVoices', 'Sonidos simultáneos',
            [
                { value: 16, label: '16 (equipos modestos)' },
                { value: 24, label: '24' },
                { value: 32, label: '32 (recomendado)' },
                { value: 48, label: '48' }
            ],
            'Cantidad máxima de sonidos simultáneos.'
        )
    ])
];


// ==================================================
// EFFECTS
// ==================================================

export const EFFECTS_SCHEMA = [

    group('animations', 'Animaciones', [

        toggle(
            'vfx', 'Animaciones de efectos (pixelfx)',
            'Explosiones, chispas, salpicaduras y otros efectos.'
        ),

        toggle(
            'hitStop', 'Hit-stop',
            'Pausa breve para dar sensación de impacto.'
        )
    ]),

    group('screen', 'Cámara y pantalla', [

        slider(
            'screenShake', 'Temblor de pantalla',
            0, 1.5, 0.05, percentage
        ),

        toggle(
            'damageVignette',
            'Viñeta roja al recibir daño'
        )
    ])
];


// ==================================================
// CONTROLS
// ==================================================

export const CONTROLS_SCHEMA = [
    {
        keys: 'W A S D / flechas',
        description: 'Moverse · W / espacio: propulsor'
    },
    {
        keys: 'Click izquierdo',
        description: 'Disparar arma'
    },
    {
        keys: 'X',
        description: 'Cambiar arma'
    },
    {
        keys: 'Click derecho',
        description: 'Disparar elemento seleccionado'
    },
    {
        keys: 'Rueda',
        description: 'Modificar caudal, potencia y dispersión'
    },
    {
        keys: '1 – 0 · Q / E',
        description: 'Elegir habilidad'
    },
    {
        keys: 'Shift + número',
        description: 'Guardar habilidad en esa tecla'
    },
    {
        keys: 'T',
        description: 'Ocultar panel de herramientas'
    },
    {
        keys: '+ / − · Ctrl + rueda',
        description: 'Zoom de cámara'
    },
    {
        keys: 'N',
        description: 'Silenciar'
    },
    {
        keys: 'F',
        description: 'Pantalla completa'
    },
    {
        keys: 'F10',
        description: 'Monitor de rendimiento (benchmark)'
    },
    {
        keys: 'Esc',
        description: 'Pausa y configuración'
    }
];


// ==================================================
// SETTINGS REGISTRY
// ==================================================

export const SETTINGS_SCHEMA = {
    graphics: GRAPHICS_SCHEMA,
    camera: CAMERA_SCHEMA,
    particles: PARTICLES_SCHEMA,
    sound: SOUND_SCHEMA,
    effects: EFFECTS_SCHEMA
};

export const SETTINGS_TABS = [
    { id: 'graphics', label: 'Gráficos' },
    { id: 'camera', label: 'Cámara' },
    { id: 'particles', label: 'Partículas' },
    { id: 'sound', label: 'Sonido' },
    { id: 'effects', label: 'Efectos' },
    { id: 'controls', label: 'Controles' }
];