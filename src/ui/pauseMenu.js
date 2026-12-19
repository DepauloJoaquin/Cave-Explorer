import { settings } from '../core/settings.js';

import { sound } from '../audio/sound.js';

import {
    translate,
    onLanguageChange,
    getLanguage
} from '../i18n/i18n.js';

import {
    AppState,
    getAppState,
    setAppState
} from '../core/appState.js';

import {
    SettingsView
} from './settings/SettingsView.js';

import {
    SettingsController
} from './settings/SettingsController.js';


export class PauseMenu {

    constructor({
        onOpen,
        onClose,
        onRestart,
        onMainMenu = null
    }) {

        this.onOpen = onOpen;

        this.onClose = onClose;

        this.onRestart = onRestart;

        this.onMainMenu = onMainMenu;

        this.open = false;

        this.confirming = false;

        this.leaving = false;

        this.destroyed = false;

        this.abortController = new AbortController();

        this.build();

        this.bindEvents();

        this.refreshLanguage();

        this.unsubscribeLanguage = onLanguageChange(
            () => this.refreshLanguage()
        );
    }


    // ==================================================
    // BUILD
    // ==================================================

    build() {

        const root = document.createElement('div');

        root.className = 'pause-menu';

        root.hidden = true;

        root.innerHTML = `

            <div
                class="pause-panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="pause-title"
            >

                <header class="pause-head">

                    <div class="pause-heading">

                        <span class="pause-eyebrow">
                            CAVE EXPLORER
                        </span>

                        <h2 id="pause-title"></h2>

                    </div>

                    <button
                        type="button"
                        class="pause-close"
                        data-sound="none"
                        data-hover="on"
                    >
                        Esc
                    </button>

                </header>

                <div class="pause-settings-host"></div>

                <footer class="pause-foot">

                    <button
                        type="button"
                        class="pause-btn ghost"
                        data-act="main-menu"
                        data-sound="none"
                        data-hover="on"
                    ></button>

                    <button
                        type="button"
                        class="pause-btn ghost"
                        data-act="restart"
                        data-sound="ui_back"
                    ></button>

                    <button
                        type="button"
                        class="pause-btn primary"
                        data-act="resume"
                        data-sound="none"
                        data-hover="on"
                    ></button>

                </footer>

            </div>

            <div
                class="pause-confirm-overlay"
                hidden
            >

                <section
                    class="pause-confirm-panel"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="pause-confirm-title"
                    aria-describedby="pause-confirm-description"
                >

                    <span class="pause-eyebrow">
                        CAVE EXPLORER
                    </span>

                    <h2 id="pause-confirm-title"></h2>

                    <p id="pause-confirm-description"></p>

                    <div class="pause-confirm-actions">

                        <button
                            type="button"
                            class="pause-btn ghost"
                            data-act="cancel-exit"
                            data-sound="none"
                            data-hover="on"
                        ></button>

                        <button
                            type="button"
                            class="pause-btn danger"
                            data-act="confirm-exit"
                            data-sound="none"
                            data-hover="on"
                        ></button>

                    </div>

                </section>

            </div>
        `;

        document.body.appendChild(root);

        this.root = root;

        this.panel = root.querySelector('.pause-panel');

        this.title = root.querySelector('#pause-title');

        this.closeButton = root.querySelector('.pause-close');

        this.resumeButton = root.querySelector(
            '[data-act="resume"]'
        );

        this.restartButton = root.querySelector(
            '[data-act="restart"]'
        );

        this.mainMenuButton = root.querySelector(
            '[data-act="main-menu"]'
        );

        this.confirmOverlay = root.querySelector(
            '.pause-confirm-overlay'
        );

        this.confirmTitle = root.querySelector(
            '#pause-confirm-title'
        );

        this.confirmDescription = root.querySelector(
            '#pause-confirm-description'
        );

        this.cancelExitButton = root.querySelector(
            '[data-act="cancel-exit"]'
        );

        this.confirmExitButton = root.querySelector(
            '[data-act="confirm-exit"]'
        );

        const settingsHost = root.querySelector(
            '.pause-settings-host'
        );

        this.settingsView = new SettingsView(
            settingsHost
        );

        this.settingsController = new SettingsController(

            this.settingsView,

            {
                onTestSound: () => {

                    sound.play('pickup_big', {

                        busName: 'ui',

                        volume: settings.sfxVolume

                    });
                }
            }
        );

        this.settingsController.init();
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        const spanish = getLanguage() === 'es';

        this.title.textContent = translate(
            'settings.pause.title'
        );

        this.resumeButton.textContent = translate(
            'settings.pause.resume'
        );

        this.restartButton.textContent = translate(
            'settings.pause.restart'
        );

        this.mainMenuButton.textContent = translate(
            'menu.mainMenu'
        );

        this.closeButton.setAttribute(

            'aria-label',

            translate('settings.pause.close')
        );

        this.confirmTitle.textContent = spanish

            ? '¿Volver al menú principal?'

            : 'Return to the main menu?';


        this.confirmDescription.textContent = spanish

            ? 'Se perderá el progreso de la partida actual. ' +
              'Tus preferencias de configuración se conservarán.'

            : 'Your current game progress will be lost. ' +
              'Your settings will be preserved.';


        this.cancelExitButton.textContent = spanish

            ? 'Cancelar'

            : 'Cancel';


        this.confirmExitButton.textContent = spanish

            ? 'Volver al menú'

            : 'Return to menu';
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        const options = {

            signal: this.abortController.signal
        };

        this.closeButton.addEventListener(

            'click',

            () => this.close(),

            options
        );

        this.resumeButton.addEventListener(

            'click',

            () => this.close(),

            options
        );

        this.restartButton.addEventListener(

            'click',

            () => {

                if (this.confirming || this.leaving) return;

                this.close();

                this.onRestart?.();
            },

            options
        );

        this.mainMenuButton.addEventListener(

            'click',

            () => this.showExitConfirmation(),

            options
        );

        this.cancelExitButton.addEventListener(

            'click',

            () => this.hideExitConfirmation(),

            options
        );

        this.confirmExitButton.addEventListener(

            'click',

            () => this.returnToMainMenu(),

            options
        );

        this.confirmOverlay.addEventListener(

            'pointerdown',

            (event) => {

                if (event.target === this.confirmOverlay) {

                    this.hideExitConfirmation();
                }
            },

            options
        );

        this.root.addEventListener(

            'pointerdown',

            (event) => {

                if (
                    event.target === this.root &&
                    !this.confirming
                ) {

                    this.close();
                }
            },

            options
        );

        window.addEventListener(

            'keydown',

            (event) => {

                if (this.destroyed || this.leaving) return;

                if (
                    event.key === 'Tab' &&
                    this.confirming
                ) {

                    event.preventDefault();

                    const active = document.activeElement;

                    if (active === this.cancelExitButton) {

                        this.confirmExitButton.focus();

                    } else {

                        this.cancelExitButton.focus();
                    }

                    return;
                }

                if (
                    event.key !== 'Escape' ||
                    event.repeat
                ) {

                    return;
                }

                const state = getAppState();

                if (
                    state !== AppState.PLAYING &&
                    state !== AppState.PAUSED
                ) {

                    return;
                }

                event.preventDefault();

                if (this.confirming) {

                    this.hideExitConfirmation();

                    return;
                }

                this.toggle();
            },

            options
        );
    }


