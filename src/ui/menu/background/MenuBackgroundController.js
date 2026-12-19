import {
    AppState,
    getAppState,
    onAppStateChange
} from '../../../core/appState.js';

import {
    settings,
    onSettingsChange
} from '../../../core/settings.js';


export class MenuBackgroundController {

    constructor(container, {
        staticBackground,
        videoBackground
    }) {

        this.container = container;

        this.staticBackground = staticBackground;

        this.videoBackground = videoBackground;

        this.active = false;

        this.initialized = false;

        this.videoFailed = false;

        this.revision = 0;

        this.mode = null;

        this.unsubscribeState = null;

        this.unsubscribeSettings = null;

        this.motionPreference = window.matchMedia(
            '(prefers-reduced-motion: reduce)'
        );

        this.abortController = null;
    }


    // ==================================================
    // INITIALIZATION
    // ==================================================

    init() {

        if (this.initialized) return;

        this.initialized = true;

        this.abortController = new AbortController();

        const options = {
            signal: this.abortController.signal
        };

        this.mode = this.getPreferredMode();


        this.unsubscribeState = onAppStateChange(
            (state) => this.handleAppState(state)
        );


        this.unsubscribeSettings = onSettingsChange(
            () => this.syncPreferences()
        );


        document.addEventListener(

            'visibilitychange',

            () => this.refresh(),

            options
        );


        this.motionPreference.addEventListener(

            'change',

            () => this.syncPreferences(),

            options
        );


        this.handleAppState(
            getAppState()
        );
    }


    // ==================================================
    // PREFERENCES
    // ==================================================

    getPreferredMode() {

        const preference =
            settings.menuBackgroundMode ?? 'auto';

        switch (preference) {

            case 'video':

                return 'video';

            case 'static':

                return 'static';

            default:

                return this.motionPreference.matches

                    ? 'static'

                    : 'video';
        }
    }


    syncPreferences() {

        const mode = this.getPreferredMode();

        if (mode === this.mode) return;

        this.mode = mode;

        this.videoFailed = false;

        void this.refresh();
    }


    // ==================================================
    // APPLICATION STATE
    // ==================================================

    handleAppState(state) {

        switch (state) {

            case AppState.MAIN_MENU:

            case AppState.LOADING:

            case AppState.ERROR:

                if (this.active) {

                    void this.refresh();

                } else {

                    this.activate();
                }

                break;

            default:

                this.deactivate();

                break;
        }
    }


    // ==================================================
    // BACKGROUND LIFECYCLE
    // ==================================================

    activate() {

        if (this.active) return;

        this.active = true;

        this.videoFailed = false;

        this.mode = this.getPreferredMode();

        this.staticBackground.mount(
            this.container
        );

        void this.refresh();
    }


    deactivate() {

        if (!this.active) return;

        this.active = false;

        this.revision++;

        this.videoBackground.destroy();

        this.staticBackground.destroy();
    }


    // ==================================================
    // STRATEGY SELECTION
    // ==================================================

    shouldPlayVideo() {

        return (

            this.active &&

            this.mode === 'video' &&

            !this.videoFailed &&

            getAppState() === AppState.MAIN_MENU
        );
    }


    async refresh() {

        if (!this.active) return;

        const revision = ++this.revision;

        this.staticBackground.show();


        if (!this.shouldPlayVideo()) {

            this.videoBackground.destroy();

            return;
        }


        if (document.hidden) {

            this.videoBackground.hide();

            return;
        }


        this.videoBackground.mount(
            this.container
        );


        const success =
            await this.videoBackground.show();


        if (

            revision !== this.revision ||

            !this.active

        ) {

            return;
        }


        if (!success) {

            this.videoFailed = true;

            this.videoBackground.destroy();
        }
    }


    // ==================================================
    // CLEANUP
    // ==================================================

    destroy() {

        this.deactivate();

        this.unsubscribeState?.();

        this.unsubscribeSettings?.();

        this.unsubscribeState = null;

        this.unsubscribeSettings = null;

        this.abortController?.abort();

        this.abortController = null;

        this.initialized = false;
    }
}