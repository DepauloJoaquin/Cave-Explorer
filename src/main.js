import './styles/pauseConfirmation.css';

import './styles/gameHud.css';
import './styles/deathScreen.css';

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

import {
    MenuMusicPlayer
} from './audio/menu/MenuMusicPlayer.js';

import {
    MenuSfxPlayer
} from './audio/menu/MenuSfxPlayer.js';

import {
    MenuAudioController
} from './audio/menu/MenuAudioController.js';

import {
    StaticBackground
} from './ui/menu/background/StaticBackground.js';

import {
    VideoBackground
} from './ui/menu/background/VideoBackground.js';

import {
    MenuBackgroundController
} from './ui/menu/background/MenuBackgroundController.js';

import {
    CinematicModeController
} from './ui/CinematicModeController.js';

import menuTheme
    from './assets/menu/music/menu_theme.ogg?url';

import menuBackgroundVideo
    from './assets/menu/background/gameplay.webm?url';

import menuBackgroundImage
    from './assets/menu/background/gameplay.webp?url';


// ==================================================
// INITIALIZATION
// ==================================================

initPreferences();

initI18n();

initDomTranslator();

const menuRoot =
    document.querySelector('#main-menu');


// ==================================================
// CINEMATIC MODE
// ==================================================

const cinematicModeController =
    new CinematicModeController(
        document.body
    );

cinematicModeController.init();


// ==================================================
// MENU BACKGROUND
// ==================================================

const backgroundRoot =
    menuRoot.querySelector('.menu-background');

const staticBackground = new StaticBackground(

    menuBackgroundImage
);

const videoBackground = new VideoBackground(

    menuBackgroundVideo
);

const menuBackgroundController =
    new MenuBackgroundController(

        backgroundRoot,

        {

            staticBackground,

            videoBackground
        }
    );

menuBackgroundController.init();


// ==================================================
// MENU AUDIO
// ==================================================

const menuMusicPlayer = new MenuMusicPlayer(

    menuTheme
);

const menuSfxPlayer = new MenuSfxPlayer();

const menuAudioController = new MenuAudioController(

    menuMusicPlayer,

    menuSfxPlayer,

    menuRoot
);

menuAudioController.init();

menuAudioController.activate();


// ==================================================
// SHARED SETTINGS
// ==================================================

const settingsView = new SettingsView(

    document.querySelector('#main-settings-host')
);

const settingsController = new SettingsController(

    settingsView,

    {

        onTestSound: () => {

            menuAudioController.playSfx(
                'ui_select'
            );
        }
    }
);

settingsController.init();


// ==================================================
// LAZY GAME INITIALIZATION
// ==================================================

async function startGame() {

    await menuAudioController.deactivate();

    try {

        await import('./gameRuntime.js');

    } catch (error) {

        menuAudioController.activate();

        throw error;
    }
}


// ==================================================
// MAIN MENU
// ==================================================

const mainMenuView = new MainMenuView(

    menuRoot
);

const mainMenuController = new MainMenuController(

    mainMenuView,

    startGame
);

mainMenuController.init();

setAppState(AppState.MAIN_MENU);