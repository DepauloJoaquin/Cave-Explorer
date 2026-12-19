import {
    translate,
    getLanguage
} from './i18n.js';


// ==================================================
// CONSTANTS
// ==================================================

const ELEMENT_PREFIX = 'element:';

const DEBUG_LABELS = Object.freeze({

    g: 'cells',
    c: 'chunks',
    m: 'meshing'
});


// ==================================================
// LOCALIZATION HELPERS
// ==================================================

function translateOrFallback(
    key,
    fallback,
    params = {}
) {

    const value = translate(key, params);

    return value === key
        ? fallback
        : value;
}


function isElementTool(tool) {

    return Boolean(
        tool?.element ||
        tool?.id?.startsWith(ELEMENT_PREFIX)
    );
}


function getElementKey(tool) {

    return tool.element?.key
        ?? tool.id.slice(ELEMENT_PREFIX.length);
}


function getToolTranslationPath(tool) {

    if (isElementTool(tool)) {

        return `tools.elements.${getElementKey(tool)}`;
    }

    return `tools.general.${tool.id}`;
}


// ==================================================
// INTERFACE TEXT
// ==================================================

export function toolText(key) {

    return translateOrFallback(
        `tools.ui.${key}`,
        key
    );
}


// ==================================================
// TOOL NAMES
// ==================================================

export function getToolName(tool) {

    if (!tool) {

        return toolText('empty');
    }

    const path = getToolTranslationPath(tool);

    return translateOrFallback(

        `${path}.name`,

        tool.name ?? tool.id
    );
}


// ==================================================
// SHORT TOOL NAMES
// ==================================================

export function getShortToolName(tool) {

    if (!tool) return '—';

    const path = getToolTranslationPath(tool);

    return translateOrFallback(

        `${path}.shortName`,

        getToolName(tool).split(' ')[0]
    );
}


// ==================================================
// TOOL DESCRIPTIONS
// ==================================================

export function getToolDescription(tool) {

    if (!tool) return '';

    if (tool.element) {

        return getElementDescription(tool.element);
    }

    const path = getToolTranslationPath(tool);

    const fallback = getLanguage() === 'en'

        ? tool.descriptionEn ?? getToolName(tool)

        : tool.description ?? '';

    return translateOrFallback(

        `${path}.description`,

        fallback
    );
}


function getElementDescription(element) {

    const name = getElementName(element)
        .toLowerCase();

    const isSolid = element.state === 'solid';

    const key = isSolid

        ? 'tools.descriptions.place'

        : 'tools.descriptions.spawn';

    return translateOrFallback(

        key,

        `${name} (${element.temp} °C)`,

        {
            name,
            temp: element.temp
        }
    );
}


// ==================================================
// TOOL GROUPS
// ==================================================

export function getToolGroupName(group) {

    if (!group) return '';

    return translateOrFallback(

        `tools.groups.${group.id}`,

        group.name ?? group.id
    );
}


// ==================================================
// DEBUG CONTROLS
// ==================================================

export function getDebugLabel(label, key) {

    const translationKey =
        DEBUG_LABELS[key];

    return translationKey

        ? toolText(translationKey)

        : label;
}


// ==================================================
// ELEMENT NAMES
// ==================================================

export function getElementName(element) {

    if (!element) {

        return toolText('air');
    }

    if (!element.key) {

        return element.name ?? toolText('air');
    }

    return translateOrFallback(

        `tools.elements.${element.key}.name`,

        element.name ?? element.key
    );
}