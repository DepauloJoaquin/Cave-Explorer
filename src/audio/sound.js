// =====================================================================
// SONIDO Y MÚSICA
// =====================================================================
// Dos fuentes de sonido, con el mismo nombre para el resto del juego:
//
//   1. ARCHIVOS (src/assets/sfx/<nombre>.wav, generados con Soundza y
//      procesados con tools/process-audio.mjs; ver SONIDOS.md).
//      Variantes: <nombre>-2.wav, <nombre>-3.wav... (una al azar).
//   2. SINTETIZADOS con WebAudio (osciladores + ruido filtrado): las
//      recetas de abajo. Suenan mientras el archivo carga o si no existe.
//
//   sound.play('nombre', { x, y, volume, pitch })
//   sound.loop('nombre', nivel)      sonidos continuos (0 = apagado)
//   sound.setThreat(0..1)            peligro cerca -> música de combate
//   sound.update(dt)                 música (llamar ~10 veces por segundo)
//
// x, y (opcionales) = posición en el mundo. El volumen baja con la
// distancia al oyente (el jugador) y se panea izquierda/derecha.
//
// Buses (cada uno con su volumen en el menú de pausa -> Sonido):
//   efectos   disparos, criaturas, jugador        (mudo en pausa)
//   ambiente  viento de la cueva, gotas, antorchas (mudo en pausa)
//   interfaz  botones y menú                       (suena en pausa)
//   música    exploración / combate               (en pausa se oye
//             apagada, como detrás de una pared)
//
// RENDIMIENTO
//   - Los WAV se descargan al abrir la página y se leen directo (sin
//     decodeAudioData ni re-muestreo): listos en el primer click.
//   - Tope de voces simultáneas con prioridades (lo menos importante,
//     pasos y gotas, se descarta primero) y tope por sonido.
//   - Cada sonido tiene un "cooldown" para que lo que se dispara muchas
//     veces por segundo (chorro, cortador) no se amontone.
//   - Con la ventana en segundo plano el audio se suspende (opción).
//
// Los navegadores no dejan sonar audio hasta que el usuario toca la
// página: el contexto se crea/reanuda en el primer click o tecla.
// =====================================================================

const MAX_HEAR_DISTANCE = 900;

// Archivos: Vite junta todos los de cada carpeta con su URL
const SFX_URLS = import.meta.glob('../assets/sfx/*.{mp3,ogg,wav,webm}', {
    query: '?url',
    import: 'default',
    eager: true
});
const MUSIC_URLS = import.meta.glob('../assets/music/*.{mp3,ogg,wav,webm}', {
    query: '?url',
    import: 'default',
    eager: true
});

// nombre -> [urls de sus variantes]
function groupFiles(urls, keepVariants) {
    const out = {};
    for (const [path, url] of Object.entries(urls)) {
        const file = path.slice(path.lastIndexOf('/') + 1);
        const match = /^(.+?)(?:-(\d+))?\.(mp3|ogg|wav|webm)$/.exec(file);
        if (!match) continue;
        const name = keepVariants ? file.replace(/\.\w+$/, '') : match[1];
        (out[name] ??= []).push(url);
    }
    return out;
}
const SAMPLE_FILES = groupFiles(SFX_URLS, false);
// La música no se agrupa: music_explore y music_explore-2 son temas distintos
const MUSIC_FILES = groupFiles(MUSIC_URLS, true);

// ---------------------------------------------------------------------
// MEZCLA Y REGLAS DE CADA SONIDO
// ---------------------------------------------------------------------
// gain      volumen del archivo (todos vienen igualados a la misma
//           sonoridad; esto es la mezcla)
// cd        segundos mínimos entre dos disparos del mismo sonido
// voices    máximo sonando a la vez de este sonido
// prio      0 = descartable (pasos, gotas), 1 = normal, 2 = importante
// bus       'sfx' (por defecto), 'ambient', 'ui' o 'music'
const SOUND_META = {
    // Arma
    shoot_liquid: { gain: 0.5, cd: 0.16, voices: 3 },
    shoot_lava: { gain: 0.55, cd: 0.16, voices: 3 },
    shoot_acid: { gain: 0.45, cd: 0.16, voices: 3 },
    shoot_powder: { gain: 0.45, cd: 0.15, voices: 3 },
    shoot_gas: { gain: 0.45, cd: 0.18, voices: 3 },
    shoot_solid: { gain: 0.7, cd: 0.1, voices: 4 },
    shoot_grenade: { gain: 0.8, cd: 0.12, voices: 3, prio: 2 },
    cutter_shot: { gain: 0.32, cd: 0.1, voices: 3 },
    laser_heavy: { gain: 0.45, cd: 0.1, voices: 3 },
    shotgun_blast: { gain: 1, cd: 0.1, voices: 3, prio: 2 },
    shotgun_pump: { gain: 0.7, cd: 0.2, voices: 2, prio: 2 },
    shell_drop: { gain: 0.35, cd: 0.15, voices: 2, prio: 0 },
    // Armas del click izquierdo (archivos de la carpeta sonds/)
    //   start   segundo del archivo donde empieza (salta el silencio)
    //   length  cuánto suena (s); fade = fundido final (s)
    // voices alcanza para tirar seguido: el estampido dura ~2 s y antes,
    // con 2 voces, el 3er tiro rápido se descartaba (sonaba mudo)
    gun_shotgun: { gain: 1, cd: 0.1, voices: 4, prio: 2, length: 2, fade: 0.6 },
    gun_pump: { gain: 0.85, cd: 0.2, voices: 3, prio: 2, start: 0.18, length: 0.55, fade: 0.08 },
    // El AR15 trae una cola larga: se corta para que la ráfaga no se empaste
    gun_ar15: { gain: 0.55, cd: 0.07, voices: 5, prio: 2, start: 0.585, length: 0.42, fade: 0.2 },
    pellet_hit: { gain: 0.5, cd: 0.035, voices: 4, prio: 0 },
    beam_zap: { gain: 0.5, cd: 0.15, voices: 2 },
    impact_solid: { gain: 0.6, cd: 0.05, voices: 4, prio: 0 },
    explosion: { gain: 1, cd: 0.06, voices: 4, prio: 2 },
    dig: { gain: 0.5, cd: 0.13, voices: 4, prio: 0 },
    // Rotura por material (weapon.js -> BREAK_SOUND). La roca usa "dig"
    break_glass: { gain: 0.55, cd: 0.09, voices: 3 },
    break_crystal: { gain: 0.5, cd: 0.09, voices: 3 },
    break_ice: { gain: 0.55, cd: 0.09, voices: 3 },
    break_wood: { gain: 0.6, cd: 0.09, voices: 3 },
    break_metal: { gain: 0.45, cd: 0.07, voices: 3 },
    break_obsidian: { gain: 0.55, cd: 0.09, voices: 3 },
    select: { gain: 0.55, cd: 0.04, voices: 2, prio: 2 },

    // Mundo
    sizzle: { gain: 0.5, cd: 0.25, voices: 3 },
    // Ambiente: sucesos lejanos de la cueva (ver AMBIENT_EVENTS)
    amb_rockfall: { gain: 0.5, cd: 4, voices: 1, prio: 0, bus: 'ambient' },
    amb_rumble: { gain: 0.6, cd: 6, voices: 1, prio: 0, bus: 'ambient' },
    amb_creak: { gain: 0.45, cd: 4, voices: 1, prio: 0, bus: 'ambient' },
    amb_creature: { gain: 0.32, cd: 8, voices: 1, prio: 0, bus: 'ambient' },
    amb_pebbles: { gain: 0.45, cd: 3, voices: 1, prio: 0, bus: 'ambient' },
    amb_trickle: { gain: 0.4, cd: 5, voices: 1, prio: 0, bus: 'ambient' },
    drip: { gain: 0.35, cd: 0.2, voices: 3, prio: 0, bus: 'ambient' },
    step: { gain: 0.32, cd: 0.12, voices: 2, prio: 0 },
    land: { gain: 0.7, cd: 0.2, voices: 2 },

    // Jugador
    player_hurt: { gain: 0.85, cd: 0.25, voices: 2, prio: 2 },
    low_health: { gain: 0.6, cd: 0.8, voices: 1, prio: 2 },
    player_death: { gain: 0.9, cd: 1, voices: 1, prio: 2 },
    respawn: { gain: 0.75, cd: 1, voices: 1, prio: 2 },
    pickup_big: { gain: 0.8, cd: 0.2, voices: 2, prio: 2 },
    pickup_small: { gain: 0.7, cd: 0.2, voices: 2, prio: 2 },
    game_over: { gain: 0.85, cd: 2, voices: 1, prio: 2, bus: 'music' },

    // Criaturas
    enemy_spawn: { gain: 0.7, cd: 0.4, voices: 2 },
    enemy_growl: { gain: 0.55, cd: 0.6, voices: 2, prio: 0 },
    enemy_spit: { gain: 0.65, cd: 0.1, voices: 3 },
    spit_splat: { gain: 0.55, cd: 0.06, voices: 3 },
    enemy_hurt: { gain: 0.6, cd: 0.18, voices: 3 },
    enemy_screech: { gain: 0.6, cd: 0.5, voices: 2 },
    enemy_death: { gain: 0.75, cd: 0.1, voices: 3, prio: 2 },
    enemy_bite: { gain: 0.8, cd: 0.3, voices: 2, prio: 2 },

    // Reacciones de las criaturas
    react_wet: { gain: 0.5, cd: 0.35, voices: 2 },
    react_burn: { gain: 0.5, cd: 0.35, voices: 2 },
    react_freeze: { gain: 0.55, cd: 0.4, voices: 2 },
    react_corrode: { gain: 0.5, cd: 0.35, voices: 2 },
    react_sticky: { gain: 0.5, cd: 0.4, voices: 2 },
    react_blind: { gain: 0.5, cd: 0.4, voices: 2 },
    react_float: { gain: 0.5, cd: 0.5, voices: 2 },
    react_hit: { gain: 0.55, cd: 0.1, voices: 3 },

    // Interfaz
    ui_hover: { gain: 0.3, cd: 0.035, voices: 2, bus: 'ui' },
    ui_click: { gain: 0.75, cd: 0.04, voices: 3, bus: 'ui' },
    ui_tab: { gain: 0.7, cd: 0.05, voices: 2, bus: 'ui' },
    ui_toggle_on: { gain: 0.8, cd: 0.05, voices: 2, bus: 'ui' },
    ui_toggle_off: { gain: 0.8, cd: 0.05, voices: 2, bus: 'ui' },
    ui_slider: { gain: 0.35, cd: 0.045, voices: 2, bus: 'ui' },
    ui_select: { gain: 0.75, cd: 0.05, voices: 2, bus: 'ui' },
    ui_open: { gain: 0.75, cd: 0.15, voices: 1, bus: 'ui' },
    ui_close: { gain: 0.75, cd: 0.15, voices: 1, bus: 'ui' },
    ui_back: { gain: 0.8, cd: 0.1, voices: 2, bus: 'ui' },
    ui_zoom: { gain: 0.5, cd: 0.04, voices: 2, bus: 'ui' },
    ui_save: { gain: 0.8, cd: 0.1, voices: 2, bus: 'ui' },
    ui_panel: { gain: 0.65, cd: 0.1, voices: 2, bus: 'ui' }
};
const DEFAULT_META = { gain: 0.7, cd: 0.03, voices: 4, prio: 1, bus: 'sfx' };

