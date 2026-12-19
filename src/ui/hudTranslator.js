import {

    translate,

    onLanguageChange

} from '../i18n/i18n.js';


export class HudTranslator {

    constructor(elements) {

        this._elements = elements;

        this._state = {

            weapon: null,

            muted: null,

            chunks: null,

            deathKills: null
        };

        this._unsubscribe = onLanguageChange(
            () => this.refresh()
        );
    }


    // ==================================================
    // STATE
    // ==================================================

    setWeapon(weapon) {

        if (this._state.weapon === weapon) return;

        this._state.weapon = weapon;

        this._renderWeapon();
    }


    setMuted(muted) {

        if (this._state.muted === muted) return;

        this._state.muted = muted;

        this._renderSound();
    }


    setChunks(count) {

        if (this._state.chunks === count) return;

        this._state.chunks = count;

        this._renderChunks();
    }


    setDeathKills(count) {

        if (this._state.deathKills === count) return;

        this._state.deathKills = count;

        this._renderDeathKills();
    }


    // ==================================================
    // RENDER
    // ==================================================

    _renderWeapon() {

        const weapon = this._state.weapon;

        if (weapon === null) return;

        const element = this._elements.weapon;

        element.textContent =
            translate(`weapons.${weapon}`).toUpperCase();

        element.setAttribute(

            'aria-label',

            translate('weapons.toggle')
        );
    }


    _renderSound() {

        const muted = this._state.muted;

        if (muted === null) return;

        const key = muted

            ? 'audio.disabled'

            : 'audio.enabled';

        const element = this._elements.sound;

        element.textContent =
            `♪ ${translate(key)}`;

        element.classList.toggle(

            'off',

            muted
        );

        element.setAttribute(

            'aria-pressed',

            String(!muted)
        );

        element.setAttribute(

            'aria-label',

            translate('audio.toggleSound')
        );
    }


    _renderChunks() {

        const count = this._state.chunks;

        if (count === null) return;

        this._elements.chunks.textContent =

            translate('hud.chunkCount', { count });
    }


    _renderDeathKills() {

        const count = this._state.deathKills;

        if (count === null) return;

        this._elements.deathKills.textContent =

            translate(

                'death.kills',

                { count }

            ).toUpperCase();
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refresh() {

        this._renderWeapon();

        this._renderSound();

        this._renderChunks();

        this._renderDeathKills();
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this._unsubscribe?.();

        this._unsubscribe = null;
    }
}