    // ==================================================
    // SETTINGS
    // ==================================================

    refresh() {

        this.settingsController.refresh();
    }

    showTab(id) {

        this.settingsView.showTab(id);
    }


    // ==================================================
    // EXIT CONFIRMATION
    // ==================================================

    showExitConfirmation() {

        if (
            !this.open ||
            this.confirming ||
            this.leaving
        ) {

            return;
        }

        this.confirming = true;

        this.panel.inert = true;

        this.confirmOverlay.hidden = false;

        this.cancelExitButton.focus({

            preventScroll: true
        });

        sound.play('ui_open');
    }

    hideExitConfirmation() {

        if (!this.confirming || this.leaving) return;

        this.confirming = false;

        this.panel.inert = false;

        this.confirmOverlay.hidden = true;

        this.mainMenuButton.focus({

            preventScroll: true
        });

        sound.play('ui_close');
    }

    returnToMainMenu() {

        if (
            !this.confirming ||
            this.leaving
        ) {

            return;
        }

        this.leaving = true;

        this.confirmExitButton.disabled = true;

        this.cancelExitButton.disabled = true;

        sound.play('ui_back');

        // No ejecutamos close() porque reanudaría el motor
        // antes de abandonar la partida.

        if (this.onMainMenu) {

            this.onMainMenu();

            return;
        }

        // Solución provisional:
        // una recarga completa descarta el runtime actual
        // y vuelve al menú conservando localStorage.

        window.location.reload();
    }


    // ==================================================
    // PAUSE STATE
    // ==================================================

    toggle() {

        if (this.destroyed || this.leaving) return;

        if (this.confirming) {

            this.hideExitConfirmation();

            return;
        }

        if (this.open) {

            this.close();

        } else {

            this.show();
        }
    }

    show() {

        if (
            this.open ||
            this.leaving ||
            this.destroyed
        ) {

            return;
        }

        if (getAppState() !== AppState.PLAYING) {

            return;
        }

        this.open = true;

        this.refresh();

        this.refreshLanguage();

        this.root.hidden = false;

        requestAnimationFrame(() => {

            if (this.open && !this.destroyed) {

                this.root.classList.add('visible');
            }
        });

        this.resumeButton.focus({

            preventScroll: true
        });

        setAppState(AppState.PAUSED);

        sound.play('ui_open');

        this.onOpen?.();
    }

    close() {

        if (
            !this.open ||
            this.leaving ||
            this.destroyed
        ) {

            return;
        }

        this.open = false;

        this.confirming = false;

        this.panel.inert = false;

        this.confirmOverlay.hidden = true;

        sound.play('ui_close');

        this.root.classList.remove('visible');

        this.root.hidden = true;

        if (getAppState() === AppState.PAUSED) {

            setAppState(AppState.PLAYING);
        }

        this.onClose?.();
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        if (this.destroyed) return;

        this.destroyed = true;

        this.open = false;

        this.confirming = false;

        this.abortController.abort();

        this.unsubscribeLanguage?.();

        this.unsubscribeLanguage = null;

        this.settingsController.destroy();

        this.root.remove();
    }
}