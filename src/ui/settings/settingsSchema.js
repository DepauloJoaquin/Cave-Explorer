import {
    RENDER_SCALES,
    FPS_VSYNC,
    FPS_UNLIMITED
} from '../../core/settings.js';


// ==================================================
// FORMATTERS
// ==================================================

const percentage = (value) =>
    `${Math.round(value * 100)}%`;

const integer = (value) =>
    `${value}`;

const multiplier = (value) =>
    `${value.toFixed(2)}x`;


// ==================================================
// LOCALIZATION HELPERS
// ==================================================

const labelKey = (category, key) =>
    `settings.${category}.${key}.label`;

const descriptionKey = (category, key) =>
    `settings.${category}.${key}.description`;

const option = (value, key, disabled = false) => ({
    value,
    label: `settings.options.${key}`,
    disabled
});

const group = (id, controls) => ({
    id,
    label: `settings.groups.${id}`,
    controls
});


// ==================================================
// CONTROL DEFINITIONS
// ==================================================

const select = (
    category,
    key,
    options,
    {
        hint = false,
        action = null
    } = {}
) => ({
    type: 'select',
    key,
    label: labelKey(category, key),
    options,
    action,
    hint: hint
        ? descriptionKey(category, key)
        : null
});

const toggle = (
    category,
    key,
    hint = false
) => ({
    type: 'toggle',
    key,
    label: labelKey(category, key),
    hint: hint
        ? descriptionKey(category, key)
        : null
});

const slider = (
    category,
    key,
    min,
    max,
    step,
    format,
    {
        hint = false,
        commit = false
    } = {}
) => ({
    type: 'slider',
    key,
    label: labelKey(category, key),
    min,
    max,
    step,
    format,
    hint: hint
        ? descriptionKey(category, key)
        : null,
    commit
});


// ==================================================
// GRAPHICS OPTIONS
// ==================================================

const FPS_OPTIONS = [

    ...[30, 60, 120, 144, 165, 240, 360].map(
        (value) => ({
            value,
            label: String(value)
        })
    ),

    option(FPS_VSYNC, 'fps.vsync'),

    option(FPS_UNLIMITED, 'fps.unlimited')
];

const PRESET_OPTIONS = [

    option('minimo', 'preset.minimo'),

    option('bajo', 'preset.bajo'),

    option('medio', 'preset.medio'),

    option('alto', 'preset.alto'),

    option('ultra', 'preset.ultra'),

    option(
        'personalizado',
        'preset.personalizado',
        true
    )
];

const UPSCALERS = [

    option('temporal', 'upscaler.temporal'),

    option('fsr', 'upscaler.fsr'),

    option('nearest', 'upscaler.nearest'),

    option('fsr4', 'upscaler.fsr4', true),

    option('dlss', 'upscaler.dlss', true)
];

const RENDER_SCALE_OPTIONS = RENDER_SCALES.map(
    (item) => ({
        ...item,
        label: percentage(Number(item.value))
    })
);


// ==================================================
// GENERAL
// ==================================================

export const GENERAL_SCHEMA = [

    group('menuBackground', [

        select('general', 'menuBackgroundMode', [

            option('auto', 'background.auto'),

            option('video', 'background.video'),

            option('static', 'background.static')

        ], {
            hint: true
        })

    ])

];

// ==================================================
// GRAPHICS
// ==================================================

const G = 'graphics';




