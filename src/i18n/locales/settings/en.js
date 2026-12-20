export default {

    tabs: {
        general: 'General',
        graphics: 'Graphics',
        camera: 'Camera',
        particles: 'Particles',
        sound: 'Audio',
        effects: 'Effects',
        controls: 'Controls',
        language: 'Language'
    },

    language: {
        title: 'Interface language',
        description: 'Select the game language.'
    },

    actions: {
        resetAll: 'Restore defaults',
        resetCamera: 'Reset camera settings',
        resetParticles: 'Reset particle settings',
        testSound: 'Test sound'
    },

    pause: {
        title: 'Paused',
        resume: 'Resume game',
        restart: 'Restart game',
        close: 'Close menu'
    },

    gpu: {
        information: 'GPU: {name} · {tier}{recommendation}',
        integrated: 'Integrated',
        dedicated: 'Dedicated',
        unknown: 'Unknown',
        recommendation: ' (recommended preset: Low)'
    },

    groups: {

        menuBackground: 'Main menu',

        quality: 'Quality',
        upscaling: 'Upscaling (FSR)',
        frameGeneration: 'Frame generation',
        lighting: 'Lighting',
        fluids: 'Fluids',

        zoom: 'Zoom',
        tracking: 'Tracking',
        worldLoading: 'World loading',

        quantity: 'Quantity',
        appearance: 'Size and appearance',
        physics: 'Physics (LiquidFun)',
        gases: 'Gases',
        stream: 'Weapon stream',
        performance: 'Performance',

        volume: 'Volume',
        music: 'Music',
        menuAudio: 'Main menu',
        advanced: 'Advanced',

        animations: 'Animations',
        screen: 'Camera and screen'
    },


    // ==================================================
    // GENERAL
    // ==================================================

    general: {

        menuBackgroundMode: {
            label: 'Menu background',
            description:
                'Select an animated or static background. ' +
                'Automatic mode respects the system preference ' +
                'for reduced motion.'
        }
    },


    // ==================================================
    // GRAPHICS
    // ==================================================

    graphics: {

        preset: {
            label: 'Graphics preset',
            description:
                'Low is designed for integrated graphics ' +
                '(Intel UHD/Iris, Radeon Vega). Presets also ' +
                'adjust particle physics.'
        },

        fpsCap: {
            label: 'Frame rate limit',
            description:
                'V-Sync synchronizes the frame rate with the monitor. ' +
                'Unlimited generates as many frames as possible. ' +
                'Physics continues running at 60 steps per second.'
        },

        dprCap: {
            label: 'Pixel density'
        },

        showFps: {
            label: 'Show FPS'
        },

        renderScale: {
            label: 'Render resolution',
            description:
                'Renders the world at a lower resolution and upscales it. ' +
                '50% means four times fewer pixels.'
        },

        upscaler: {
            label: 'Upscaler',
            description:
                'Temporal upscaling reconstructs resolution using ' +
                'information from multiple frames. ' +
                'Native AI options are unavailable.'
        },

        sharpness: {
            label: 'Sharpness'
        },

        frameGen: {
            label: 'Frame generation (FG)',
            description:
                'Generates intermediate frames by reprojecting ' +
                'the previous frame using camera movement.'
        },

        brightness: {
            label: 'Cave brightness',
            description:
                'Visibility of areas that receive no lighting.'
        },

        rtx: {
            label: 'RTX · 2D Ray Tracing',
            description:
                'Soft ray-traced shadows, ambient occlusion ' +
                'and volumetric light beams.'
        },

        rtxQuality: {
            label: 'Ray tracing quality'
        },

        lightRes: {
            label: 'Lighting resolution'
        },

        maxLights: {
            label: 'Particle lights'
        },

        materialFx: {
            label: 'Material shaders',
            description:
                'Enables material lighting effects, reflections, ' +
                'grain and surface detail.'
        },

        liquidQuality: {
            label: 'Liquid quality'
        },

        gasBlur: {
            label: 'Gas blur'
        }
    },


    // ==================================================
    // CAMERA
    // ==================================================

    camera: {

        cameraZoom: {
            label: 'Player zoom',
            description:
                'Higher zoom reduces the visible world area ' +
                'and the number of chunks that need to be loaded.'
        },

        cameraSmooth: {
            label: 'Tracking speed',
            description:
                'Higher values make the camera follow ' +
                'the player more quickly.'
        },

        chunkMargin: {
            label: 'Extra chunks around the viewport',
            description:
                'Additional terrain loaded outside the screen.'
        }
    },


    // ==================================================
    // PARTICLES
    // ==================================================

    particles: {

        particleMaxDense: {
            label: 'Maximum liquid and powder particles',
            description:
                'Lowering this value removes excess particles. ' +
                'More particles increase LiquidFun processing cost.'
        },

        particleMaxGas: {
            label: 'Maximum gas particles'
        },

        poolsEnabled: {
            label: 'Cave pools',
            description:
                'Generates pools of water, lava, acid and oil ' +
                'in newly generated chunks.'
        },

        particleRadius: {
            label: 'Physical radius',
            description:
                'Physical particle size in LiquidFun. Applying ' +
                'this change during gameplay restarts the world.'
        },

        liquidSize: {
            label: 'Liquid visual size'
        },

        powderSize: {
            label: 'Powder visual size'
        },

        gasSize: {
            label: 'Gas visual size'
        },

        gasOpacity: {
            label: 'Gas opacity'
        },

        liquidCohesion: {
            label: 'Liquid visual cohesion',
            description:
                'Lower values make liquids appear more connected.'
        },

        particleIterations: {
            label: 'Physics quality',
            description:
                'Number of particle solver substeps per physics step.'
        },

        particleDensity: {
            label: 'Density',
            description:
                'Determines how strongly particles push.'
        },

        particleGravity: {
            label: 'Liquid and powder gravity'
        },

        particleDamping: {
            label: 'Collision damping',
            description:
                'Higher values reduce bouncing between particles.'
        },

        gasRise: {
            label: 'Rising and falling force'
        },

        gasDiffusion: {
            label: 'Diffusion',
            description:
                'Intensity of random gas movement.'
        },

        gasDrag: {
            label: 'Air resistance'
        },

        streamRate: {
            label: 'Flow rate',
            description:
                'Particles emitted per second.'
        },

        streamSpeed: {
            label: 'Stream speed'
        },

        particleZone: {
            label: 'Simulated chunks around the viewport',
            description:
                'Particles outside this area are stored.'
        },

        particleSmoothing: {
            label: 'Smooth movement at high FPS',
            description:
                'Smooths particle movement between physics steps.'
        }
    },


    // ==================================================
    // SOUND
    // ==================================================

    sound: {

        masterVolume: {
            label: 'Master volume'
        },

        musicVolume: {
            label: 'Music'
        },

        sfxVolume: {
            label: 'Sound effects'
        },

        ambientVolume: {
            label: 'Cave ambience'
        },

        uiVolume: {
            label: 'Interface'
        },

        muted: {
            label: 'Mute all (N)'
        },

        musicEnabled: {
            label: 'Background music'
        },

        dynamicMusic: {
            label: 'Dynamic music',
            description:
                'Changes the music according to danger during gameplay.'
        },

        menuMusicEnabled: {
            label: 'Menu music',
            description:
                'Plays ambient music in the main menu.'
        },

        menuMusicVolume: {
            label: 'Menu music volume'
        },

        menuSfxEnabled: {
            label: 'Menu sound effects',
            description:
                'Plays sound effects when navigating the main menu interface.'
        },

        menuSfxVolume: {
            label: 'Menu sound effects volume'
        },

        caveReverb: {
            label: 'Cave reverb',
            description:
                'Natural reverberation for effects and ambience.'
        },

        spatialAudio: {
            label: 'Positional stereo audio',
            description:
                'Distributes sounds according to their world position.'
        },

        backgroundAudio: {
            label: 'Background audio',
            description:
                'Keeps audio playing when the window loses focus.'
        },

        maxVoices: {
            label: 'Simultaneous sounds',
            description:
                'Maximum number of simultaneous sounds.'
        }
    },


    // ==================================================
    // EFFECTS
    // ==================================================

    effects: {

        vfx: {
            label: 'Visual effects animations (pixelfx)',
            description:
                'Explosions, sparks, splashes and other effects.'
        },

        hitStop: {
            label: 'Hit-stop',
            description:
                'Brief pauses that give impacts a stronger feel.'
        },

        screenShake: {
            label: 'Screen shake'
        },

        damageVignette: {
            label: 'Damage vignette'
        }
    },


    // ==================================================
    // SELECT OPTIONS
    // ==================================================

    options: {

        background: {
            auto: 'Automatic',
            video: 'Animated',
            static: 'Static'
        },

        fps: {
            vsync: 'V-Sync (monitor refresh rate)',
            unlimited: 'Unlimited (no V-Sync)'
        },

        preset: {
            minimo: 'Minimum · unlimited FPS',
            bajo: 'Low · integrated graphics',
            medio: 'Medium',
            alto: 'High',
            ultra: 'Ultra',
            personalizado: 'Custom'
        },

        dpr: {
            low: '1x (recommended for integrated graphics)',
            medium: '1.5x',
            high: '2x (retina displays)'
        },

        upscaler: {
            temporal: 'Temporal FSR · FSR 2/3 style',
            fsr: 'FSR 1 · spatial + sharpening (CAS)',
            nearest: 'Pixel perfect (nearest neighbor)',
            fsr4: 'FSR 4.1 · requires RDNA 4 and native app',
            dlss: 'DLSS · requires native app and NVIDIA GPU'
        },

        rayQuality: {
            low: 'Low (10 steps)',
            medium: 'Medium (18 steps)',
            high: 'High (32 steps)'
        },

        liquidQuality: {
            low: 'Low (50% filter)',
            medium: 'Medium (75% filter)',
            high: 'High (full filter)'
        },

        chunkMargin: {
            low: '1 (lower memory and CPU usage)',
            medium: '2 (recommended)',
            high: '3 (greater loading distance)'
        },

        iterations: {
            auto: 'Automatic (recommended)',
            one: '1 substep (faster)',
            two: '2 substeps',
            three: '3 substeps',
            four: '4 substeps (more stable)'
        },

        particleZone: {
            zero: '0 (visible area only)',
            one: '1 (recommended)',
            two: '2 (wider simulation area)'
        },

        voices: {
            low: '16 (low-end systems)',
            medium: '24',
            recommended: '32 (recommended)',
            high: '48'
        }
    },


    // ==================================================
    // CONTROLS
    // ==================================================

    controls: {

        movement: {
            keys: 'W A S D / Arrow keys',
            description: 'Move · W / Space: jetpack'
        },

        shoot: {
            keys: 'Left click',
            description: 'Fire weapon'
        },

        switchWeapon: {
            keys: 'X',
            description: 'Switch weapon'
        },

        shootElement: {
            keys: 'Right click',
            description: 'Fire selected element'
        },

        scroll: {
            keys: 'Mouse wheel',
            description: 'Adjust flow rate, power and spread'
        },

        abilities: {
            keys: '1 – 0 · Q / E',
            description: 'Select ability'
        },

        saveAbility: {
            keys: 'Shift + number',
            description: 'Assign ability to that key'
        },

        tools: {
            keys: 'Tab',
            description: 'Open or close inventory'
        },

        zoom: {
            keys: '+ / − · Ctrl + Mouse wheel',
            description: 'Camera zoom'
        },

        mute: {
            keys: 'N',
            description: 'Mute audio'
        },

       fullscreen: {
        keys: 'F / F11',
        description: 'Fullscreen. Enter browser fullscreen with F11 to pause without leaving fullscreen mode.'
    },

        benchmark: {
            keys: 'F10',
            description: 'Performance monitor (benchmark)'
        },

        pause: {
            keys: 'Esc',
            description: 'Close inventory or open pause menu'
        },

                cinematic: {
            keys: 'F8',
            description: 'Cinematic mode'
        },

        debug: {
            keys: 'F9',
            description: 'Debug panel'
        },

        grid: {
            keys: 'G',
            description: 'Show cell grid'
        },

        chunks: {
            keys: 'C',
            description: 'Show chunk boundaries'
        },

        meshing: {
            keys: 'M',
            description: 'Toggle Greedy Meshing'
        },
    }
};