// Volumen de los sonidos continuos hechos con archivos y su bus
const LOOP_META = {
    jetpack: { gain: 0.45 },
    cutter: { gain: 0.4 },
    beam_heat: { gain: 0.45 },
    beam_cold: { gain: 0.4 },
    beam_erase: { gain: 0.38 },
    stream: { gain: 0.38 },
    torch: { gain: 0.5, bus: 'ambient' },
    lava_near: { gain: 0.6, bus: 'ambient' }
};

// Ambiente en capas (todas en loop, en el bus de ambiente):
//   ambient_cave  tono de la cueva (grave, casi quieto)
//   ambient_wind  viento hueco por los túneles: sube y baja en ráfagas
const AMBIENT_LAYERS = {
    ambient_cave: { gain: 0.8 },
    ambient_wind: { gain: 0.42, gusts: true }
};

// Sucesos lejanos que pasan cada tanto a izquierda o derecha, apagados
// por la distancia (filtro) y con eco: la cueva se siente viva y enorme
const AMBIENT_EVENTS = [
    { name: 'amb_pebbles', weight: 3 },
    { name: 'amb_rockfall', weight: 2 },
    { name: 'amb_creak', weight: 2 },
    { name: 'amb_trickle', weight: 2 },
    { name: 'amb_rumble', weight: 1.5 },
    { name: 'amb_creature', weight: 1 }
];
const AMBIENT_EVENT_GAP = [7, 18]; // segundos entre sucesos (mín, máx)

// Música: temas de exploración (se alternan) y de combate
const MUSIC = {
    explore: Object.keys(MUSIC_FILES).filter((n) => n.startsWith('music_explore')).sort(),
    combat: Object.keys(MUSIC_FILES).filter((n) => n.startsWith('music_combat')).sort(),
    gain: 0.65,
    loopsPerTrack: 2,     // vueltas de un tema de exploración antes de pasar al otro
    combatEnter: 1,       // segundos de peligro antes de pasar a combate
    combatHold: 7,        // segundos sin peligro antes de volver a explorar
    fadeToCombat: 1.2,
    fadeToExplore: 4,
    fadeTrack: 5          // fundido entre temas de exploración
};

// ---------------------------------------------------------------------
// LECTURA DE WAV (más rápido que decodeAudioData y sin re-muestrear:
// el AudioBuffer se crea con la frecuencia del archivo)
// ---------------------------------------------------------------------

function parseWav(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    if (view.byteLength < 44 || view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) return null;
    let pos = 12;
    let fmt = null;
    let dataPos = -1;
    let dataLen = 0;
    while (pos + 8 <= view.byteLength) {
        const id = view.getUint32(pos, false);
        const size = view.getUint32(pos + 4, true);
        if (id === 0x666d7420) { // 'fmt '
            fmt = {
                format: view.getUint16(pos + 8, true),
                channels: view.getUint16(pos + 10, true),
                rate: view.getUint32(pos + 12, true),
                bits: view.getUint16(pos + 22, true)
            };
        } else if (id === 0x64617461) { // 'data'
            dataPos = pos + 8;
            dataLen = Math.min(size, view.byteLength - dataPos);
            break;
        }
        pos += 8 + size + (size & 1);
    }
    // Solo PCM de 16 bits (lo que genera tools/process-audio.mjs)
    if (!fmt || dataPos < 0 || fmt.format !== 1 || fmt.bits !== 16) return null;

    const ch = fmt.channels;
    const frames = Math.floor(dataLen / (2 * ch));
    const pcm = new Int16Array(arrayBuffer, dataPos, frames * ch);
    const channels = [];
    for (let c = 0; c < ch; c++) {
        const out = new Float32Array(frames);
        for (let i = 0, j = c; i < frames; i++, j += ch) out[i] = pcm[j] / 32768;
        channels.push(out);
    }
    return { rate: fmt.rate, channels };
}

// Descargar un archivo como ArrayBuffer (empieza al abrir la página)
function prefetch(url) {
    return fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
}

class SoundSystem {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.muted = false;
        this.volume = 0.7;
        this.sfxVolume = 1;
        this.ambientVolume = 1;
        this.uiVolume = 0.8;
        this.musicVolume = 0.6;
        this.musicEnabled = true;
        this.dynamicMusic = true;
        this.spatial = true;
        this.backgroundAudio = false;
        this.maxVoices = 32;
        this.reverbOn = true;
        this.ambientLoops = new Map(); // capas del ambiente sonando

        this.sfx = null;
        this.ambientBus = null;
        this.uiBus = null;
        this.musicBus = null;
        this.paused = false;
        this.listenerX = 0;
        this.listenerY = 0;
        this.lastPlayed = new Map();
        this.noiseBuffer = null;
        this.loops = new Map();

        // Archivos decodificados: nombre -> [AudioBuffer]
        this.samples = new Map();
        this.parseQueue = [];
        this.parseScheduled = false;
        this.voices = 0;
        this.voicesByName = new Map();

        // Música
        this.threat = 0;
        this.music = {
            mode: 'explore',       // 'explore' | 'combat' | 'silent'
            current: null,         // { name, src, gain, started, duration }
            exploreIndex: 0,
            calmTime: 0,
            buffers: new Map()
        };

        // Descargar ya todo (efectos primero, después la música)
        this.raw = new Map();
        for (const [name, urls] of Object.entries(SAMPLE_FILES)) {
            this.raw.set(name, Promise.all(urls.map(prefetch)));
        }
        this.rawMusic = new Map();
        for (const [name, urls] of Object.entries(MUSIC_FILES)) {
            this.rawMusic.set(name, prefetch(urls[0]));
        }

        const unlock = () => this.unlock();
        window.addEventListener('pointerdown', unlock);
        window.addEventListener('keydown', unlock);
        window.addEventListener('touchstart', unlock, { passive: true });

