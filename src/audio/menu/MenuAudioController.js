import {
    settings,
    onSettingsChange
} from '../../core/settings.js';

const HOVERABLE = [
    'button',
    'select',
    'input[type="range"]',
    'input[type="checkbox"]',
    '[role="tab"]'
].join(', ');

export class MenuAudioController {

    constructor(musicPlayer, sfxPlayer, root) {

        this.musicPlayer = musicPlayer;

        this.sfxPlayer = sfxPlayer;

        this.root = root;

        this.active = false;

        this.unlocked = false;

        this.initialized = false;

        this.revision = 0;

        this.unsubscribe = null;

        this.hovered = null;

        this.abortController = new AbortController();
    }


    // ==================================================
    // INITIALIZATION
    // ==================================================

    init() {

        if (this.initialized) return;

        this.initialized = true;

        const options = {
            signal: this.abortController.signal
        };

        const unlock = () => {

            if (!this.active) return;

            this.unlocked = true;

            void this.refresh();
        };

        window.addEventListener( 'pointerdown', unlock, options );

        window.addEventListener( 'pointerup', unlock, options );

        window.addEventListener( 'keydown', unlock, options );

        document.addEventListener(
            'visibilitychange',
            () => this.refresh(),
            options
        );

        window.addEventListener(
            'focus',
            () => this.refresh(),
            options
        );

        window.addEventListener(
            'blur',
            () => this.refresh(),
            options
        );

        this.unsubscribe = onSettingsChange(() => {

            void this.refresh();
        });

        this.bindSfxEvents();
    }


    // ==================================================
    // UI SOUND EVENTS
    // ==================================================

    bindSfxEvents() {

        const options = {
            signal: this.abortController.signal
        };

        this.root.addEventListener(
            'pointerover',
            (event) => this.handleHover(event),
            options
        );

        this.root.addEventListener(
            'pointerout',
            (event) => {

                if (
                    this.hovered &&
                    !this.hovered.contains(event.relatedTarget)
                ) {

                    this.hovered = null;
                }
            },
            options
        );

        this.root.addEventListener(
            'click',
            (event) => this.handleClick(event),
            {
                ...options,
                capture: true
            }
        );

        this.root.addEventListener(
            'change',
            (event) => this.handleChange(event),
            options
        );

        this.root.addEventListener(
            'input',
            (event) => this.handleInput(event),
            options
        );
    }


    // ==================================================
    // HOVER
    // ==================================================

    handleHover(event) {

        const element =
            event.target.closest?.(HOVERABLE);

        if (!element) return;

        if (element.disabled) return;

        if (element === this.hovered) return;

        if (
            element.dataset.sound === 'none' &&
            element.dataset.hover !== 'on'
        ) {
            return;
        }

        this.hovered = element;

        this.playSfx('ui_hover', {

            gain: 0.35,

            pitchVariation: 0.04,

            cooldown: 65
        });
    }


    // ==================================================
    // CLICK
    // ==================================================

    handleClick(event) {

        const button =
            event.target.closest?.('button, [role="tab"]');

        if (!button || button.disabled) return;

        const customSound = button.dataset.sound;

        if (customSound === 'none') return;

        if (button.dataset.action === 'play') {

            this.playSfx('ui_open');

            return;
        }

        if (button.dataset.action === 'back') {

            this.playSfx('ui_back');

            return;
        }

        if (customSound) {

            this.playSfx(customSound);

            return;
        }

        if (button.getAttribute('role') === 'tab') {

            this.playSfx('ui_tab');

            return;
        }

        this.playSfx('ui_click', {

            pitchVariation: 0.02
        });
    }


    // ==================================================
    // SELECTS AND TOGGLES
    // ==================================================

    handleChange(event) {

        const element = event.target;

        if (element.dataset.sound === 'none') {
            return;
        }

        if (element.matches('input[type="checkbox"]')) {

            this.playSfx(

                element.checked

                    ? 'ui_toggle_on'

                    : 'ui_toggle_off'
            );

            return;
        }

        if (element.matches('select')) {

            this.playSfx('ui_select');
        }
    }


