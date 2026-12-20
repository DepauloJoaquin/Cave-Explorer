import { MenuScreen } from './menuScreen.js';

import {
    AppState,
    getAppState,
    setAppState,
    onAppStateChange
} from '../../core/appState.js';

import {
    translate,
    onLanguageChange
} from '../../i18n/i18n.js';

import {
    settings,
    updateSettings,
    onSettingsChange
} from '../../core/settings.js';


export class MainMenuController {

    constructor(view, startGame) {

        this._view = view;
        this._startGame = startGame;

        this._screen = MenuScreen.HOME;
        this._subscriptions = [];
        this._initialized = false;
    }


    // ==================================================
    // INITIALIZATION
    // ==================================================

    init() {

        if (this._initialized) return;

        this._initialized = true;

        this._view.bindActions(action => {

            this._handleAction(action);
        });

        this._view.bindSettings((key, value) => {

            this._updateSetting(key, value);
        });

        this._subscriptions.push(

            onAppStateChange(() => {

                this._renderAppState();
            }),

            onLanguageChange(() => {

                this._renderAppState();
            }),

            onSettingsChange(() => {

                this._view.setSettings(settings);
            })
        );

        this._showScreen(MenuScreen.HOME);

        this._renderAppState();

        this._view.setSettings(settings);
    }


    // ==================================================
    // ACTIONS
    // ==================================================

    _handleAction(action) {

        if (action === 'reload') {

            if (getAppState() === AppState.ERROR) {

                window.location.reload();
            }

            return;
        }

        if (getAppState() !== AppState.MAIN_MENU) return;

        switch (action) {

            case 'play':

                this._play();

                break;

            case 'settings':

                this._showScreen(MenuScreen.SETTINGS);

                break;

            case 'controls':

                this._showScreen(MenuScreen.CONTROLS);

                break;

            case 'credits':

                this._showScreen(MenuScreen.CREDITS);

                break;

            case 'back':

                this._showScreen(MenuScreen.HOME);

                break;
        }
    }


    // ==================================================
    // NAVIGATION
    // ==================================================

    _showScreen(screen) {

        this._screen = screen;

        this._view.showScreen(screen);
    }


    // ==================================================
    // SETTINGS
    // ==================================================

    _updateSetting(key, value) {

        const allowed = [

            'showFps',

            'musicEnabled'
        ];

        if (!allowed.includes(key)) return;

        updateSettings({

            [key]: value
        });
    }


    // ==================================================
    // GAME INITIALIZATION
    // ==================================================

    async _play() {

        if (!setAppState(AppState.LOADING)) return;

        try {

            await this._startGame();

            setAppState(AppState.PLAYING);

        } catch (error) {

            console.error(

                'Game initialization failed:',

                error
            );

            setAppState(AppState.ERROR);
        }
    }


    // ==================================================
    // APPLICATION STATE
    // ==================================================

    _renderAppState() {

        const state = getAppState();

        const visible = [

            AppState.BOOT,

            AppState.MAIN_MENU,

            AppState.LOADING,

            AppState.ERROR

        ].includes(state);

        if (visible) {

            this._view.show();

        } else {

            this._view.hide();
        }

        this._view.setPlayEnabled(

            state === AppState.MAIN_MENU
        );

        this._view.setReloadVisible(

            state === AppState.ERROR
        );

        switch (state) {

            case AppState.LOADING:

                this._view.setStatus(

                    translate('menu.loading')
                );

                break;

            case AppState.ERROR:

                this._view.setStatus(

                    translate('menu.loadError')
                );

                break;

            default:

                this._view.setStatus('');

                break;
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        for (const unsubscribe of this._subscriptions) {

            unsubscribe();
        }

        this._subscriptions = [];

        this._view.destroy();

        this._initialized = false;
    }
}