        // Ventana en segundo plano: suspender el audio (no gasta CPU)
        const visibility = () => this.applyFocus();
        document.addEventListener('visibilitychange', visibility);
        window.addEventListener('blur', visibility);
        window.addEventListener('focus', visibility);
    }

    unlock() {
        if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            this.ctx = new AC({ latencyHint: 'interactive' });

            // Compresor final: evita que muchos sonidos juntos distorsionen
            const comp = this.ctx.createDynamicsCompressor();
            comp.threshold.value = -14;
            comp.knee.value = 8;
            comp.ratio.value = 5;
            comp.attack.value = 0.004;
            comp.release.value = 0.22;
            comp.connect(this.ctx.destination);

            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : this.volume;
            this.master.connect(comp);

            // Efectos y ambiente (mudos en pausa)
            this.sfx = this.ctx.createGain();
            this.sfx.gain.value = this.paused ? 0 : this.sfxVolume;
            this.sfx.connect(this.master);
            this.ambientBus = this.ctx.createGain();
            this.ambientBus.gain.value = this.paused ? 0 : this.ambientVolume;
            this.ambientBus.connect(this.master);

            // Interfaz: botones, menú (suena también en pausa)
            this.uiBus = this.ctx.createGain();
            this.uiBus.gain.value = this.uiVolume;
            this.uiBus.connect(this.master);

            // Música: volumen -> filtro (se cierra en pausa) -> master
            this.musicFilter = this.ctx.createBiquadFilter();
            this.musicFilter.type = 'lowpass';
            this.musicFilter.frequency.value = this.paused ? 650 : 20000;
            this.musicFilter.Q.value = 0.5;
            this.musicFilter.connect(this.master);
            this.musicBus = this.ctx.createGain();
            this.musicBus.gain.value = this.musicLevel();
            this.musicBus.connect(this.musicFilter);

            this.setupReverb();
            this.noiseBuffer = this.makeNoise(2);
            this.loadSamples();
            this.loadMusic();
            this.startAmbient();
        }

        // El usuario acaba de tocar la página: está mirando
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    }

    // Ventana oculta o sin foco: suspender (salvo la opción "sonar en
    // segundo plano"); al volver, reanudar
    applyFocus() {
        if (!this.ctx) return;
        const away = document.hidden || !document.hasFocus();
        if (away && !this.backgroundAudio) {
            if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
        } else if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
    }

    // Pasar los archivos descargados a AudioBuffers.
    // RENDIMIENTO: leerlos todos juntos en el hilo principal trababa el
    // juego ~75 ms en el primer click. Ahora:
    //   - los grandes (música, ambiente) los decodifica el navegador en
    //     otro hilo (decodeAudioData)
    //   - los chicos se leen en una cola, de a pocos por vez, sin pasar
    //     de ~3 ms seguidos (el juego no se entera)
    toBuffer(data) {
        if (!data) return Promise.resolve(null);
        if (data.byteLength > 300_000) {
            return this.ctx.decodeAudioData(data).catch(() => null);
        }
        return new Promise((resolve) => {
            this.parseQueue.push({ data, resolve });
            this.pumpParseQueue();
        });
    }

    pumpParseQueue() {
        if (this.parseScheduled) return;
        this.parseScheduled = true;
        setTimeout(() => {
            this.parseScheduled = false;
            const start = performance.now();
            while (this.parseQueue.length && performance.now() - start < 3) {
                const { data, resolve } = this.parseQueue.shift();
                const wav = parseWav(data);
                if (wav) {
                    const buffer = this.ctx.createBuffer(wav.channels.length, wav.channels[0].length, wav.rate);
                    wav.channels.forEach((c, k) => buffer.copyToChannel(c, k));
                    resolve(buffer);
                } else {
                    // Otros formatos (mp3, ogg...): decodificar con el navegador
                    this.ctx.decodeAudioData(data).then(resolve, () => resolve(null));
                }
            }
            if (this.parseQueue.length) this.pumpParseQueue();
        }, 0);
    }

    loadSamples() {
        for (const [name, pending] of this.raw) {
            pending
                .then((datas) => Promise.all(datas.map((d) => this.toBuffer(d))))
                .then((buffers) => {
                    const ok = buffers.filter(Boolean);
                    if (ok.length === 0) return;
                    this.samples.set(name, ok);
                    // Un sonido continuo sintetizado se rehace con el archivo
                    const loop = this.loops.get(name);
                    if (loop && loop.synth) {
                        loop.stop?.();
                        this.loops.delete(name);
                    }
                    if (AMBIENT_LAYERS[name]) this.startAmbientSample(name);
                });
        }
        this.raw.clear();
    }

    loadMusic() {
        for (const [name, pending] of this.rawMusic) {
            pending
                .then((data) => this.toBuffer(data))
                .then((buffer) => {
                    if (!buffer) return;
                    this.music.buffers.set(name, buffer);
                    // Si todavía no suena nada, arrancar ya
                    if (!this.music.current) this.updateMusic(0);
                });
        }
        this.rawMusic.clear();
    }

    hasSample(name) {
        return this.samples.has(name);
    }

    // Menú de pausa: efectos y ambiente se silencian (los sonidos
    // continuos quedan donde estaban); la interfaz sigue sonando y la
    // música se oye apagada
    pause() {
        this.paused = true;
        this.applyBusGains(0.06);
    }

    resume() {
        this.paused = false;
        this.applyBusGains(0.08);
    }

    musicLevel() {
        return this.musicEnabled ? this.musicVolume * MUSIC.gain * (this.paused ? 0.55 : 1) : 0;
    }

    applyBusGains(time = 0.05) {
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, time);
        this.sfx.gain.setTargetAtTime(this.paused ? 0 : this.sfxVolume, t, time);
        this.ambientBus.gain.setTargetAtTime(this.paused ? 0 : this.ambientVolume, t, time);
        this.uiBus.gain.setTargetAtTime(this.uiVolume, t, time);
        this.musicBus.gain.setTargetAtTime(this.musicLevel(), t, time * 2);
        this.musicFilter.frequency.setTargetAtTime(this.paused ? 650 : 20000, t, 0.12);
    }

    get ready() {
        return this.ctx !== null && this.ctx.state === 'running';
    }

    setMuted(muted) {
        if (muted === this.muted) return;
        this.muted = muted;
        if (this.master) {
            // Al silenciar se espera un instante: así se oye el "click"
            // del botón o de la tecla N antes de que se corte
            const t = this.ctx.currentTime + (muted ? 0.12 : 0);
            this.master.gain.cancelScheduledValues(this.ctx.currentTime);
            this.master.gain.setValueAtTime(this.master.gain.value, this.ctx.currentTime);
            this.master.gain.setTargetAtTime(muted ? 0 : this.volume, t, 0.04);
        }
    }

    // Volúmenes de 0 a 1 y opciones (menú de pausa -> Sonido)
    setVolumes({ master, sfx, ambient, ui, music }) {
        if (master !== undefined) this.volume = master;
        if (sfx !== undefined) this.sfxVolume = sfx;
        if (ambient !== undefined) this.ambientVolume = ambient;
        if (ui !== undefined) this.uiVolume = ui;
        if (music !== undefined) this.musicVolume = music;
        this.applyBusGains();
    }

    setOptions({ musicEnabled, dynamicMusic, spatial, backgroundAudio, maxVoices, reverb }) {
        if (reverb !== undefined) this.reverbOn = reverb;
        if (musicEnabled !== undefined && musicEnabled !== this.musicEnabled) {
            this.musicEnabled = musicEnabled;
            // Apagada: se cortan los temas (no gastan nada)
            if (!musicEnabled) this.stopMusic(1);
            else this.updateMusic(0);
        }
        if (dynamicMusic !== undefined) this.dynamicMusic = dynamicMusic;
        if (spatial !== undefined) this.spatial = spatial;
        if (maxVoices !== undefined) this.maxVoices = maxVoices;
        if (backgroundAudio !== undefined && backgroundAudio !== this.backgroundAudio) {
            this.backgroundAudio = backgroundAudio;
            this.applyFocus();
        }
        this.applyBusGains();
    }

    toggleMute() {
        this.setMuted(!this.muted);
        return this.muted;
    }

    setListener(x, y) {
        this.listenerX = x;
        this.listenerY = y;
    }

    makeNoise(seconds) {
        const ctx = this.ctx;
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        return buffer;
    }

    busFor(name) {
        if (name === 'ui') return this.uiBus;
        if (name === 'ambient') return this.ambientBus;
        if (name === 'music') return this.musicBus;
        return this.sfx;
    }

    // -----------------------------------------------------------------
    // Piezas básicas
    // -----------------------------------------------------------------

    // Salida con volumen y paneo según la posición en el mundo
    output(opts) {
        const ctx = this.ctx;
        let gain = opts.volume ?? 1;
        let pan = 0;

        if (opts.x !== undefined) {
            const dx = opts.x - this.listenerX;
            const dy = opts.y - this.listenerY;
            const d = Math.hypot(dx, dy);
            if (d > MAX_HEAR_DISTANCE) return null;
            const f = 1 - d / MAX_HEAR_DISTANCE;
            gain *= f * f;
            if (this.spatial) pan = Math.max(-0.85, Math.min(0.85, dx / 450));
        }

        // Paneo fijo (sucesos lejanos del ambiente)
        if (opts.pan !== undefined && this.spatial) pan = opts.pan;

        if (gain < 0.01) return null;

        const g = ctx.createGain();
        g.gain.value = gain;
        let out = g;
        g.extra = [];

        // Lugar cerrado (room 0..1): el estampido se oye más apagado y
        // retumba en las paredes (reverb corta de habitación, abajo)
        const room = Math.max(0, Math.min(1, opts.room ?? 0));
        if (room > 0) {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = 16000 - room * 10500;
            f.Q.value = 0.9;
            out.connect(f);
            out = f;
            g.extra.push(f);
        }

        // Lejanía: se pierden los agudos
        if (opts.lowpass) {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = opts.lowpass;
            out.connect(f);
            out = f;
            g.extra.push(f);
        }

        if (pan !== 0 && ctx.createStereoPanner) {
            const p = ctx.createStereoPanner();
            p.pan.value = pan;
            out.connect(p);
            out = p;
            g.extra.push(p);
        }

        const bus = opts.bus ?? this.sfx;
        out.connect(bus);

        // Eco de la cueva: los efectos y el ambiente mandan una parte a la
        // reverberación (la interfaz y la música no)
        if (this.reverbOn && this.reverbSend && (bus === this.sfx || bus === this.ambientBus)) {
            const send = ctx.createGain();
            send.gain.value = (opts.reverb ?? (bus === this.ambientBus ? 0.5 : 0.22)) * (1 - room * 0.6);
            out.connect(send);
            send.connect(bus === this.ambientBus ? this.reverbAmbient : this.reverbSend);
            g.extra.push(send);
        }

        // Retumbe de habitación cerrada
        if (room > 0 && this.reverbOn && this.roomReverb && bus === this.sfx) {
            const send = ctx.createGain();
            send.gain.value = room * 0.95;
            out.connect(send);
            send.connect(this.roomReverb);
            g.extra.push(send);
        }

        return g;
    }

    // Soltar todos los nodos de una salida (al terminar el sonido)
    release(dest) {
        dest.disconnect();
        for (const node of dest.extra ?? []) node.disconnect();
    }

    // Eco de cueva: una respuesta al impulso sintetizada (ruido que se
    // apaga en ~2 s, cada vez más oscuro, con ecos tempranos de paredes).
    // Los efectos la atraviesan con su volumen, y el resultado respeta el
    // volumen de cada bus (y se silencia en pausa con ellos).
    setupReverb() {
        const ctx = this.ctx;
        const seconds = 2.2;
        const n = Math.floor(ctx.sampleRate * seconds);
        const ir = ctx.createBuffer(2, n, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
            const d = ir.getChannelData(c);
            let lp = 0;
            for (let i = 0; i < n; i++) {
                const t = i / ctx.sampleRate;
                // Más oscuro a medida que se apaga (la roca absorbe agudos)
                const k = 0.55 + 0.4 * Math.min(1, t / 1.2);
                lp = lp * k + (Math.random() * 2 - 1) * (1 - k);
                d[i] = lp * Math.exp(-t * 3.1) * 2.2;
            }
            // Ecos tempranos (paredes cercanas), distintos en cada oído
            for (const [ms, amp] of [[23, 0.5], [41, 0.35], [67, 0.28], [97, 0.2], [131, 0.14]]) {
                const at = Math.floor(ctx.sampleRate * (ms + c * 7) / 1000);
                if (at < n) d[at] += amp * (c ? -1 : 1);
            }
        }
        // Una reverb para los efectos (vuelve al bus de efectos) y otra
        // para el ambiente (vuelve al de ambiente): cada una sigue su volumen
        const make = (bus) => {
            const conv = ctx.createConvolver();
            conv.buffer = ir;
            conv.normalize = true;
            const level = ctx.createGain();
            level.gain.value = 0.55;
            conv.connect(level);
            level.connect(bus);
            return conv;
        };
        this.reverbSend = make(this.sfx);
        this.reverbAmbient = make(this.ambientBus);

        // Habitación cerrada: cola corta (~0.9 s), oscura y con muchos
        // rebotes tempranos muy seguidos (paredes cerca por todos lados)
        const rn = Math.floor(ctx.sampleRate * 0.9);
        const room = ctx.createBuffer(2, rn, ctx.sampleRate);
        for (let c = 0; c < 2; c++) {
            const d = room.getChannelData(c);
            let lp = 0;
            for (let i = 0; i < rn; i++) {
                const t = i / ctx.sampleRate;
                lp = lp * 0.82 + (Math.random() * 2 - 1) * 0.18;
                d[i] = lp * Math.exp(-t * 5.5) * 3;
            }
            for (const [ms, amp] of [[4, 0.8], [8, 0.65], [12, 0.55], [17, 0.45], [23, 0.4], [30, 0.32], [38, 0.25], [47, 0.2], [58, 0.15]]) {
                const at = Math.floor(ctx.sampleRate * (ms + c * 3) / 1000);
                if (at < rn) d[at] += amp * (((ms + c) & 1) ? -1 : 1);
            }
        }
        const conv = ctx.createConvolver();
        conv.buffer = room;
        conv.normalize = true;
        const level = ctx.createGain();
        level.gain.value = 0.9;
        conv.connect(level);
        level.connect(this.sfx);
        this.roomReverb = conv;
    }

    // Envolvente: sube en `attack` s y cae a 0 en `decay` s
    env(param, t, peak, attack, decay) {
        param.setValueAtTime(0.0001, t);
        param.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
        param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    }

    noise(dest, t, { type = 'bandpass', freq = 1000, q = 1, freqEnd, gain = 1, attack = 0.005, decay = 0.2, rate = 1 }) {
        const ctx = this.ctx;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.playbackRate.value = rate;
        const filter = ctx.createBiquadFilter();
        filter.type = type;
        filter.frequency.setValueAtTime(freq, t);
        if (freqEnd) filter.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
        filter.Q.value = q;
        const g = ctx.createGain();
        this.env(g.gain, t, gain, attack, decay);
        src.connect(filter);
        filter.connect(g);
        g.connect(dest);
        src.start(t, Math.random() * 1.5);
        src.stop(t + attack + decay + 0.05);
    }

    tone(dest, t, { type = 'sine', freq = 440, freqEnd, gain = 1, attack = 0.005, decay = 0.2, detune = 0, vibrato = 0, vibratoRate = 8, filter }) {
        const ctx = this.ctx;
        const osc = ctx.createOscillator();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, t);
        if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + attack + decay);
        osc.detune.value = detune;

        if (vibrato) {
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.value = vibratoRate;
            lfoGain.gain.value = vibrato;
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);
            lfo.start(t);
            lfo.stop(t + attack + decay + 0.05);
        }

        const g = ctx.createGain();
        this.env(g.gain, t, gain, attack, decay);

        if (filter) {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.value = filter;
            osc.connect(f);
            f.connect(g);
        } else {
            osc.connect(g);
        }

        g.connect(dest);
        osc.start(t);
        osc.stop(t + attack + decay + 0.05);
    }

    // -----------------------------------------------------------------
    // Reproducir un sonido por nombre
    // -----------------------------------------------------------------

    play(name, opts = {}) {
        if (!this.ready || this.muted) return;

        const recipe = RECIPES[name];
        const buffers = this.samples.get(name);
        if (!recipe && !buffers) return;

        const meta = SOUND_META[name] ?? DEFAULT_META;
        const now = this.ctx.currentTime;
        // "amount" (0 a 1): intensidad del evento -> volumen del archivo
        if (buffers && opts.amount !== undefined) opts = { ...opts, volume: (opts.volume ?? 1) * opts.amount };
        const key = opts.channel ? `${name}:${opts.channel}` : name;
        const last = this.lastPlayed.get(key) ?? -1;
        const cooldown = buffers ? (meta.cd ?? DEFAULT_META.cd) : (recipe?.cooldown ?? 0.03);
        if (now - last < cooldown) return;

        // Tope de voces: lo descartable se corta antes, lo importante
        // tiene un margen extra
        if (buffers) {
            const prio = meta.prio ?? 1;
            const limit = prio === 0 ? this.maxVoices * 0.7 : prio === 2 ? this.maxVoices + 8 : this.maxVoices;
            if (this.voices >= limit) return;
            if ((this.voicesByName.get(name) ?? 0) >= (meta.voices ?? DEFAULT_META.voices)) {
                // Lo importante (disparos) no se pierde: corta la cola de
                // la copia más vieja de ese mismo sonido y suena igual
                const list = prio === 2 ? this.activeByName?.get(name) : null;
                if (!list || !list.length) return;
                const old = list.shift();
                try { old.stop(); } catch { /* ya terminó */ }
            }
        }
        this.lastPlayed.set(key, now);

        // Bus: interfaz y música sin posición en el mundo
        const busName = opts.busName ?? meta.bus ?? (recipe?.ui ? 'ui' : 'sfx');
        if (busName === 'ui' || busName === 'music') {
            opts = { ...opts, bus: this.busFor(busName), x: undefined };
        } else if (!opts.bus) {
            opts = { ...opts, bus: this.busFor(busName) };
        }

        const dest = this.output(opts);
        if (!dest) return;

        const pitch = opts.pitch ?? 1;

        if (buffers) {
            this.playSample(name, buffers, dest, now + 0.005, pitch, meta);
        } else {
            recipe.play(this, dest, now + 0.005, pitch, opts);
            // Los nodos sintetizados se desconectan solos al terminar;
            // la salida se suelta después de lo que dura el sonido
            setTimeout(() => this.release(dest), 2500);
        }
    }

    // Reproducir un archivo (una variante al azar, sin repetir la última,
    // con un poco de variación de tono para que no suene siempre igual)
    playSample(name, buffers, dest, t, pitch, meta) {
        const src = this.ctx.createBufferSource();
        let index = (Math.random() * buffers.length) | 0;
        if (buffers.length > 1 && index === buffers.lastIndex) index = (index + 1) % buffers.length;
        buffers.lastIndex = index;
        src.buffer = buffers[index];
        const rate = Math.max(0.5, Math.min(2, pitch * (0.97 + Math.random() * 0.06)));
        src.playbackRate.value = rate;
        const g = this.ctx.createGain();
        const gain = meta.gain ?? DEFAULT_META.gain;
        g.gain.value = gain;
        src.connect(g);
        g.connect(dest);
        this.voices++;
        this.voicesByName.set(name, (this.voicesByName.get(name) ?? 0) + 1);
        // Copias sonando de cada sonido importante (para robarle la voz
        // a la más vieja si se llega al tope)
        const active = (meta.prio ?? 1) === 2 ? ((this.activeByName ??= new Map()).get(name) ?? []) : null;
        if (active) {
            active.push(src);
            this.activeByName.set(name, active);
        }
        src.onended = () => {
            if (active) {
                const k = active.indexOf(src);
                if (k >= 0) active.splice(k, 1);
            }
            this.voices--;
            this.voicesByName.set(name, this.voicesByName.get(name) - 1);
            // Desconectar libera los nodos enseguida (no esperar al GC)
            src.disconnect();
            g.disconnect();
            this.release(dest);
        };
        // Recorte del archivo (start / length / fade en SOUND_META)
        const offset = Math.min(meta.start ?? 0, src.buffer.duration);
        if (meta.length) {
            const len = Math.min(meta.length, src.buffer.duration - offset);
            const end = t + len / rate;
            const fade = Math.min(len, meta.fade ?? 0.05) / rate;
            g.gain.setValueAtTime(gain, end - fade);
            g.gain.linearRampToValueAtTime(0.0001, end);
            src.start(t, offset, len);
        } else {
            src.start(t, offset);
        }
    }

    // -----------------------------------------------------------------
    // Sonidos continuos (propulsor, rayos, antorchas...)
    // -----------------------------------------------------------------

    // level: 0 = apagado, 1 = máximo. Se puede llamar cada frame: solo
    // se agenda un cambio de volumen cuando el nivel cambia.
    loop(name, level, opts = {}) {
        if (!this.ready) return;

        let loop = this.loops.get(name);

        if (!loop) {
            if (level <= 0) return;
            loop = this.samples.has(name) ? sampleLoop(this, name) : LOOPS[name]?.(this);
            if (!loop) return;
            loop.lastTarget = -1;
            this.loops.set(name, loop);
        }

        const target = this.muted ? 0 : Math.max(0, level) * loop.volume;
        if (Math.abs(target - loop.lastTarget) > 0.002) {
            loop.lastTarget = target;
            loop.gain.gain.setTargetAtTime(target, this.ctx.currentTime, level > 0 ? 0.04 : 0.09);
        }
        if (loop.update) loop.update(opts);
    }

    // Capa de ambiente grabada (ambient_cave, ambient_wind). La primera
    // que llega reemplaza el viento y el zumbido sintetizados.
    startAmbientSample(name) {
        const ctx = this.ctx;
        const layer = AMBIENT_LAYERS[name];
        const buffers = this.samples.get(name);
        if (!layer || !buffers || this.ambientLoops.has(name)) return;

        const src = ctx.createBufferSource();
        src.buffer = buffers[0];
        src.loop = true;
        const g = ctx.createGain();
        g.gain.value = 0.0001;
        g.gain.setTargetAtTime(layer.gain, ctx.currentTime, 1.5);
        src.connect(g);
        let out = g;
        // El viento pasa por un filtro que se abre en las ráfagas
        let filter = null;
        if (layer.gusts) {
            filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 1400;
            g.connect(filter);
            out = filter;
        }
        out.connect(this.ambientBus);
        src.start(0, Math.random() * src.buffer.duration);
        this.ambientLoops.set(name, { src, gain: g, filter, layer, next: 0 });

        // El sintetizado se apaga del todo (deja de gastar CPU)
        const synth = this.ambientSynth;
        if (synth) {
            synth.bus.gain.setTargetAtTime(0.0001, ctx.currentTime, 1.2);
            setTimeout(() => {
                for (const node of synth.sources) node.stop();
                synth.bus.disconnect();
            }, 7000);
            this.ambientSynth = null;
        }
    }

    // Goteo y viento de la cueva
    startAmbient() {
        const ctx = this.ctx;

        // Todo lo sintetizado pasa por este volumen (para poder apagarlo
        // cuando carga el archivo ambient_cave)
        const synthBus = ctx.createGain();
        synthBus.connect(this.ambientBus);
        const sources = [];

        // Viento grave: ruido muy filtrado que "respira" lento
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 220;
        filter.Q.value = 3;
        const g = ctx.createGain();
        g.gain.value = 0.05;
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = 0.07;
        lfoGain.gain.value = 120;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        src.connect(filter);
        filter.connect(g);
        g.connect(synthBus);
        src.start();
        lfo.start();
        sources.push(src, lfo);

        // Zumbido muy bajo
        const drone = ctx.createOscillator();
        drone.type = 'sine';
        drone.frequency.value = 46;
        const dg = ctx.createGain();
        dg.gain.value = 0.025;
        drone.connect(dg);
        dg.connect(synthBus);
        drone.start();
        sources.push(drone);

        this.ambientSynth = { bus: synthBus, sources };
        for (const name of Object.keys(AMBIENT_LAYERS)) {
            if (this.samples.has(name)) this.startAmbientSample(name);
        }

        // Gotas que caen cada tanto, a izquierda o derecha
        const drip = () => {
            if (!this.muted && this.ready && !this.paused) {
                const x = this.listenerX + (Math.random() - 0.5) * 900;
                const y = this.listenerY + (Math.random() - 0.5) * 300;
                this.play('drip', { x, y, volume: 0.5 + Math.random() * 0.4, pitch: 0.8 + Math.random() * 0.5 });
            }
            setTimeout(drip, 2500 + Math.random() * 6000);
        };
        setTimeout(drip, 2000);

        // Sucesos lejanos (derrumbes, crujidos, criaturas, agua...)
        const total = AMBIENT_EVENTS.reduce((s, e) => s + e.weight, 0);
        let last = '';
        const event = () => {
            if (!this.muted && this.ready && !this.paused) {
                let r = Math.random() * total;
                let pick = AMBIENT_EVENTS[0];
                for (const e of AMBIENT_EVENTS) {
                    r -= e.weight;
                    if (r <= 0) { pick = e; break; }
                }
                // No repetir el mismo dos veces seguidas
                if (pick.name === last) pick = AMBIENT_EVENTS[(AMBIENT_EVENTS.indexOf(pick) + 1) % AMBIENT_EVENTS.length];
                last = pick.name;
                const far = 0.4 + Math.random() * 0.6; // 1 = muy lejos
                this.play(pick.name, {
                    pan: (Math.random() < 0.5 ? -1 : 1) * (0.3 + Math.random() * 0.55),
                    lowpass: 4500 - far * 3200,
                    volume: 1 - far * 0.45,
                    pitch: 0.88 + Math.random() * 0.2,
                    reverb: 0.7
                });
            }
            const [a, b] = AMBIENT_EVENT_GAP;
            setTimeout(event, (a + Math.random() * (b - a)) * 1000);
        };
        setTimeout(event, 5000);
    }

    // Ráfagas: el viento sube y baja (volumen y brillo) cada tantos segundos
    updateAmbientLayers() {
        const t = this.ctx.currentTime;
        for (const amb of this.ambientLoops.values()) {
            if (!amb.layer.gusts || t < amb.next) continue;
            const strength = Math.random();
            const dur = 2.5 + Math.random() * 5;
            amb.next = t + dur;
            amb.gain.gain.setTargetAtTime(amb.layer.gain * (0.45 + strength * 0.9), t, dur / 3);
            amb.filter.frequency.setTargetAtTime(700 + strength * 2600, t, dur / 3);
        }
    }

    // -----------------------------------------------------------------
    // MÚSICA
    // -----------------------------------------------------------------
    // Exploración: dos temas que se alternan con un fundido largo.
    // Combate: cuando hay criaturas persiguiendo cerca (setThreat), entra
    // rápido; vuelve a explorar tras unos segundos de calma.
    // Muerte: la música se apaga y suena un cierre (game_over).

    setThreat(level) {
        this.threat = level;
    }

    // Muerte (silent) / reaparición (explore)
    setMusicMode(mode) {
        const m = this.music;
        if (mode === m.mode) return;
        m.mode = mode;
        m.calmTime = 0;
        if (mode === 'silent') this.stopMusic(1.2);
        else this.updateMusic(0);
    }

    stopMusic(fade) {
        const cur = this.music.current;
        if (!cur) return;
        this.fadeOutTrack(cur, fade);
        this.music.current = null;
    }

    fadeOutTrack(track, fade) {
        const t = this.ctx.currentTime;
        track.gain.gain.cancelScheduledValues(t);
        track.gain.gain.setValueAtTime(track.gain.gain.value, t);
        track.gain.gain.setTargetAtTime(0, t, fade / 4);
        track.src.stop(t + fade + 0.1);
    }

    startTrack(name, fade) {
        const buffer = this.music.buffers.get(name);
        if (!buffer) return null;
        const ctx = this.ctx;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        gain.gain.setTargetAtTime(1, ctx.currentTime, fade / 4);
        src.connect(gain);
        gain.connect(this.musicBus);
        src.start();
        src.onended = () => {
            src.disconnect();
            gain.disconnect();
        };
        return { name, src, gain, started: ctx.currentTime, duration: buffer.duration };
    }

    crossfadeTo(name, fadeIn, fadeOut) {
        const m = this.music;
        if (m.current?.name === name) return;
        const next = this.startTrack(name, fadeIn);
        if (!next) return;
        if (m.current) this.fadeOutTrack(m.current, fadeOut);
        m.current = next;
    }

    // dt en segundos; se llama ~10 veces por segundo desde main.js
    update(dt) {
        if (!this.ready) return;
        this.updateMusic(dt);
        this.updateAmbientLayers();
    }

    updateMusic(dt) {
        if (!this.ctx || !this.musicEnabled) return;
        const m = this.music;
        if (m.mode === 'silent') return;

        // Combate / calma (con margen para que no salte a cada rato: el
        // peligro tiene que durar un segundo para entrar, y la calma unos
        // segundos para salir)
        const danger = this.dynamicMusic && this.threat > 0.05 && MUSIC.combat.length > 0;
        m.threatTime = danger ? (m.threatTime ?? 0) + dt : 0;
        if (danger && (m.mode === 'combat' || m.threatTime >= MUSIC.combatEnter)) {
            m.calmTime = 0;
            m.mode = 'combat';
        } else if (m.mode === 'combat') {
            m.calmTime += dt;
            if (m.calmTime > MUSIC.combatHold || !this.dynamicMusic) m.mode = 'explore';
        }

        if (m.mode === 'combat') {
            const name = MUSIC.combat[0];
            if (m.current?.name !== name) this.crossfadeTo(name, MUSIC.fadeToCombat, 1.5);
            return;
        }

        // Exploración
        const list = MUSIC.explore;
        if (list.length === 0) return;
        const cur = m.current;
        if (!cur || !list.includes(cur.name)) {
            this.crossfadeTo(list[m.exploreIndex % list.length], cur ? MUSIC.fadeToExplore : 3, MUSIC.fadeToExplore);
            return;
        }
        // Pasar al otro tema después de unas vueltas, a tiempo para que
        // el fundido termine justo cuando el actual llega al final
        if (list.length > 1) {
            const played = this.ctx.currentTime - cur.started;
            if (played > cur.duration * MUSIC.loopsPerTrack - MUSIC.fadeTrack) {
                m.exploreIndex = (list.indexOf(cur.name) + 1) % list.length;
                this.crossfadeTo(list[m.exploreIndex], MUSIC.fadeTrack, MUSIC.fadeTrack);
            }
        }
    }
}

