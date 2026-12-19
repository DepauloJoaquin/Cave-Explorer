import {
    getLanguage
} from './i18n.js';


const TOOL_NAMES_EN = {

    'element:water': 'Water',
    'element:lava': 'Lava',
    'element:acid': 'Acid',
    'element:oil': 'Oil',
    'element:salt': 'Salt',
    'element:ice': 'Ice',
    'element:sand': 'Sand',
    'element:brine': 'Salt water',
    'element:molten_iron': 'Molten iron',
    'element:molten_glass': 'Molten glass',
    'element:co2': 'CO2',
    'element:acid_gas': 'Acid gas',
    'element:hydrogen': 'Hydrogen',
    'element:deep_rock': 'Granite',
    'element:dry_ice': 'Dry ice',
    'element:ore': 'Ore',

    explosion: 'Grenade',
    shotgun: 'Shotgun',
    ar15: 'AR15',
    cold: 'Freeze',
    heat: 'Heat',
    erase: 'Disintegrate'
};


const SHORT_NAMES_ES = {

    'element:acid': 'Ácido',
    'element:brine': 'Salada',
    'element:molten_iron': 'Hierro f.',
    'element:molten_glass': 'Vidrio f.',
    'element:co2': 'CO2',
    'element:acid_gas': 'Gas ácido',
    'element:hydrogen': 'Hidróg.',
    'element:deep_rock': 'Granito',
    'element:dry_ice': 'H. seco',
    'element:ore': 'Veta',

    explosion: 'Granada',
    shotgun: 'Escopeta',
    ar15: 'AR15',
    erase: 'Desintegr.'
};


const SHORT_NAMES_EN = {

    'element:brine': 'Brine',
    'element:molten_iron': 'M. iron',
    'element:molten_glass': 'M. glass',
    'element:acid_gas': 'Acid gas',
    'element:hydrogen': 'Hydrogen',
    'element:dry_ice': 'Dry ice',

    erase: 'Erase'
};


const GROUP_NAMES_EN = {

    'Líquidos': 'Liquids',
    'Sólidos': 'Solids',
    'Polvos': 'Powders',
    'Gases': 'Gases',
    'Herramientas': 'Tools',
    'Armas': 'Weapons',
    'Elementos': 'Elements',
    'Temperatura': 'Temperature',
    'Vista': 'View'
};


const UI_TEXT = {

    es: {

        title: 'Herramientas',

        collapse: 'Mostrar u ocultar (T)',

        brush: 'Pincel',

        probe: 'Bajo el cursor',

        air: 'Aire',

        view: 'Vista',

        empty: 'Vacía',

        key: 'tecla',

        assign: 'para guardar',

        hotbarHint:
            '1–0: habilidad · Shift + número: guardar habilidad',

        toolHint:
            'Click derecho: disparar · Q/E: cambiar · ' +
            'Rueda: caudal · T: ocultar',

        cinematicOn: 'Modo cinematográfico activado',

        cinematicOff: 'Modo cinematográfico desactivado',

        cells: 'Grilla de celdas',

        chunks: 'Chunks',

        meshing: 'Greedy meshing'
    },

    en: {

        title: 'Tools',

        collapse: 'Show or hide (T)',

        brush: 'Brush',

        probe: 'Under cursor',

        air: 'Air',

        view: 'View',

        empty: 'Empty',

        key: 'key',

        assign: 'to assign',

        hotbarHint:
            '1–0: ability · Shift + number: assign ability',

        toolHint:
            'Right click: fire · Q/E: switch · ' +
            'Wheel: flow · T: hide',

        cinematicOn: 'Cinematic mode enabled',

        cinematicOff: 'Cinematic mode disabled',

        cells: 'Cell grid',

        chunks: 'Chunks',

        meshing: 'Greedy meshing'
    }
};


export function toolText(key) {

    const language = getLanguage();

    return UI_TEXT[language]?.[key]
        ?? UI_TEXT.en[key]
        ?? key;
}


export function getToolName(tool) {

    if (!tool) return toolText('empty');

    if (getLanguage() === 'en') {

        return TOOL_NAMES_EN[tool.id]
            ?? tool.name;
    }

    return tool.name;
}


export function getShortToolName(tool) {

    if (!tool) return '—';

    const dictionary = getLanguage() === 'en'

        ? SHORT_NAMES_EN

        : SHORT_NAMES_ES;

    return dictionary[tool.id]
        ?? getToolName(tool).split(' ')[0];
}


export function getToolDescription(tool) {

    if (!tool) return '';

    if (getLanguage() === 'en') {

        return tool.descriptionEn
            ?? getToolName(tool);
    }

    return tool.description ?? '';
}


export function getToolGroupName(group) {

    if (getLanguage() === 'en') {

        return GROUP_NAMES_EN[group.name]
            ?? group.name;
    }

    return group.name;
}


export function getDebugLabel(label, key) {

    const labels = {

        g: 'cells',

        c: 'chunks',

        m: 'meshing'
    };

    return labels[key]

        ? toolText(labels[key])

        : label;
}


export function getElementName(element) {

    if (!element) return toolText('air');

    if (getLanguage() === 'en') {

        const id = String(element.id ?? '');

        const name = element.name ?? '';

        return TOOL_NAMES_EN[id]

            ?? TOOL_NAMES_EN[`element:${id}`]

            ?? {

                Agua: 'Water',
                Lava: 'Lava',
                'Ácido': 'Acid',
                Arena: 'Sand',
                Hielo: 'Ice',
                Aceite: 'Oil',
                Sal: 'Salt',
                Aire: 'Air'

            }[name]

            ?? name;
    }

    return element.name;
}