const SFX_ASSETS = import.meta.glob(
    '../../assets/sfx/ui_*.wav',
    {
        eager: true,
        query: '?url',
        import: 'default'
    }
);

export class MenuSfxPlayer {

    constructor() {

        this.sources = new Map();

        this.voices = new Set();

        this.lastPlayed = new Map();

        this.enabled = true;

        this.volume = 0.5;

        this.maxVoices = 6;

        for (const [path, source] of Object.entries(SFX_ASSETS)) {

            const name = path
                .split('/')
                .pop()
                .replace('.wav', '');

            this.sources.set(name, source);
        }
    }


    // ==================================================
    // CONFIGURATION
    // ==================================================

    setEnabled(enabled) {

        this.enabled = enabled;

        if (!enabled) {
            this.stopAll();
        }
    }

    setVolume(volume) {

        this.volume = Math.max(
            0,
            Math.min(1, volume)
        );

        for (const voice of this.voices) {

            voice.audio.volume =
                this.volume * voice.gain;
        }
    }


    // ==================================================
    // PLAYBACK
    // ==================================================

    play(name, {
        gain = 1,
        pitchVariation = 0,
        cooldown = 0
    } = {}) {

        if (!this.enabled || this.volume <= 0) {
            return;
        }

        const source =
            this.sources.get(name) ??
            this.sources.get('ui_click');

        if (!source) return;

        const now = performance.now();

        const last =
            this.lastPlayed.get(name) ?? -Infinity;

        if (now - last < cooldown) {
            return;
        }

        if (this.voices.size >= this.maxVoices) {
            return;
        }

        this.lastPlayed.set(name, now);

        const audio = new Audio(source);

        const voice = {
            audio,
            gain: Math.max(0, Math.min(1, gain))
        };

        audio.volume = this.volume * voice.gain;

        audio.playbackRate =
            1 + (Math.random() * 2 - 1) * pitchVariation;

        audio.preservesPitch = false;

        this.voices.add(voice);

        const cleanup = () => {

            this.voices.delete(voice);
        };

        audio.addEventListener(
            'ended',
            cleanup,
            { once: true }
        );

        audio.addEventListener(
            'error',
            cleanup,
            { once: true }
        );

        audio.play().catch(cleanup);
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    stopAll() {

        for (const voice of this.voices) {

            voice.audio.pause();

            voice.audio.removeAttribute('src');

            voice.audio.load();
        }

        this.voices.clear();

        this.lastPlayed.clear();
    }

    destroy() {

        this.stopAll();

        this.sources.clear();

        this.enabled = false;
    }
}