// =====================================================================
// RECETAS (sonidos sintetizados: respaldo mientras cargan los archivos)
// =====================================================================
// Cada receta recibe (sound, destino, tiempo, pitch, opts).

const RECIPES = {
    // ---- Arma ----
    shoot_liquid: {
        cooldown: 0.07,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 1400 * p, freqEnd: 600 * p, q: 2.5, gain: 0.35, decay: 0.12 });
            s.tone(d, t, { type: 'sine', freq: 520 * p, freqEnd: 260 * p, gain: 0.12, decay: 0.08 });
        }
    },
    shoot_lava: {
        cooldown: 0.08,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 500 * p, q: 4, gain: 0.5, decay: 0.16 });
            s.tone(d, t, { type: 'sawtooth', freq: 70 * p, freqEnd: 45, gain: 0.12, decay: 0.15, filter: 300 });
        }
    },
    shoot_acid: {
        cooldown: 0.07,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'highpass', freq: 3500 * p, q: 1, gain: 0.25, decay: 0.14 });
            s.tone(d, t, { type: 'square', freq: 900 * p, freqEnd: 400 * p, gain: 0.04, decay: 0.08 });
        }
    },
    shoot_powder: {
        cooldown: 0.06,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'highpass', freq: 2500 * p, q: 0.7, gain: 0.25, decay: 0.09, rate: 0.6 });
        }
    },
    shoot_gas: {
        cooldown: 0.09,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 1200 * p, freqEnd: 300, q: 1, gain: 0.3, attack: 0.03, decay: 0.2 });
        }
    },
    shoot_solid: {
        cooldown: 0.12,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'triangle', freq: 320 * p, freqEnd: 90 * p, gain: 0.35, decay: 0.14 });
            s.noise(d, t, { type: 'bandpass', freq: 900, q: 1, gain: 0.2, decay: 0.06 });
        }
    },
    shoot_grenade: {
        cooldown: 0.15,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 180 * p, freqEnd: 60, gain: 0.5, decay: 0.18 });
            s.noise(d, t, { type: 'lowpass', freq: 800, q: 1, gain: 0.3, decay: 0.12 });
        }
    },
    cutter_shot: {
        cooldown: 0.05,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'square', freq: 900 * p, freqEnd: 180 * p, gain: 0.09, decay: 0.07, filter: 2500 });
            s.noise(d, t, { type: 'bandpass', freq: 1800 * p, freqEnd: 700, q: 1.5, gain: 0.22, decay: 0.06 });
        }
    },
    beam_zap: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 1200 * p, freqEnd: 200 * p, gain: 0.12, decay: 0.1 });
        }
    },
    impact_solid: {
        cooldown: 0.05,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 700 * p, q: 1, gain: 0.5, decay: 0.12 });
            s.tone(d, t, { type: 'sine', freq: 140 * p, freqEnd: 60, gain: 0.3, decay: 0.1 });
        }
    },
    explosion: {
        cooldown: 0.05,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 1800 * p, freqEnd: 120, q: 0.8, gain: 1.2, attack: 0.004, decay: 1.2 });
            s.tone(d, t, { type: 'sine', freq: 90 * p, freqEnd: 28, gain: 0.9, attack: 0.004, decay: 0.8 });
            s.noise(d, t + 0.02, { type: 'highpass', freq: 3000, q: 0.7, gain: 0.25, decay: 0.25 });
        }
    },

    // ---- Terreno y mundo ----
    dig: {
        cooldown: 0.09,
        play(s, d, t, p) {
            const f = 500 + Math.random() * 500;
            s.noise(d, t, { type: 'bandpass', freq: f * p, q: 1.5, gain: 0.35, decay: 0.07, rate: 0.5 });
            s.noise(d, t + 0.03, { type: 'bandpass', freq: f * 1.6 * p, q: 2, gain: 0.18, decay: 0.05, rate: 0.5 });
        }
    },
    sizzle: {
        cooldown: 0.12,
        play(s, d, t, p, o) {
            s.noise(d, t, { type: 'highpass', freq: 4200 * p, q: 0.8, gain: 0.3 * (o.amount ?? 1), attack: 0.02, decay: 0.35 });
        }
    },
    drip: {
        cooldown: 0.2,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 1500 * p, freqEnd: 700 * p, gain: 0.12, attack: 0.002, decay: 0.09 });
            s.tone(d, t + 0.11, { type: 'sine', freq: 900 * p, freqEnd: 1300 * p, gain: 0.04, attack: 0.002, decay: 0.07 });
        }
    },
    step: {
        cooldown: 0.12,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 600 * p, q: 1, gain: 0.18, decay: 0.05 });
        }
    },
    land: {
        cooldown: 0.2,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 400 * p, q: 1, gain: 0.35, decay: 0.1 });
            s.tone(d, t, { type: 'sine', freq: 110, freqEnd: 60, gain: 0.2, decay: 0.08 });
        }
    },
    select: {
        cooldown: 0.03,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'triangle', freq: 880 * p, gain: 0.12, decay: 0.06 });
            s.tone(d, t + 0.04, { type: 'triangle', freq: 1320 * p, gain: 0.08, decay: 0.06 });
        }
    },

    // ---- Enemigos ----
    enemy_spawn: {
        cooldown: 0.4,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 70 * p, freqEnd: 110 * p, gain: 0.35, attack: 0.15, decay: 0.7, vibrato: 12, vibratoRate: 18, filter: 600 });
            s.noise(d, t, { type: 'bandpass', freq: 400, q: 3, gain: 0.25, attack: 0.1, decay: 0.6 });
        }
    },
    enemy_growl: {
        cooldown: 0.6,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 90 * p, freqEnd: 65 * p, gain: 0.3, attack: 0.05, decay: 0.5, vibrato: 8, vibratoRate: 23, filter: 700 });
        }
    },
    enemy_spit: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 1800 * p, freqEnd: 500, q: 2, gain: 0.45, decay: 0.15 });
            s.tone(d, t, { type: 'sine', freq: 400 * p, freqEnd: 120, gain: 0.3, decay: 0.12 });
        }
    },
    spit_splat: {
        cooldown: 0.06,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 1500 * p, freqEnd: 300, q: 2, gain: 0.4, decay: 0.16 });
        }
    },
    enemy_hurt: {
        cooldown: 0.18,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'square', freq: 520 * p, freqEnd: 300 * p, gain: 0.15, attack: 0.01, decay: 0.16, vibrato: 30, vibratoRate: 30, filter: 2200 });
        }
    },
    enemy_screech: {
        cooldown: 0.5,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 700 * p, freqEnd: 1300 * p, gain: 0.18, attack: 0.03, decay: 0.35, vibrato: 60, vibratoRate: 25, filter: 3000 });
        }
    },
    enemy_death: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 260 * p, freqEnd: 40, gain: 0.35, attack: 0.02, decay: 0.8, vibrato: 25, vibratoRate: 14, filter: 1200 });
            s.noise(d, t + 0.15, { type: 'lowpass', freq: 900, freqEnd: 200, q: 3, gain: 0.45, decay: 0.5 });
        }
    },
    enemy_bite: {
        cooldown: 0.3,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 2200 * p, q: 3, gain: 0.4, decay: 0.05 });
            s.noise(d, t + 0.06, { type: 'bandpass', freq: 1600 * p, q: 3, gain: 0.35, decay: 0.05 });
        }
    },

    // ---- Reacciones de los enemigos ----
    react_wet: {
        cooldown: 0.35,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 1100 * p, freqEnd: 2200 * p, q: 3, gain: 0.3, decay: 0.2 });
        }
    },
    react_burn: {
        cooldown: 0.35,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'highpass', freq: 3000 * p, q: 1, gain: 0.3, attack: 0.02, decay: 0.4 });
            s.noise(d, t, { type: 'lowpass', freq: 300, q: 2, gain: 0.3, attack: 0.05, decay: 0.4 });
        }
    },
    react_freeze: {
        cooldown: 0.4,
        play(s, d, t, p) {
            for (let k = 0; k < 4; k++) {
                s.tone(d, t + k * 0.045, { type: 'sine', freq: (2200 + k * 450) * p, gain: 0.08, attack: 0.002, decay: 0.25 });
            }
        }
    },
    react_corrode: {
        cooldown: 0.35,
        play(s, d, t, p) {
            for (let k = 0; k < 3; k++) {
                s.tone(d, t + k * 0.06, { type: 'sine', freq: (300 + Math.random() * 400) * p, freqEnd: 900 * p, gain: 0.1, attack: 0.005, decay: 0.05 });
            }
            s.noise(d, t, { type: 'highpass', freq: 5000, q: 1, gain: 0.15, decay: 0.3 });
        }
    },
    react_sticky: {
        cooldown: 0.4,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 160 * p, freqEnd: 90 * p, gain: 0.25, attack: 0.02, decay: 0.2, vibrato: 20, vibratoRate: 9 });
        }
    },
    react_blind: {
        cooldown: 0.4,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'highpass', freq: 2000 * p, q: 0.6, gain: 0.2, decay: 0.18, rate: 0.4 });
        }
    },
    react_float: {
        cooldown: 0.5,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 300 * p, freqEnd: 900 * p, gain: 0.15, attack: 0.02, decay: 0.4 });
        }
    },
    react_hit: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'square', freq: 180 * p, freqEnd: 70, gain: 0.25, decay: 0.08, filter: 900 });
        }
    },

    // ---- Jugador ----
    player_hurt: {
        cooldown: 0.25,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'square', freq: 160 * p, freqEnd: 90, gain: 0.25, decay: 0.15, filter: 900 });
            s.noise(d, t, { type: 'bandpass', freq: 800, q: 1, gain: 0.25, decay: 0.08 });
        }
    },
    low_health: {
        cooldown: 0.8,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 70, gain: 0.4, attack: 0.01, decay: 0.12 });
            s.tone(d, t + 0.18, { type: 'sine', freq: 60, gain: 0.3, attack: 0.01, decay: 0.12 });
        }
    },
    player_death: {
        cooldown: 1,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 440, freqEnd: 55, gain: 0.35, attack: 0.01, decay: 1.6, filter: 1400 });
            s.tone(d, t, { type: 'square', freq: 220, freqEnd: 30, gain: 0.15, attack: 0.01, decay: 1.6, filter: 800 });
            s.noise(d, t, { type: 'lowpass', freq: 600, freqEnd: 80, q: 1, gain: 0.5, decay: 1.4 });
        }
    },
    // Cierre de la pantalla de muerte (bus de música)
    game_over: {
        cooldown: 2,
        play(s, d, t) {
            [392, 311, 262, 196].forEach((f, k) => {
                s.tone(d, t + k * 0.32, { type: 'triangle', freq: f, gain: 0.12, attack: 0.02, decay: 0.9, filter: 1800 });
            });
        }
    },
    // Botiquines: arpegio ascendente + burbujeo
    pickup_big: {
        cooldown: 0.2,
        play(s, d, t) {
            [523, 659, 784, 1047, 1319].forEach((f, k) => {
                s.tone(d, t + k * 0.055, { type: 'triangle', freq: f, gain: 0.16, decay: 0.3 });
            });
            for (let k = 0; k < 5; k++) {
                s.tone(d, t + 0.1 + k * 0.05, { type: 'sine', freq: 500 + Math.random() * 500, freqEnd: 1400, gain: 0.06, attack: 0.004, decay: 0.05 });
            }
            s.noise(d, t, { type: 'highpass', freq: 5000, q: 0.7, gain: 0.12, attack: 0.01, decay: 0.4 });
        }
    },
    pickup_small: {
        cooldown: 0.2,
        play(s, d, t) {
            [659, 880, 1175].forEach((f, k) => {
                s.tone(d, t + k * 0.06, { type: 'triangle', freq: f, gain: 0.14, decay: 0.22 });
            });
            for (let k = 0; k < 3; k++) {
                s.tone(d, t + 0.08 + k * 0.05, { type: 'sine', freq: 600 + Math.random() * 400, freqEnd: 1300, gain: 0.05, attack: 0.004, decay: 0.05 });
            }
        }
    },
    respawn: {
        cooldown: 1,
        play(s, d, t) {
            [440, 554, 659, 880].forEach((f, k) => {
                s.tone(d, t + k * 0.09, { type: 'triangle', freq: f, gain: 0.15, decay: 0.25 });
            });
        }
    },

    // ---- Escopeta y láser pesado ----
    shotgun_blast: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'lowpass', freq: 3500 * p, freqEnd: 200, q: 0.7, gain: 1.1, attack: 0.002, decay: 0.45 });
            s.tone(d, t, { type: 'sine', freq: 110 * p, freqEnd: 40, gain: 0.8, attack: 0.002, decay: 0.3 });
        }
    },
    // Golpe grave que se suma al estampido de la escopeta (le da peso)
    shotgun_thump: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 95 * p, freqEnd: 34, gain: 0.95, attack: 0.002, decay: 0.38 });
            s.noise(d, t, { type: 'lowpass', freq: 900 * p, freqEnd: 120, q: 0.8, gain: 0.7, attack: 0.002, decay: 0.28 });
            // Ráfaga de fuego del cartucho (aliento de dragón)
            s.noise(d, t + 0.01, { type: 'bandpass', freq: 1400 * p, freqEnd: 500, q: 0.6, gain: 0.35, attack: 0.02, decay: 0.45 });
        }
    },
    shotgun_pump: {
        cooldown: 0.2,
        play(s, d, t) {
            s.noise(d, t, { type: 'bandpass', freq: 2200, q: 3, gain: 0.4, attack: 0.002, decay: 0.05 });
            s.noise(d, t + 0.16, { type: 'bandpass', freq: 1700, q: 3, gain: 0.45, attack: 0.002, decay: 0.06 });
        }
    },
    shell_drop: {
        cooldown: 0.15,
        play(s, d, t) {
            for (let k = 0; k < 3; k++) {
                s.tone(d, t + k * 0.09 * (1 - k * 0.2), { type: 'triangle', freq: 2600 - k * 200, gain: 0.08 / (k + 1), attack: 0.001, decay: 0.04 });
            }
        }
    },
    pellet_hit: {
        cooldown: 0.035,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 2500 * p, q: 1.5, gain: 0.35, attack: 0.001, decay: 0.05 });
        }
    },
    laser_heavy: {
        cooldown: 0.1,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sawtooth', freq: 300 * p, freqEnd: 60 * p, gain: 0.25, attack: 0.003, decay: 0.3, filter: 1800 });
            s.noise(d, t, { type: 'lowpass', freq: 1200, freqEnd: 150, q: 1, gain: 0.5, decay: 0.4 });
        }
    },

    // ---- Interfaz (bus propio: suenan también en pausa) ----
    ui_hover: {
        ui: true,
        cooldown: 0.035,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 2100 * p, gain: 0.05, attack: 0.002, decay: 0.03 });
        }
    },
    ui_click: {
        ui: true,
        cooldown: 0.04,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'triangle', freq: 1250 * p, freqEnd: 820 * p, gain: 0.16, attack: 0.002, decay: 0.06 });
            s.noise(d, t, { type: 'highpass', freq: 4000, gain: 0.06, attack: 0.001, decay: 0.02 });
        }
    },
    ui_tab: {
        ui: true,
        cooldown: 0.05,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'triangle', freq: 880 * p, gain: 0.12, attack: 0.002, decay: 0.05 });
            s.tone(d, t + 0.035, { type: 'triangle', freq: 1320 * p, gain: 0.1, attack: 0.002, decay: 0.07 });
        }
    },
    ui_toggle_on: {
        ui: true,
        cooldown: 0.05,
        play(s, d, t) {
            s.tone(d, t, { type: 'square', freq: 660, gain: 0.05, attack: 0.002, decay: 0.04, filter: 2500 });
            s.tone(d, t + 0.04, { type: 'square', freq: 990, gain: 0.06, attack: 0.002, decay: 0.07, filter: 2500 });
        }
    },
    ui_toggle_off: {
        ui: true,
        cooldown: 0.05,
        play(s, d, t) {
            s.tone(d, t, { type: 'square', freq: 820, gain: 0.05, attack: 0.002, decay: 0.04, filter: 2200 });
            s.tone(d, t + 0.04, { type: 'square', freq: 520, gain: 0.05, attack: 0.002, decay: 0.07, filter: 2200 });
        }
    },
    ui_slider: {
        ui: true,
        cooldown: 0.045,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'sine', freq: 700 * p, gain: 0.07, attack: 0.002, decay: 0.035 });
        }
    },
    ui_select: {
        ui: true,
        cooldown: 0.05,
        play(s, d, t, p) {
            s.tone(d, t, { type: 'triangle', freq: 990 * p, gain: 0.12, attack: 0.002, decay: 0.05 });
            s.tone(d, t + 0.05, { type: 'triangle', freq: 1480 * p, gain: 0.1, attack: 0.002, decay: 0.09 });
        }
    },
    ui_open: {
        ui: true,
        cooldown: 0.15,
        play(s, d, t) {
            s.noise(d, t, { type: 'bandpass', freq: 2400, freqEnd: 500, q: 1.5, gain: 0.12, attack: 0.01, decay: 0.22 });
            s.tone(d, t, { type: 'sine', freq: 660, freqEnd: 330, gain: 0.12, attack: 0.005, decay: 0.2 });
        }
    },
    ui_close: {
        ui: true,
        cooldown: 0.15,
        play(s, d, t) {
            s.noise(d, t, { type: 'bandpass', freq: 500, freqEnd: 2400, q: 1.5, gain: 0.1, attack: 0.01, decay: 0.18 });
            s.tone(d, t, { type: 'sine', freq: 330, freqEnd: 660, gain: 0.12, attack: 0.005, decay: 0.16 });
        }
    },
    ui_back: {
        ui: true,
        cooldown: 0.1,
        play(s, d, t) {
            s.tone(d, t, { type: 'triangle', freq: 520, freqEnd: 260, gain: 0.16, attack: 0.003, decay: 0.14 });
        }
    },
    ui_zoom: {
        ui: true,
        cooldown: 0.04,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 1600 * p, q: 4, gain: 0.1, attack: 0.004, decay: 0.06 });
            s.tone(d, t, { type: 'sine', freq: 520 * p, freqEnd: 700 * p, gain: 0.06, attack: 0.003, decay: 0.06 });
        }
    },
    // Guardar una habilidad en una ranura (Shift + número)
    ui_save: {
        ui: true,
        cooldown: 0.1,
        play(s, d, t) {
            s.tone(d, t, { type: 'triangle', freq: 784, gain: 0.12, attack: 0.002, decay: 0.08 });
            s.tone(d, t + 0.07, { type: 'triangle', freq: 1175, gain: 0.12, attack: 0.002, decay: 0.16 });
        }
    },
    // Mostrar / ocultar paneles (T, F10, pantalla completa)
    ui_panel: {
        ui: true,
        cooldown: 0.1,
        play(s, d, t, p) {
            s.noise(d, t, { type: 'bandpass', freq: 1200 * p, freqEnd: 2800 * p, q: 1.2, gain: 0.1, attack: 0.01, decay: 0.15 });
        }
    }
};

