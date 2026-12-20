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

import {
    CONTROLS_SCHEMA
} from './settings/settingsSchema.js';

import '../styles/pauseNavigation.css';


const PauseScreen = Object.freeze({

    HOME: 'home',

    SETTINGS: 'settings',

    CONTROLS: 'controls'
});


export class PauseMenu {

    constructor({

    onOpen,

    onClose,

    onRestart,

    onMainMenu = null,

    shouldIgnoreEscape = () => false

    }) {

        this.onOpen = onOpen;

        this.onClose = onClose;

        this.onRestart = onRestart;

        this.onMainMenu = onMainMenu;

        this.shouldIgnoreEscape = shouldIgnoreEscape;

        this.open = false;

        this.confirming = false;

        this.leaving = false;

        this.destroyed = false;

        this.screen = PauseScreen.HOME;

        this.previousFocus = null;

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

            <section
                class="pause-panel pause-navigation-panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="pause-title"
            >

                <header class="pause-head">

                    <div class="pause-heading">

                        <span class="pause-eyebrow">
                            ◆ CAVE EXPLORER
                        </span>

                        <h2 id="pause-title"></h2>

                    </div>

                    <button
                        type="button"
                        class="pause-close"
                        data-act="back"
                        data-sound="none"
                        data-hover="on"
                    >
                        ESC
                    </button>

                </header>


                <nav class="pause-home-navigation">

                    <button
                        type="button"
                        class="pause-nav-button primary"
                        data-act="resume"
                        data-sound="none"
                        data-hover="on"
                    >
                        <span></span>
                        <span aria-hidden="true">›</span>
                    </button>

                    <button
                        type="button"
                        class="pause-nav-button"
                        data-act="restart"
                        data-sound="none"
                        data-hover="on"
                    >
                        <span></span>
                        <span aria-hidden="true">›</span>
                    </button>

                    <button
                        type="button"
                        class="pause-nav-button"
                        data-act="settings"
                        data-sound="none"
                        data-hover="on"
                    >
                        <span></span>
                        <span aria-hidden="true">›</span>
                    </button>

                    <button
                        type="button"
                        class="pause-nav-button"
                        data-act="controls"
                        data-sound="none"
                        data-hover="on"
                    >
                        <span></span>
                        <span aria-hidden="true">›</span>
                    </button>

                    <button
                        type="button"
                        class="pause-nav-button danger"
                        data-act="main-menu"
                        data-sound="none"
                        data-hover="on"
                    >
                        <span></span>
                        <span aria-hidden="true">›</span>
                    </button>

                </nav>


                <div
                    class="pause-settings-host"
                    hidden
                ></div>


                <div
                    class="pause-controls-screen"
                    hidden
                >
                    <dl class="pause-controls-list"></dl>
                </div>


                <footer class="pause-navigation-footer">

                    <span class="pause-navigation-hint"></span>

                    <button
                        type="button"
                        class="pause-nav-button"
                        data-act="back"
                        data-sound="none"
                        data-hover="on"
                        hidden
                    >
                        <span class="pause-back-label"></span>
                    </button>

                </footer>

            </section>


            <div class="pause-confirm-overlay" hidden>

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

        const find = selector =>
            root.querySelector(selector);

        this.panel = find('.pause-panel');

        this.title = find('#pause-title');

        this.navigation = find('.pause-home-navigation');

        this.settingsHost = find('.pause-settings-host');

        this.controlsScreen = find('.pause-controls-screen');

        this.controlsList = find('.pause-controls-list');

        this.hint = find('.pause-navigation-hint');

        this.backButton = find(
            '.pause-navigation-footer button'
        );

        this.closeButton = find('.pause-close');

        this.resumeButton = find('[data-act="resume"]');

        this.mainMenuButton = find('[data-act="main-menu"]');

        this.confirmOverlay = find('.pause-confirm-overlay');

        this.confirmTitle = find('#pause-confirm-title');

        this.confirmDescription = find(
            '#pause-confirm-description'
        );

        this.cancelExitButton = find(
            '[data-act="cancel-exit"]'
        );

        this.confirmExitButton = find(
            '[data-act="confirm-exit"]'
        );


        this.settingsView = new SettingsView(
            this.settingsHost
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

        this.showScreen(PauseScreen.HOME);
    }


    // ==================================================
    // NAVIGATION
    // ==================================================

    showScreen(screen) {

        this.screen = screen;

        const home = screen === PauseScreen.HOME;

        this.panel.dataset.screen = screen;

        this.navigation.hidden = !home;

        this.settingsHost.hidden =
            screen !== PauseScreen.SETTINGS;

        this.controlsScreen.hidden =
            screen !== PauseScreen.CONTROLS;

        this.backButton.hidden = home;

        this.hint.hidden = !home;

        if (screen === PauseScreen.SETTINGS) {

            this.refresh();
        }

        this.refreshLanguage();

        if (this.open) {

            if (home) {

                this.resumeButton.focus({
                    preventScroll: true
                });

            } else {

                this.closeButton.focus({
                    preventScroll: true
                });
            }
        }
    }


    goBack() {

        if (this.confirming) {

            this.hideExitConfirmation();

            return;
        }

        if (this.screen !== PauseScreen.HOME) {

            this.showScreen(PauseScreen.HOME);

            sound.play('ui_back');

            return;
        }

        this.close();
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        const spanish = getLanguage() === 'es';

        const labels = {

            resume: 'settings.pause.resume',

            restart: 'settings.pause.restart',

            settings: 'menu.settings',

            controls: 'menu.controls',

            'main-menu': 'menu.mainMenu'
        };


        for (const [action, key] of Object.entries(labels)) {

            const label = this.navigation.querySelector(
                `[data-act="${action}"] span`
            );

            label.textContent = translate(key);
        }


        const titles = {

            [PauseScreen.HOME]: 'settings.pause.title',

            [PauseScreen.SETTINGS]: 'menu.settings',

            [PauseScreen.CONTROLS]: 'menu.controls'
        };

        this.title.textContent = translate(
            titles[this.screen]
        );

        this.backButton.querySelector('span').textContent =
            translate('menu.back');

        this.closeButton.setAttribute(

            'aria-label',

            this.screen === PauseScreen.HOME

                ? translate('settings.pause.close')

                : translate('menu.back')
        );

        this.hint.textContent =

            `ESC · ${translate('settings.pause.resume')}`;


        this.confirmTitle.textContent = spanish

            ? '¿Volver al menú principal?'

            : 'Return to the main menu?';


        this.confirmDescription.textContent = spanish

            ? 'Se perderá el progreso de la partida actual. ' +
              'Tus preferencias se conservarán.'

            : 'Your current game progress will be lost. ' +
              'Your settings will be preserved.';


        this.cancelExitButton.textContent = spanish

            ? 'Cancelar'

            : 'Cancel';


        this.confirmExitButton.textContent = spanish

            ? 'Volver al menú'

            : 'Return to menu';


        this.renderControls();
    }


    renderControls() {

        const fragment = document.createDocumentFragment();

        for (const control of CONTROLS_SCHEMA) {

            const keys = document.createElement('dt');

            const description = document.createElement('dd');

            keys.textContent = translate(control.keys);

            description.textContent = translate(
                control.description
            );

            fragment.append(keys, description);
        }

        this.controlsList.replaceChildren(fragment);
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        const options = {

            signal: this.abortController.signal
        };


        this.root.addEventListener('click', event => {

            if (this.destroyed || this.leaving) return;

            const button = event.target.closest?.(
                '[data-act]'
            );

            if (!button || button.disabled) return;

            this.handleAction(button.dataset.act);

        }, options);


        this.root.addEventListener('pointerdown', event => {

            if (event.target === this.confirmOverlay) {

                this.hideExitConfirmation();

            } else if (

                event.target === this.root &&

                !this.confirming

            ) {

                this.goBack();
            }

        }, options);


        window.addEventListener('keydown', event => {

            if (this.destroyed || this.leaving) return;

            if (event.key === 'Tab' && this.open) {

                this.handleFocusNavigation(event);

                return;
            }

                    if (

            event.key !== 'Escape' ||

            event.repeat ||

            event.defaultPrevented

        ) return;


        if (this.shouldIgnoreEscape()) {

            return;
        }

            const state = getAppState();

            if (

                state !== AppState.PLAYING &&

                state !== AppState.PAUSED

            ) return;

            event.preventDefault();

            if (this.open) {

                this.goBack();

            } else {

                this.show();
            }

        }, options);
    }


    handleAction(action) {

        if (

            this.confirming &&

            action !== 'cancel-exit' &&

            action !== 'confirm-exit'

        ) return;


        switch (action) {

            case 'resume':

                this.close();

                break;


            case 'restart':

                this.close();

                this.onRestart?.();

                break;


            case 'settings':

                this.showScreen(PauseScreen.SETTINGS);

                sound.play('ui_open');

                break;


            case 'controls':

                this.showScreen(PauseScreen.CONTROLS);

                sound.play('ui_open');

                break;


            case 'back':

                this.goBack();

                break;


            case 'main-menu':

                this.showExitConfirmation();

                break;


            case 'cancel-exit':

                this.hideExitConfirmation();

                break;


            case 'confirm-exit':

                this.returnToMainMenu();

                break;
        }
    }


    // ==================================================
    // ACCESSIBILITY
    // ==================================================

    handleFocusNavigation(event) {

        const container = this.confirming

            ? this.confirmOverlay

            : this.panel;


        const elements = Array.from(

            container.querySelectorAll(

                'button:not([disabled]), ' +

                'input:not([disabled]), ' +

                'select:not([disabled]), ' +

                'textarea:not([disabled]), ' +

                '[tabindex]:not([tabindex="-1"])'
            )

        ).filter(element =>

            element.getClientRects().length > 0
        );

        if (!elements.length) {

            event.preventDefault();

            return;
        }


        const first = elements[0];

        const last = elements[elements.length - 1];

        const active = document.activeElement;


        if (!container.contains(active)) {

            event.preventDefault();

            (event.shiftKey ? last : first).focus();

        } else if (event.shiftKey && active === first) {

            event.preventDefault();

            last.focus();

        } else if (!event.shiftKey && active === last) {

            event.preventDefault();

            first.focus();
        }
    }


    // ==================================================
    // SETTINGS
    // ==================================================

    refresh() {

        this.settingsController.refresh();
    }


    showTab(id) {

        this.showScreen(PauseScreen.SETTINGS);

        this.settingsView.showTab(id);
    }


    // ==================================================
    // EXIT CONFIRMATION
    // ==================================================

    showExitConfirmation() {

        if (!this.open || this.confirming || this.leaving) {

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

        if (!this.confirming || this.leaving) return;

        this.leaving = true;

        this.confirmExitButton.disabled = true;

        this.cancelExitButton.disabled = true;

        sound.play('ui_back');

        if (this.onMainMenu) {

            this.onMainMenu();

            return;
        }

        window.location.reload();
    }


    // ==================================================
    // PAUSE STATE
    // ==================================================

    toggle() {

        if (this.destroyed || this.leaving) return;

        if (this.open) {

            this.goBack();

        } else {

            this.show();
        }
    }


    show() {

        if (

            this.open ||

            this.leaving ||

            this.destroyed ||

            getAppState() !== AppState.PLAYING

        ) return;


        this.previousFocus = document.activeElement;

        this.open = true;

        this.root.hidden = false;

        this.showScreen(PauseScreen.HOME);

        requestAnimationFrame(() => {

            if (this.open && !this.destroyed) {

                this.root.classList.add('visible');
            }
        });

        setAppState(AppState.PAUSED);

        sound.play('ui_open');

        this.onOpen?.();
    }


    close() {

        if (!this.open || this.leaving || this.destroyed) {

            return;
        }

        this.open = false;

        this.confirming = false;

        this.panel.inert = false;

        this.confirmOverlay.hidden = true;

        this.root.classList.remove('visible');

        this.root.hidden = true;

        sound.play('ui_close');

        if (getAppState() === AppState.PAUSED) {

            setAppState(AppState.PLAYING);
        }

        this.onClose?.();


        if (

            this.previousFocus instanceof HTMLElement &&

            this.previousFocus.isConnected

        ) {

            this.previousFocus.focus({
                preventScroll: true
            });
        }

        this.previousFocus = null;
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