import {
    initPreferences
} from './core/settings.js';

import {
    initI18n
} from './i18n/i18n.js';

import {
    initDomTranslator
} from './i18n/domTranslator.js';

import {
    AppState,
    setAppState
} from './core/appState.js';

import {
    MainMenuView
} from './ui/menu/MainMenuView.js';

import {
    MainMenuController
} from './ui/menu/MainMenuController.js';

import {
    SettingsView
} from './ui/settings/SettingsView.js';

import {
    SettingsController
} from './ui/settings/SettingsController.js';

initPreferences();

initI18n();

initDomTranslator();

// --------------------------------------------------
// CONFIGURACIÓN DEL MENÚ PRINCIPAL
// --------------------------------------------------

const settingsView = new SettingsView(

    document.querySelector('#main-settings-host')

);

const settingsController = new SettingsController(

    settingsView

);

settingsController.init();

// --------------------------------------------------
// CARGA DIFERIDA DEL JUEGO
// --------------------------------------------------

async function startGame() {

    await import('./gameRuntime.js');

}

// --------------------------------------------------
// MENÚ PRINCIPAL
// --------------------------------------------------

const mainMenuView = new MainMenuView(

    document.querySelector('#main-menu')

);

const mainMenuController = new MainMenuController(

    mainMenuView,

    startGame

);

mainMenuController.init();

setAppState(AppState.MAIN_MENU);