// =====================================================================
// SONIDOS CONTINUOS SINTETIZADOS (respaldo)
// =====================================================================

function noiseLoop(s, type, freq, q, volume, bus = s.sfx) {
    const ctx = s.ctx;
    const src = ctx.createBufferSource();
    src.buffer = s.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start();
    const sources = [src];
    return {
        gain,
        filter,
        volume,
        synth: true,
        sources,
        // Apagar del todo (cuando lo reemplaza un archivo)
        stop() {
            for (const node of sources) node.stop();
            gain.disconnect();
        }
    };
}

const LOOPS = {
    // Propulsor de la mochila
    jetpack(s) {
        const loop = noiseLoop(s, 'bandpass', 900, 0.9, 0.22);
        const rumble = s.ctx.createOscillator();
        rumble.type = 'sawtooth';
        rumble.frequency.value = 55;
        const rf = s.ctx.createBiquadFilter();
        rf.type = 'lowpass';
        rf.frequency.value = 160;
        const rg = s.ctx.createGain();
        rg.gain.value = 0.35;
        rumble.connect(rf);
        rf.connect(rg);
        rg.connect(loop.gain);
        rumble.start();
        loop.sources.push(rumble);
        return loop;
    },
    // Soplete del cortador de roca (click izquierdo)
    cutter(s) {
        const loop = noiseLoop(s, 'bandpass', 1500, 0.8, 0.16);
        const hum = s.ctx.createOscillator();
        hum.type = 'sawtooth';
        hum.frequency.value = 82;
        const hf = s.ctx.createBiquadFilter();
        hf.type = 'lowpass';
        hf.frequency.value = 260;
        const hg = s.ctx.createGain();
        hg.gain.value = 0.4;
        hum.connect(hf);
        hf.connect(hg);
        hg.connect(loop.gain);
        hum.start();
        loop.sources.push(hum);
        return loop;
    },
    beam_heat(s) {
        return noiseLoop(s, 'lowpass', 700, 2, 0.35);
    },
    beam_cold(s) {
        const loop = noiseLoop(s, 'highpass', 5000, 1, 0.18);
        const osc = s.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = 1760;
        const g = s.ctx.createGain();
        g.gain.value = 0.15;
        osc.connect(g);
        g.connect(loop.gain);
        osc.start();
        loop.sources.push(osc);
        return loop;
    },
    beam_erase(s) {
        const ctx = s.ctx;
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = 220;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 31;
        const lg = ctx.createGain();
        lg.gain.value = 60;
        lfo.connect(lg);
        lg.connect(osc.frequency);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1800;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(f);
        f.connect(gain);
        gain.connect(s.sfx);
        osc.start();
        lfo.start();
        return {
            gain,
            volume: 0.1,
            synth: true,
            stop() {
                osc.stop();
                lfo.stop();
                gain.disconnect();
            }
        };
    },
    stream(s) {
        const loop = noiseLoop(s, 'bandpass', 1200, 1.2, 0.12);
        let lastFreq = 0;
        loop.update = (opts) => {
            if (opts.freq && opts.freq !== lastFreq) {
                lastFreq = opts.freq;
                loop.filter.frequency.setTargetAtTime(opts.freq, s.ctx.currentTime, 0.05);
            }
        };
        return loop;
    },
    torch(s) {
        const ctx = s.ctx;
        const loop = noiseLoop(s, 'bandpass', 2400, 0.7, 0.09, s.ambientBus);
        loop.filter.disconnect();
        const crackle = ctx.createGain();
        crackle.gain.value = 0.5;
        const lfo = ctx.createOscillator();
        lfo.type = 'square';
        lfo.frequency.value = 7.3;
        const lg = ctx.createGain();
        lg.gain.value = 0.5;
        lfo.connect(lg);
        lg.connect(crackle.gain);
        loop.filter.connect(crackle);
        crackle.connect(loop.gain);
        lfo.start();

        const src = ctx.createBufferSource();
        src.buffer = s.noiseBuffer;
        src.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 300;
        const lowGain = ctx.createGain();
        lowGain.gain.value = 0.6;
        src.connect(lp);
        lp.connect(lowGain);
        lowGain.connect(loop.gain);
        src.start(0, Math.random());

        loop.sources.push(lfo, src);
        return loop;
    },
    lava_near(s) {
        const loop = noiseLoop(s, 'lowpass', 180, 6, 0.3, s.ambientBus);
        const ctx = s.ctx;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 2.1;
        const lg = ctx.createGain();
        lg.gain.value = 110;
        lfo.connect(lg);
        lg.connect(loop.filter.frequency);
        lfo.start();
        loop.sources.push(lfo);
        return loop;
    }
};

