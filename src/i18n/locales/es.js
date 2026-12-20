import enemiesTranslations from './enemies/es.js';
import settingsTranslations from './settings/es.js';
import toolsTranslations from './tools/es.js';

export default {

    menu: {
        play: 'Jugar',
        settings: 'Opciones',
        controls: 'Controles',
        credits: 'Créditos',
        back: 'Volver',
        resume: 'Continuar',
        mainMenu: 'Menú principal',
        language: 'Idioma',
        tagline: 'Lo desconocido está debajo.',
        loading: 'Preparando expedición...',
        loadError: 'No se pudo iniciar el juego. Recargá la página.',
        subtitle: 'Exploración subterránea',
        showFps: 'Mostrar FPS',
        music: 'Música',
        projectDescription: 'Proyecto independiente de exploración y simulación de elementos.',
        indieProject: 'Proyecto independiente',
        reload: 'Recargar página'
    },

    hud: {
        exploration: 'Exploración',
        health: 'Vitalidad',
        kills: 'Bajas',
        enemies: 'Criaturas',
        chunks: 'chunks',
        proceduralWorld: 'Mundo procedural',
        seed: 'Semilla',
        chunkCount: '{count} chunks'
    },

    controls: {
        title: 'Controles',
        movement: 'Movimiento',
        shootWeapon: 'Click izq: disparar arma',
        shootElement: 'Click der: disparar elemento',
        ability: '1–0 / Q E: habilidad',
        switchWeapon: 'X: cambiar arma',
        sound: 'N: sonido',
        fullscreen: 'F: pantalla completa',
        pause: 'Esc: menú'
    },

    weapons: {
        shotgun: 'Escopeta',
        ar15: 'AR-15',
        toggle: 'Cambiar arma (X)'
    },

    death: {
        title: 'Te alcanzaron',
        restarting: 'Reiniciando la simulación',
        kills: 'Bajas: {count}'
    },

    audio: {
        sound: 'Sonido',
        enabled: 'Activado',
        disabled: 'Desactivado',
        toggleSound: 'Sonido (N)'
    },

    accessibility: {
        game: 'Juego de exploración de cuevas'
    },

    settings: settingsTranslations,

    tools: toolsTranslations,

    enemies: enemiesTranslations
};