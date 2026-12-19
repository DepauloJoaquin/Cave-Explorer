import { sound } from '../audio/sound.js';

import {
    AppState,
    getAppState
} from '../core/appState.js';

import {
    toolText,
    getDebugLabel
} from '../i18n/toolLocalization.js';


// ==================================================
// CONSTANTS
// ==================================================

const DEBUG_PANEL_KEY = 'F9';


// ==================================================
// DEBUG CONTROLLER
// ==================================================

export class DebugController {

    constructor(root) {

        this.entries = new Map();

        this.abortController = new AbortController();

        this.build(root);

        this.bindEvents();

        this.refreshLanguage();
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const panel = document.createElement('aside');

        panel.className = 'exploration-debug';

        panel.hidden = true;

        panel.innerHTML = `

            <header class="exploration-debug-header">

                <strong class="exploration-debug-title"></strong>

                <span class="exploration-debug-key">
                    ${DEBUG_PANEL_KEY}
                </span>

            </header>

            <div class="exploration-debug-controls"></div>

        `;

        root.appendChild(panel);

        this.panel = panel;

        this.title = panel.querySelector(
            '.exploration-debug-title'
        );

        this.controls = panel.querySelector(
            '.exploration-debug-controls'
        );
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        const options = {

            signal: this.abortController.signal
        };


        window.addEventListener(

            'keydown',

            event => this.handleKeyboard(event),

            options
        );


        this.controls.addEventListener(

            'click',

            event => {

                if (!this.canInteract()) return;

                const button = event.target.closest?.(
                    '[data-debug-key]'
                );

                if (!button) return;

                this.toggle(button.dataset.debugKey);
            },

            options
        );
    }


    canInteract() {

        return getAppState() === AppState.PLAYING

            && !document.body.classList.contains(
                'cinematic-mode'
            );
    }


    handleKeyboard(event) {

        if (!this.canInteract()) return;

        if (

            event.repeat ||

            event.ctrlKey ||

            event.altKey ||

            event.metaKey

        ) return;


        if (

            event.target instanceof HTMLElement &&

            event.target.closest(

                'input, select, textarea, [contenteditable]'
            )

        ) return;


        // Mostrar u ocultar el panel de depuración.

        if (event.code === DEBUG_PANEL_KEY) {

            event.preventDefault();

            this.togglePanel();

            return;
        }


        const key = event.key.toLowerCase();


        if (!this.entries.has(key)) return;

        event.preventDefault();

        this.toggle(key);
    }


    // ==================================================
    // REGISTRATION
    // ==================================================

    addToggle(

        label,

        key,

        onChange,

        color = '#5cf2ff'

    ) {

        key = key.toLowerCase();

        if (this.entries.has(key)) return false;

        if (typeof onChange !== 'function') return false;


        const button = document.createElement('button');

        button.type = 'button';

        button.className = 'exploration-debug-toggle';

        button.dataset.debugKey = key;

        button.dataset.sound = 'none';

        button.dataset.hover = 'on';

        button.setAttribute('aria-pressed', 'false');

        button.style.setProperty('--debug-color', color);


        const shortcut = document.createElement('span');

        shortcut.className = 'exploration-debug-shortcut';

        shortcut.textContent = key.toUpperCase();


        const name = document.createElement('span');

        name.className = 'exploration-debug-name';

        name.textContent = getDebugLabel(label, key);


        const indicator = document.createElement('span');

        indicator.className = 'exploration-debug-state';


        button.append(

            shortcut,

            name,

            indicator
        );


        const entry = {

            label,

            key,

            onChange,

            enabled: false,

            button,

            name
        };


        this.entries.set(key, entry);

        this.controls.appendChild(button);

        return true;
    }


    // ==================================================
    // ACTIONS
    // ==================================================

    toggle(key) {

        const entry = this.entries.get(key);

        if (!entry) return false;

        return this.setEnabled(key, !entry.enabled);
    }


    setEnabled(key, enabled) {

        const entry = this.entries.get(key);

        if (!entry) return false;

        enabled = Boolean(enabled);

        if (entry.enabled === enabled) return false;


        entry.onChange(enabled);

        entry.enabled = enabled;


        entry.button.classList.toggle(

            'active',

            enabled
        );


        entry.button.setAttribute(

            'aria-pressed',

            String(enabled)
        );


        sound.play(

            enabled

                ? 'ui_toggle_on'

                : 'ui_toggle_off'
        );

        return true;
    }


    togglePanel() {

        if (!this.canInteract()) return;

        this.panel.hidden = !this.panel.hidden;

        sound.play('ui_panel', {

            pitch: this.panel.hidden ? 0.85 : 1.1
        });
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.title.textContent = toolText('view');

        for (const entry of this.entries.values()) {

            entry.name.textContent =

                getDebugLabel(entry.label, entry.key);

            entry.button.title =

                `${entry.name.textContent} (${entry.key.toUpperCase()})`;
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        for (const entry of this.entries.values()) {

            if (entry.enabled) {

                entry.onChange(false);
            }
        }

        this.entries.clear();

        this.panel.remove();
    }
}