    // ==================================================
    // SLIDERS
    // ==================================================

    handleInput(event) {

        const element = event.target;

        if (!element.matches('input[type="range"]')) {
            return;
        }

        if (element.dataset.sound === 'none') {
            return;
        }

        this.playSfx('ui_slider', {

            gain: 0.4,

            pitchVariation: 0.04,

            cooldown: 85
        });
    }


    // ==================================================
    // SOUND EFFECT PLAYBACK
    // ==================================================

    playSfx(name, options = {}) {

        if (!this.active || !this.unlocked) {
            return;
        }

        if (!settings.menuSfxEnabled || settings.muted) {
            return;
        }

        if (!this.canPlayInBackground()) {
            return;
        }

        this.sfxPlayer.play(name, options);
    }


    // ==================================================
    // MENU STATE
    // ==================================================

    activate() {

        this.active = true;

        return this.refresh();
    }

    async deactivate() {

        this.active = false;

        this.hovered = null;

        const revision = ++this.revision;

        let timeout;

        try {

            await Promise.race([

                this.musicPlayer.fadeTo(0, 450),

                new Promise((resolve) => {

                    timeout = setTimeout(resolve, 550);
                })
            ]);

        } finally {

            clearTimeout(timeout);

            if (
                !this.active &&
                revision === this.revision
            ) {

                this.musicPlayer.stop();

                this.sfxPlayer.stopAll();
            }
        }
    }


    // ==================================================
    // AUDIO PREFERENCES
    // ==================================================

    canPlayInBackground() {

        return (

            settings.backgroundAudio ||

            (
                !document.hidden &&
                document.hasFocus()
            )
        );
    }

    getEffectiveMusicVolume() {

        if (settings.muted) return 0;

        return Math.max(

            0,

            Math.min(
                1,
                settings.masterVolume *
                settings.menuMusicVolume
            )
        );
    }

    getEffectiveSfxVolume() {

        if (settings.muted) return 0;

        return Math.max(

            0,

            Math.min(
                1,
                settings.masterVolume *
                settings.menuSfxVolume
            )
        );
    }

    shouldPlayMusic() {

    return (

        this.active &&

        settings.menuMusicEnabled &&

        !settings.muted &&

        this.canPlayInBackground()
    );
    if (!started || !this.shouldPlayMusic()) {

    return;
}}

    // ==================================================
    // SYNCHRONIZATION
    // ==================================================

    async refresh() {

        if (!this.active) return;

        const revision = ++this.revision;

        this.sfxPlayer.setVolume(
            this.getEffectiveSfxVolume()
        );

        this.sfxPlayer.setEnabled(

            settings.menuSfxEnabled &&

            !settings.muted &&

            this.canPlayInBackground()
        );

        if (!this.shouldPlayMusic()) {

            this.musicPlayer.pause();

            return;
        }

        const volume =
            this.getEffectiveMusicVolume();

        if (this.musicPlayer.isPlaying) {

            if (this.musicPlayer.targetVolume !== volume) {

                this.musicPlayer.setVolume(volume);
            }

            return;
        }

        this.musicPlayer.setVolume(0);

        const started = await this.musicPlayer.play();

        if (!started || !this.shouldPlayMusic()) {

            return;
        }

        this.unlocked = true;

        if (revision !== this.revision) {

            this.musicPlayer.setVolume(
                this.getEffectiveMusicVolume()
            );

            return;
        }

        await this.musicPlayer.fadeTo(

            this.getEffectiveMusicVolume(),

            700
        );
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.active = false;

        this.revision++;

        this.unsubscribe?.();

        this.unsubscribe = null;

        this.abortController.abort();

        this.musicPlayer.destroy();

        this.sfxPlayer.destroy();

        this.initialized = false;
    }
}