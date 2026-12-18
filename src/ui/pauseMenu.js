import { settings } from '../core/settings.js';

import { sound } from '../audio/sound.js';

import {
    SettingsView
} from './settings/SettingsView.js';

import {
    SettingsController
} from './settings/SettingsController.js';

export class PauseMenu {

    constructor({ onOpen, onClose, onRestart }) {

        this.onOpen = onOpen;

        this.onClose = onClose;

        this.onRestart = onRestart;

        this.open = false;

        this.abortController = new AbortController();

        this.build();

        this.bindEvents();
    }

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

                    <h2
                        id="pause-title"
                        data-i18n="controls.pause"
                    >
                        PAUSA
                    </h2>

                </div>

                    <button
                        type="button"
                        class="pause-close"
                        aria-label="Cerrar menú"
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
                        data-act="restart"
                        data-sound="ui_back"
                    >
                        Reiniciar partida
                    </button>

                    <button
                        type="button"
                        class="pause-btn primary"
                        data-act="resume"
                        data-sound="none"
                        data-hover="on"
                    >
                        Continuar
                    </button>

                </footer>

            </div>
        `;

        document.body.appendChild(root);

        this.root = root;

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

    bindEvents() {

        const options = {
            signal: this.abortController.signal
        };

        this.root.querySelector('.pause-close')
            .addEventListener(
                'click',
                () => this.close(),
                options
            );

        this.root.querySelector('[data-act="resume"]')
            .addEventListener(
                'click',
                () => this.close(),
                options
            );

        this.root.querySelector('[data-act="restart"]')
            .addEventListener(
                'click',
                () => {

                    this.close();

                    this.onRestart?.();

                },
                options
            );

        this.root.addEventListener(
            'pointerdown',
            (event) => {

                if (event.target === this.root) {

                    this.close();
                }
            },
            options
        );

        window.addEventListener(
            'keydown',
            (event) => {

                if (
                    event.key !== 'Escape' ||
                    event.repeat
                ) {
                    return;
                }

                event.preventDefault();

                this.toggle();
            },
            options
        );
    }

    refresh() {

        this.settingsController.refresh();
    }

    showTab(id) {

        this.settingsView.showTab(id);
    }

    toggle() {

        if (this.open) {

            this.close();

        } else {

            this.show();
        }
    }

    show() {

        if (this.open) return;

        this.open = true;

        this.refresh();

        this.root.hidden = false;

        requestAnimationFrame(() => {

            if (this.open) {

                this.root.classList.add('visible');
            }
        });

        this.root.querySelector('[data-act="resume"]')
            .focus({
                preventScroll: true
            });

        sound.play('ui_open');

        this.onOpen?.();
    }

    close() {

        if (!this.open) return;

        this.open = false;

        sound.play('ui_close');

        this.root.classList.remove('visible');

        this.root.hidden = true;

        this.onClose?.();
    }

    destroy() {

        this.close();

        this.abortController.abort();

        this.settingsController.destroy();

        this.root.remove();
    }
}