export const GRAPHICS_SCHEMA = [

    group('quality', [

        select(G, 'preset', PRESET_OPTIONS, {
            hint: true,
            action: 'applyPreset'
        }),

        select(G, 'fpsCap', FPS_OPTIONS, {
            hint: true
        }),

        select(G, 'dprCap', [
            option(1, 'dpr.low'),
            option(1.5, 'dpr.medium'),
            option(2, 'dpr.high')
        ]),

        toggle(G, 'showFps')
    ]),

    group('upscaling', [

        select(
            G,
            'renderScale',
            RENDER_SCALE_OPTIONS,
            { hint: true }
        ),

        select(G, 'upscaler', UPSCALERS, {
            hint: true
        }),

        slider(
            G, 'sharpness',
            0, 1, 0.05, percentage
        )
    ]),

    group('frameGeneration', [

        toggle(G, 'frameGen', true)
    ]),

    group('lighting', [

        slider(
            G, 'brightness',
            0, 1, 0.05, percentage,
            { hint: true }
        ),

        toggle(G, 'rtx', true),

        select(G, 'rtxQuality', [
            option('bajo', 'rayQuality.low'),
            option('medio', 'rayQuality.medium'),
            option('alto', 'rayQuality.high')
        ]),

        select(
            G,
            'lightRes',
            [0.25, 0.33, 0.5, 0.75].map(
                (value) => ({
                    value,
                    label: percentage(value)
                })
            )
        ),

        slider(
            G, 'maxLights',
            4, 31, 1, integer
        ),

        toggle(G, 'materialFx', true)
    ]),

    group('fluids', [

        select(G, 'liquidQuality', [
            option('bajo', 'liquidQuality.low'),
            option('medio', 'liquidQuality.medium'),
            option('alto', 'liquidQuality.high')
        ]),

        toggle(G, 'gasBlur')
    ])
];


// ==================================================
// CAMERA
// ==================================================

const C = 'camera';

export const CAMERA_SCHEMA = [

    group('zoom', [

        slider(
            C, 'cameraZoom',
            0.5, 4, 0.25, multiplier,
            { hint: true }
        )
    ]),

    group('tracking', [

        slider(
            C, 'cameraSmooth',
            2, 20, 1, integer,
            { hint: true }
        )
    ]),

    group('worldLoading', [

        select(C, 'chunkMargin', [
            option(1, 'chunkMargin.low'),
            option(2, 'chunkMargin.medium'),
            option(3, 'chunkMargin.high')
        ], {
            hint: true
        })
    ])
];


// ==================================================
// PARTICLES
// ==================================================

const P = 'particles';

export const PARTICLES_SCHEMA = [

    group('quantity', [

        slider(
            P, 'particleMaxDense',
            500, 12000, 250, integer,
            { hint: true }
        ),

        slider(
            P, 'particleMaxGas',
            200, 6000, 100, integer
        ),

        toggle(P, 'poolsEnabled', true)
    ]),

    group('appearance', [

        slider(
            P, 'particleRadius',
            0.05, 0.14, 0.01,
            (value) => `${Math.round(value * 100)} px`,
            {
                hint: true,
                commit: true
            }
        ),

        slider(
            P, 'liquidSize',
            0.5, 2, 0.05, percentage
        ),

        slider(
            P, 'powderSize',
            0.5, 2, 0.05, percentage
        ),

        slider(
            P, 'gasSize',
            0.5, 3, 0.05, percentage
        ),

        slider(
            P, 'gasOpacity',
            0.2, 2, 0.05, percentage
        ),

        slider(
            P, 'liquidCohesion',
            0.2, 0.8, 0.02,
            (value) => value.toFixed(2),
            { hint: true }
        )
    ]),

    group('physics', [

        select(P, 'particleIterations', [

            option(0, 'iterations.auto'),

            option(1, 'iterations.one'),

            option(2, 'iterations.two'),

            option(3, 'iterations.three'),

            option(4, 'iterations.four')

        ], {
            hint: true
        }),

        slider(
            P, 'particleDensity',
            0.25, 4, 0.05, multiplier,
            { hint: true }
        ),

        slider(
            P, 'particleGravity',
            0, 3, 0.05, multiplier
        ),

        slider(
            P, 'particleDamping',
            0, 3, 0.05, multiplier,
            { hint: true }
        )
    ]),

    group('gases', [

        slider(
            P, 'gasRise',
            0, 3, 0.05, multiplier
        ),

        slider(
            P, 'gasDiffusion',
            0, 4, 0.05, multiplier,
            { hint: true }
        ),

        slider(
            P, 'gasDrag',
            0, 3, 0.05, multiplier
        )
    ]),

    group('stream', [

        slider(
            P, 'streamRate',
            0.25, 4, 0.05, multiplier,
            { hint: true }
        ),

        slider(
            P, 'streamSpeed',
            0.25, 3, 0.05, multiplier
        )
    ]),

    group('performance', [

        select(P, 'particleZone', [

            option(0, 'particleZone.zero'),

            option(1, 'particleZone.one'),

            option(2, 'particleZone.two')

        ], {
            hint: true
        }),

        toggle(P, 'particleSmoothing', true)
    ])
];