// Sonido continuo hecho con un archivo (loop sin cortes)
function sampleLoop(s, name) {
    const ctx = s.ctx;
    const meta = LOOP_META[name] ?? { gain: 0.45 };
    const src = ctx.createBufferSource();
    src.buffer = s.samples.get(name)[0];
    src.loop = true;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(s.busFor(meta.bus ?? 'sfx'));

    const loop = {
        gain,
        volume: meta.gain,
        stop() {
            src.stop();
            gain.disconnect();
        }
    };

    // El chorro cambia de color según el estado del elemento: líquido
    // normal, polvo más agudo y granulado, gas más grave y apagado
    if (name === 'stream') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 6000;
        src.connect(filter);
        filter.connect(gain);
        let lastFreq = 0;
        loop.update = (opts) => {
            if (!opts.freq || opts.freq === lastFreq) return;
            lastFreq = opts.freq;
            const t = ctx.currentTime;
            filter.frequency.setTargetAtTime(Math.min(16000, opts.freq * 4.5), t, 0.05);
            src.playbackRate.setTargetAtTime(Math.max(0.75, Math.min(1.35, (opts.freq / 1300) ** 0.3)), t, 0.05);
        };
    } else {
        src.connect(gain);
        // Tono variable (láseres: más grave con más potencia)
        let lastRate = 1;
        loop.update = (opts) => {
            if (!opts.rate || Math.abs(opts.rate - lastRate) < 0.01) return;
            lastRate = opts.rate;
            src.playbackRate.setTargetAtTime(opts.rate, ctx.currentTime, 0.06);
        };
    }

    src.start(0, Math.random() * src.buffer.duration);
    return loop;
}

export const sound = new SoundSystem();
