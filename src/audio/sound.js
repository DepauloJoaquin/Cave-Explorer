// =====================================================================
// SONIDO
// =====================================================================
// Todos los sonidos se SINTETIZAN con WebAudio (osciladores + ruido
// filtrado): no hay archivos de audio que cargar.
//
//   sound.play('nombre', { x, y, volume, pitch })
//
// x, y (opcionales) = posición en el mundo. El volumen baja con la
// distancia al oyente (el jugador) y se paneo izquierda/derecha.
//
// Cada sonido tiene un "cooldown" para que un efecto que se dispara
// muchas veces por segundo (excavar, chorro de agua...) no sature.
//
// Los navegadores no dejan sonar audio hasta que el usuario toca la
// página: el contexto se crea/reanuda en el primer click o tecla.
// =====================================================================

const MAX_HEAR_DISTANCE = 900;

class SoundSystem {
    constructor() {
        this.ctx = null;
        this.master = null;
        this.muted = false;
        this.volume = 0.7;
        this.sfxVolume = 1;
        this.ambientVolume = 1;
        this.sfx = null;
        this.ambientBus = null;
        this.listenerX = 0;
        this.listenerY = 0;
        this.lastPlayed = new Map();
        this.noiseBuffer = null;
        this.loops = new Map();

        const unlock = () => this.unlock();
        window.addEventListener('pointerdown', unlock);
        window.addEventListener('keydown', unlock);
    }

    unlock() {
        if (!this.ctx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            this.ctx = new AC();

            // Compresor final: evita que muchos sonidos juntos distorsionen
            const comp = this.ctx.createDynamicsCompressor();
            comp.threshold.value = -16;
            comp.ratio.value = 6;
            comp.attack.value = 0.004;
            comp.release.value = 0.2;
            comp.connect(this.ctx.destination);

            this.master = this.ctx.createGain();
            this.master.gain.value = this.muted ? 0 : this.volume;
            this.master.connect(comp);

            // Buses: efectos (disparos, criaturas...) y ambiente (viento,
            // gotas). Cada uno con su volumen (menú de pausa -> Sonido)
            this.sfx = this.ctx.createGain();
            this.sfx.gain.value = this.sfxVolume;
            this.sfx.connect(this.master);
            this.ambientBus = this.ctx.createGain();
            this.ambientBus.gain.value = this.ambientVolume;
            this.ambientBus.connect(this.master);

            this.noiseBuffer = this.makeNoise(2);
            this.startAmbient();
        }

        if (this.ctx.state === 'suspended' && !this.paused) this.ctx.resume();
    }

    // Menú de pausa: todo el audio se detiene (y sigue donde estaba)
    pause() {
        this.paused = true;
        if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
    }

    resume() {
        this.paused = false;
        if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    }

    get ready() {
        return this.ctx !== null && this.ctx.state === 'running';
    }

    setMuted(muted) {
        this.muted = muted;
        if (this.master) {
            this.master.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
        }
    }

    // Volúmenes de 0 a 1: general, efectos y ambiente
    setVolumes({ master, sfx, ambient }) {
        if (master !== undefined) this.volume = master;
        if (sfx !== undefined) this.sfxVolume = sfx;
        if (ambient !== undefined) this.ambientVolume = ambient;
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.05);
        this.sfx.gain.setTargetAtTime(this.sfxVolume, t, 0.05);
        this.ambientBus.gain.setTargetAtTime(this.ambientVolume, t, 0.05);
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
            pan = Math.max(-0.85, Math.min(0.85, dx / 450));
        }

        if (gain < 0.01) return null;

        const g = ctx.createGain();
        g.gain.value = gain;

        if (pan !== 0 && ctx.createStereoPanner) {
            const p = ctx.createStereoPanner();
            p.pan.value = pan;
            g.connect(p);
            p.connect(opts.bus ?? this.sfx);
        } else {
            g.connect(opts.bus ?? this.sfx);
        }

        return g;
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
        if (!recipe) return;

        const now = this.ctx.currentTime;
        const key = opts.channel ? `${name}:${opts.channel}` : name;
        const last = this.lastPlayed.get(key) ?? -1;
        if (now - last < (recipe.cooldown ?? 0.03)) return;
        this.lastPlayed.set(key, now);

        const dest = this.output(opts);
        if (!dest) return;

        recipe.play(this, dest, now + 0.005, opts.pitch ?? 1, opts);
    }

    // -----------------------------------------------------------------
    // Sonidos continuos (propulsor, rayos)
    // -----------------------------------------------------------------

    // level: 0 = apagado, 1 = máximo. Se puede llamar cada frame.
    loop(name, level, opts = {}) {
        if (!this.ready) return;

        let loop = this.loops.get(name);

        if (!loop) {
            if (level <= 0) return;
            loop = LOOPS[name](this);
            this.loops.set(name, loop);
        }

        const target = this.muted ? 0 : Math.max(0, level) * loop.volume;
        loop.gain.gain.setTargetAtTime(target, this.ctx.currentTime, level > 0 ? 0.04 : 0.09);
        if (loop.update) loop.update(opts);
    }

    // Goteo y viento de la cueva
    startAmbient() {
        const ctx = this.ctx;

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
        g.connect(this.ambientBus);
        src.start();
        lfo.start();

        // Zumbido muy bajo
        const drone = ctx.createOscillator();
        drone.type = 'sine';
        drone.frequency.value = 46;
        const dg = ctx.createGain();
        dg.gain.value = 0.025;
        drone.connect(dg);
        dg.connect(this.ambientBus);
        drone.start();

        // Gotas que caen cada tanto, a izquierda o derecha
        const drip = () => {
            if (!this.muted && this.ready) {
                const x = this.listenerX + (Math.random() - 0.5) * 900;
                const y = this.listenerY + (Math.random() - 0.5) * 300;
                this.play('drip', { x, y, volume: 0.5 + Math.random() * 0.4, pitch: 0.8 + Math.random() * 0.6, bus: this.ambientBus });
            }
            setTimeout(drip, 1500 + Math.random() * 4500);
        };
        setTimeout(drip, 2000);
    }
}

// =====================================================================
// RECETAS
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
    }
};

// =====================================================================
// SONIDOS CONTINUOS
// =====================================================================

function noiseLoop(s, type, freq, q, volume) {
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
    gain.connect(s.sfx);
    src.start();
    return { gain, filter, volume };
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
        return loop;
    },
    // Rayo de calor
    beam_heat(s) {
        return noiseLoop(s, 'lowpass', 700, 2, 0.35);
    },
    // Rayo de frío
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
        return loop;
    },
    // Rayo desintegrador (borrar)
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
        return { gain, volume: 0.1 };
    },
    // Chorro continuo de un elemento (se suma a los "shoot_*")
    stream(s) {
        const loop = noiseLoop(s, 'bandpass', 1200, 1.2, 0.12);
        loop.update = (opts) => {
            if (opts.freq) loop.filter.frequency.setTargetAtTime(opts.freq, s.ctx.currentTime, 0.05);
        };
        return loop;
    }
};

export const sound = new SoundSystem();
