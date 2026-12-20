export default {

    tabs: {
        general: 'General',
        graphics: 'Gráficos',
        camera: 'Cámara',
        particles: 'Partículas',
        sound: 'Sonido',
        effects: 'Efectos',
        controls: 'Controles',
        language: 'Idioma'
    },

    language: {
        title: 'Idioma de la interfaz',
        description: 'Seleccioná el idioma del juego.'
    },

    actions: {
        resetAll: 'Restablecer valores',
        resetCamera: 'Restablecer cámara',
        resetParticles: 'Restablecer partículas',
        testSound: 'Probar sonido'
    },

    pause: {
        title: 'Pausa',
        resume: 'Continuar partida',
        restart: 'Reiniciar partida',
        close: 'Cerrar menú'
    },

    gpu: {
        information: 'GPU: {name} · {tier}{recommendation}',
        integrated: 'Integrada',
        dedicated: 'Dedicada',
        unknown: 'Desconocida',
        recommendation: ' (preset recomendado: Bajo)'
    },

    groups: {

        menuBackground: 'Menú principal',

        quality: 'Calidad',
        upscaling: 'Escalado (FSR)',
        frameGeneration: 'Generación de fotogramas',
        lighting: 'Iluminación',
        fluids: 'Fluidos',

        zoom: 'Zoom',
        tracking: 'Seguimiento',
        worldLoading: 'Carga del mundo',

        quantity: 'Cantidad',
        appearance: 'Tamaño y aspecto',
        physics: 'Física (LiquidFun)',
        gases: 'Gases',
        stream: 'Arma (chorro)',
        performance: 'Rendimiento',

        volume: 'Volumen',
        music: 'Música',
        menuAudio: 'Menú principal',
        advanced: 'Avanzado',

        animations: 'Animaciones',
        screen: 'Cámara y pantalla'
    },


    // ==================================================
    // GENERAL
    // ==================================================

    general: {

        menuBackgroundMode: {
            label: 'Fondo del menú',
            description:
                'Selecciona un fondo animado o estático. ' +
                'El modo automático respeta las preferencias ' +
                'de movimiento reducido del sistema.'
        }
    },


    // ==================================================
    // GRAPHICS
    // ==================================================

    graphics: {

        preset: {
            label: 'Preset gráfico',
            description:
                'Bajo está pensado para gráficos integrados ' +
                '(Intel UHD/Iris, Radeon Vega). Los presets ' +
                'también ajustan la física de partículas.'
        },

        fpsCap: {
            label: 'Límite de FPS',
            description:
                'V-Sync sincroniza los FPS con la frecuencia del monitor. ' +
                'Sin límite permite generar tantos frames como sea posible. ' +
                'La física continúa funcionando a 60 pasos por segundo.'
        },

        dprCap: {
            label: 'Densidad de píxeles'
        },

        showFps: {
            label: 'Mostrar FPS'
        },

        renderScale: {
            label: 'Resolución de render',
            description:
                'Renderiza el mundo a menor resolución y lo escala. ' +
                '50% equivale a cuatro veces menos píxeles.'
        },

        upscaler: {
            label: 'Escalador',
            description:
                'El escalador temporal reconstruye la resolución ' +
                'combinando información de varios frames. ' +
                'Las opciones nativas de IA no están disponibles.'
        },

        sharpness: {
            label: 'Nitidez'
        },

        frameGen: {
            label: 'Generación de fotogramas (FG)',
            description:
                'Genera fotogramas intermedios mediante reproyección ' +
                'del fotograma anterior y el movimiento de cámara.'
        },

        brightness: {
            label: 'Brillo de la cueva',
            description:
                'Visibilidad de las zonas que no reciben iluminación.'
        },

        rtx: {
            label: 'RTX · trazado de rayos 2D',
            description:
                'Sombras suaves por rayo, oclusión ambiental ' +
                'y haces de luz en el aire.'
        },

        rtxQuality: {
            label: 'Calidad de rayos'
        },

        lightRes: {
            label: 'Resolución de luces'
        },

        maxLights: {
            label: 'Luces de partículas'
        },

        materialFx: {
            label: 'Shaders de materiales',
            description:
                'Activa efectos visuales de iluminación, ' +
                'reflejos, vetas y relieve en los materiales.'
        },

        liquidQuality: {
            label: 'Calidad de líquidos'
        },

        gasBlur: {
            label: 'Desenfoque de gases'
        }
    },


    // ==================================================
    // CAMERA
    // ==================================================

    camera: {

        cameraZoom: {
            label: 'Zoom al personaje',
            description:
                'Más zoom reduce la cantidad de mundo visible ' +
                'y los chunks que deben cargarse.'
        },

        cameraSmooth: {
            label: 'Rapidez de seguimiento',
            description:
                'Los valores altos hacen que la cámara siga ' +
                'al personaje más rápidamente.'
        },

        chunkMargin: {
            label: 'Chunks extra alrededor de la vista',
            description:
                'Terreno adicional que se carga fuera de la pantalla.'
        }
    },


    // ==================================================
    // PARTICLES
    // ==================================================

    particles: {

        particleMaxDense: {
            label: 'Máximo de líquidos y polvos',
            description:
                'Al reducirlo se eliminan las partículas sobrantes. ' +
                'Más partículas aumentan el coste de LiquidFun.'
        },

        particleMaxGas: {
            label: 'Máximo de gases'
        },

        poolsEnabled: {
            label: 'Piletas en las cuevas',
            description:
                'Genera lagos de agua, lava, ácido y petróleo ' +
                'en los chunks nuevos.'
        },

        particleRadius: {
            label: 'Radio físico',
            description:
                'Tamaño físico de las partículas en LiquidFun. ' +
                'Durante una partida, aplicar este cambio reinicia el mundo.'
        },

        liquidSize: {
            label: 'Tamaño visual de líquidos'
        },

        powderSize: {
            label: 'Tamaño visual de polvos'
        },

        gasSize: {
            label: 'Tamaño visual de gases'
        },

        gasOpacity: {
            label: 'Opacidad de gases'
        },

        liquidCohesion: {
            label: 'Cohesión visual de líquidos',
            description:
                'Los valores bajos producen líquidos visualmente más unidos.'
        },

        particleIterations: {
            label: 'Calidad de la física',
            description:
                'Cantidad de subpasos del solver por cada paso de física.'
        },

        particleDensity: {
            label: 'Densidad',
            description:
                'Determina cuánto empujan las partículas.'
        },

        particleGravity: {
            label: 'Gravedad de líquidos y polvos'
        },

        particleDamping: {
            label: 'Amortiguación de choques',
            description:
                'Los valores altos reducen el rebote entre partículas.'
        },

        gasRise: {
            label: 'Fuerza de subida y bajada'
        },

        gasDiffusion: {
            label: 'Dispersión',
            description:
                'Intensidad del movimiento aleatorio de los gases.'
        },

        gasDrag: {
            label: 'Rozamiento con el aire'
        },

        streamRate: {
            label: 'Caudal',
            description:
                'Partículas emitidas por segundo.'
        },

        streamSpeed: {
            label: 'Velocidad del chorro'
        },

        particleZone: {
            label: 'Chunks simulados alrededor de la vista',
            description:
                'Las partículas fuera de esta zona se almacenan.'
        },

        particleSmoothing: {
            label: 'Movimiento suave a FPS altos',
            description:
                'Suaviza el movimiento entre los pasos de física.'
        }
    },


    // ==================================================
    // SOUND
    // ==================================================

    sound: {

        masterVolume: {
            label: 'Volumen general'
        },

        musicVolume: {
            label: 'Música'
        },

        sfxVolume: {
            label: 'Efectos'
        },

        ambientVolume: {
            label: 'Ambiente de la cueva'
        },

        uiVolume: {
            label: 'Interfaz'
        },

        muted: {
            label: 'Silenciar todo (N)'
        },

        musicEnabled: {
            label: 'Música de fondo'
        },

        dynamicMusic: {
            label: 'Música dinámica',
            description:
                'Cambia la música según el peligro durante la partida.'
        },

        menuMusicEnabled: {
            label: 'Música del menú',
            description:
                'Reproduce música ambiental en el menú principal.'
        },

        menuMusicVolume: {
            label: 'Volumen de música del menú'
        },

        menuSfxEnabled: {
            label: 'Sonidos del menú',
            description:
                'Reproduce efectos sonoros al navegar por la interfaz del menú principal.'
        },

        menuSfxVolume: {
            label: 'Volumen de sonidos del menú'
        },

        caveReverb: {
            label: 'Eco de la cueva',
            description:
                'Reverberación natural de los efectos y el ambiente.'
        },

        spatialAudio: {
            label: 'Sonido estéreo posicional',
            description:
                'Distribuye los sonidos según su posición en el mundo.'
        },

        backgroundAudio: {
            label: 'Sonar en segundo plano',
            description:
                'Mantiene el audio cuando la ventana pierde el foco.'
        },

        maxVoices: {
            label: 'Sonidos simultáneos',
            description:
                'Cantidad máxima de sonidos simultáneos.'
        }
    },


    // ==================================================
    // EFFECTS
    // ==================================================

    effects: {

        vfx: {
            label: 'Animaciones de efectos (pixelfx)',
            description:
                'Explosiones, chispas, salpicaduras y otros efectos.'
        },

        hitStop: {
            label: 'Hit-stop',
            description:
                'Pausa breve para dar sensación de impacto.'
        },

        screenShake: {
            label: 'Temblor de pantalla'
        },

        damageVignette: {
            label: 'Viñeta roja al recibir daño'
        }
    },


    // ==================================================
    // SELECT OPTIONS
    // ==================================================

    options: {

        background: {
            auto: 'Automático',
            video: 'Animado',
            static: 'Estático'
        },

        fps: {
            vsync: 'V-Sync (frecuencia del monitor)',
            unlimited: 'Sin límite (sin V-Sync)'
        },

        preset: {
            minimo: 'Mínimo · sin límite de FPS',
            bajo: 'Bajo · gráficos integrados',
            medio: 'Medio',
            alto: 'Alto',
            ultra: 'Ultra',
            personalizado: 'Personalizado'
        },

        dpr: {
            low: '1x (recomendado en integradas)',
            medium: '1.5x',
            high: '2x (pantallas retina)'
        },

        upscaler: {
            temporal: 'FSR temporal · estilo FSR 2/3',
            fsr: 'FSR 1 · espacial + nitidez (CAS)',
            nearest: 'Píxel perfecto (vecino más cercano)',
            fsr4: 'FSR 4.1 · requiere RDNA 4 y app nativa',
            dlss: 'DLSS · requiere app nativa y GPU NVIDIA'
        },

        rayQuality: {
            low: 'Baja (10 pasos)',
            medium: 'Media (18 pasos)',
            high: 'Alta (32 pasos)'
        },

        liquidQuality: {
            low: 'Baja (filtro a 50%)',
            medium: 'Media (filtro a 75%)',
            high: 'Alta (filtro completo)'
        },

        chunkMargin: {
            low: '1 (menos memoria y CPU)',
            medium: '2 (recomendado)',
            high: '3 (mayor distancia de carga)'
        },

        iterations: {
            auto: 'Automática (recomendada)',
            one: '1 subpaso (más rápido)',
            two: '2 subpasos',
            three: '3 subpasos',
            four: '4 subpasos (más estable)'
        },

        particleZone: {
            zero: '0 (solo lo visible)',
            one: '1 (recomendado)',
            two: '2 (simula más lejos)'
        },

        voices: {
            low: '16 (equipos modestos)',
            medium: '24',
            recommended: '32 (recomendado)',
            high: '48'
        }
    },


    // ==================================================
    // CONTROLS
    // ==================================================

    controls: {

        movement: {
            keys: 'W A S D / flechas',
            description: 'Moverse · W / espacio: propulsor'
        },

        shoot: {
            keys: 'Click izquierdo',
            description: 'Disparar arma'
        },

        switchWeapon: {
            keys: 'X',
            description: 'Cambiar arma'
        },

        shootElement: {
            keys: 'Click derecho',
            description: 'Disparar elemento seleccionado'
        },

        scroll: {
            keys: 'Rueda',
            description: 'Modificar caudal, potencia y dispersión'
        },

        abilities: {
            keys: '1 – 0 · Q / E',
            description: 'Elegir habilidad'
        },

        saveAbility: {
            keys: 'Shift + número',
            description: 'Guardar habilidad en esa tecla'
        },

        tools: {
            keys: 'Tab',
            description: 'Abrir o cerrar inventario'
        },

        zoom: {
            keys: '+ / − · Ctrl + rueda',
            description: 'Zoom de cámara'
        },

        mute: {
            keys: 'N',
            description: 'Silenciar'
        },

        fullscreen: {
            keys: 'F / F11',
            description: 'Pantalla completa. Con F11 podés pausar sin salir del modo pantalla completa.'
        },

        benchmark: {
            keys: 'F10',
            description: 'Monitor de rendimiento (benchmark)'
        },

        pause: {
            keys: 'Esc',
            description: 'Cerrar inventario o abrir menú de pausa'
        },

        cinematic: {
            keys: 'F8',
            description: 'Modo cinematográfico'
        },

        debug: {
            keys: 'F9',
            description: 'Panel de depuración'
        },

        grid: {
            keys: 'G',
            description: 'Mostrar grilla de celdas'
        },

        chunks: {
            keys: 'C',
            description: 'Mostrar límites de chunks'
        },

        meshing: {
            keys: 'M',
            description: 'Alternar Greedy Meshing'
        },
    }
};