import enemiesTranslations from './enemies/en.js';
import settingsTranslations from './settings/en.js';
import toolsTranslations from './tools/en.js';

export default {

    menu: {
        play: 'Play',
        settings: 'Settings',
        controls: 'Controls',
        credits: 'Credits',
        back: 'Back',
        resume: 'Resume',
        mainMenu: 'Main menu',
        language: 'Language',
        tagline: 'The unknown lies below.',
        loading: 'Preparing expedition...',
        loadError: 'Could not start the game. Reload the page.',
        subtitle: 'Subterranean exploration',
        showFps: 'Show FPS',
        music: 'Music',
        projectDescription: 'Independent exploration and element simulation project.',
        indieProject: 'Independent project',
        reload: 'Reload page'
    },

    hud: {
        exploration: 'Exploration',
        health: 'Health',
        kills: 'Kills',
        enemies: 'Creatures',
        chunks: 'chunks',
        proceduralWorld: 'Procedural world',
        seed: 'Seed',
        chunkCount: '{count} chunks'
    },

    controls: {
        title: 'Controls',
        movement: 'Movement',
        shootWeapon: 'Left click: fire weapon',
        shootElement: 'Right click: fire element',
        ability: '1–0 / Q E: ability',
        switchWeapon: 'X: switch weapon',
        sound: 'N: sound',
        fullscreen: 'F: fullscreen',
        pause: 'Esc: menu'
    },

    weapons: {
        shotgun: 'Shotgun',
        ar15: 'AR-15',
        toggle: 'Switch weapon (X)'
    },

    death: {
        title: 'They got you',
        restarting: 'Restarting simulation',
        kills: 'Kills: {count}'
    },

    audio: {
        sound: 'Sound',
        enabled: 'ON',
        disabled: 'OFF',
        toggleSound: 'Sound (N)'
    },

    accessibility: {
        game: 'Cave exploration game'
    },

    settings: settingsTranslations,

    tools: toolsTranslations,

    enemies: enemiesTranslations
};