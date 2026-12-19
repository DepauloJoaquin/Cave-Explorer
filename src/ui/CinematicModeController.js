import {

    AppState,

    getAppState,

    onAppStateChange

} from '../core/appState.js';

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

        this.abortController =
            new AbortController();

        window.addEventListener(

            'keydown',

            event => {

                if (

                    event.code !== 'F8' ||

                    event.repeat ||

                    event.ctrlKey ||

                    event.altKey ||

                    event.metaKey

                ) return;

                if (

                    getAppState() !== AppState.PLAYING

                ) return;

                event.preventDefault();

                this.toggle();
            },

            {

                signal: this.abortController.signal
            }
        );


        this.unsubscribeState = onAppStateChange(

            state => this.handleAppState(state)
        );
    }


    // ==================================================
    // APPLICATION STATE
    // ==================================================

    handleAppState(state) {

        if (state === AppState.MAIN_MENU) {

            this.setEnabled(false);
        }

        if (state === AppState.LOADING) {

            this.setEnabled(false);
        }

        if (state === AppState.ERROR) {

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