// ==================================================
// SOUND
// ==================================================

const S = 'sound';

export const SOUND_SCHEMA = [

    group('volume', [

        slider(
            S, 'masterVolume',
            0, 1, 0.05, percentage
        ),

        slider(
            S, 'musicVolume',
            0, 1, 0.05, percentage
        ),

        slider(
            S, 'sfxVolume',
            0, 1, 0.05, percentage
        ),

        slider(
            S, 'ambientVolume',
            0, 1, 0.05, percentage
        ),

        slider(
            S, 'uiVolume',
            0, 1, 0.05, percentage
        ),

        toggle(S, 'muted')
    ]),

    // GAME MUSIC

    group('music', [

        toggle(S, 'musicEnabled'),

        toggle(S, 'dynamicMusic', true)
    ]),

    // MAIN MENU AUDIO

    group('menuAudio', [

        toggle(S, 'menuMusicEnabled', true),

        slider(
            S, 'menuMusicVolume',
            0, 1, 0.05, percentage
        ),

        toggle(S, 'menuSfxEnabled', true),

        slider(
            S, 'menuSfxVolume',
            0, 1, 0.05, percentage
        )
    ]),

    // ADVANCED AUDIO

    group('advanced', [

        toggle(S, 'caveReverb', true),

        toggle(S, 'spatialAudio', true),

        toggle(S, 'backgroundAudio', true),

        select(S, 'maxVoices', [

            option(16, 'voices.low'),

            option(24, 'voices.medium'),

            option(32, 'voices.recommended'),

            option(48, 'voices.high')

        ], {
            hint: true
        })
    ])
];


// ==================================================
// EFFECTS
// ==================================================

const E = 'effects';

export const EFFECTS_SCHEMA = [

    group('animations', [

        toggle(E, 'vfx', true),

        toggle(E, 'hitStop', true)
    ]),

    group('screen', [

        slider(
            E, 'screenShake',
            0, 1.5, 0.05, percentage
        ),

        toggle(E, 'damageVignette')
    ])
];


// ==================================================
// KEYBOARD AND MOUSE CONTROLS
// ==================================================

export const CONTROLS_SCHEMA = [

    'movement',

    'shoot',

    'switchWeapon',

    'shootElement',

    'scroll',

    'abilities',

    'saveAbility',

    'tools',

    'zoom',

    'mute',

    'fullscreen',

    'benchmark',

    'pause'

].map((id) => ({

    keys: `settings.controls.${id}.keys`,

    description: `settings.controls.${id}.description`

}));


// ==================================================
// SETTINGS REGISTRY
// ==================================================

export const SETTINGS_SCHEMA = {
    general: GENERAL_SCHEMA,

    graphics: GRAPHICS_SCHEMA,

    camera: CAMERA_SCHEMA,

    particles: PARTICLES_SCHEMA,

    sound: SOUND_SCHEMA,

    effects: EFFECTS_SCHEMA

};

// ==================================================
// SETTINGS TABS
// ==================================================

export const SETTINGS_TABS = [

    'general',

    'graphics',

    'camera',

    'particles',

    'sound',

    'effects',

    'controls'

].map((id) => ({

    id,

    label: `settings.tabs.${id}`

}));