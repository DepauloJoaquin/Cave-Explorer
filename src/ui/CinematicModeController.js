import {
    AppState,
    onAppStateChange
} from '../core/appState.js';

import {
    canHandleKeyboard
} from '../core/input/KeyboardPolicy.js';

import {
    toolText
} from '../i18n/toolLocalization.js';


export class CinematicModeController {

    constructor(root = document.body) {

        this.root = root;

        this.enabled = false;

        this.initialized = false;

        this.unsubscribeState = null;

        this.abortController = null;
    }


    // ==================================================
    // INITIALIZATION
    // ==================================================

    init() {

        if (this.initialized) return;

        this.initialized = true;

        this.abortController = new AbortController();

        window.addEventListener(

            'keydown',

            event => this.handleKeyboard(event),

            {
                signal: this.abortController.signal
            }
        );

        this.unsubscribeState = onAppStateChange(

            state => this.handleAppState(state)
        );
    }


    // ==================================================
    // KEYBOARD
    // ==================================================

    handleKeyboard(event) {

        if (event.code !== 'F8') return;

        if (!canHandleKeyboard(event)) return;

        event.preventDefault();

        this.toggle();
    }


    // ==================================================
    // APPLICATION STATE
    // ==================================================

    handleAppState(state) {

        if (

            state === AppState.MAIN_MENU ||

            state === AppState.LOADING ||

            state === AppState.ERROR

        ) {

            this.setEnabled(false);
        }
    }


    // ==================================================
    // CINEMATIC MODE
    // ==================================================

    toggle() {

        this.setEnabled(!this.enabled);
    }


    setEnabled(enabled) {

        enabled = Boolean(enabled);

        if (this.enabled === enabled) return;

        this.enabled = enabled;

        this.root.classList.toggle(

            'cinematic-mode',

            enabled
        );

        console.info(

            `[Cinematic] ${toolText(

                enabled

                    ? 'cinematicOn'

                    : 'cinematicOff'
            )}`
        );
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.setEnabled(false);

        this.abortController?.abort();

        this.unsubscribeState?.();

        this.unsubscribeState = null;

        this.abortController = null;

        this.initialized = false;
    }
}