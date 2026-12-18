import es from './locales/es.js';
import en from './locales/en.js';

import {
    settings,
    updateSettings,
    onSettingsChange
} from '../core/settings.js';

const DEFAULT_LANGUAGE = 'en';

const dictionaries = Object.freeze({
    es,
    en
});

const listeners = new Set();

let currentLanguage = DEFAULT_LANGUAGE;
let unsubscribeSettings = null;

export function initI18n() {
    if (unsubscribeSettings) return;

    currentLanguage = normalizeLanguage(settings.language);

    unsubscribeSettings = onSettingsChange((newSettings) => {
        const nextLanguage = normalizeLanguage(
            newSettings.language
        );

        if (nextLanguage === currentLanguage) return;

        currentLanguage = nextLanguage;

        notifyListeners();
    });
}

export function getLanguage() {
    return currentLanguage;
}

export function getAvailableLanguages() {
    return Object.keys(dictionaries);
}

export function setLanguage(language) {
    if (!Object.hasOwn(dictionaries, language)) {
        console.warn(`Unsupported language: ${language}`);
        return;
    }

    if (language === currentLanguage) return;

    updateSettings({ language });
}

export function translate(key, params = {}) {
    const value =
        resolveKey(dictionaries[currentLanguage], key) ??
        resolveKey(dictionaries[DEFAULT_LANGUAGE], key);

    if (typeof value !== 'string') {
        console.warn(`Missing translation: ${key}`);
        return key;
    }

    return value.replace(/\{(\w+)\}/g, (match, param) => {
        return Object.hasOwn(params, param)
            ? String(params[param])
            : match;
    });
}

export function onLanguageChange(listener) {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

function notifyListeners() {
    for (const listener of listeners) {
        listener(currentLanguage);
    }
}

function normalizeLanguage(language) {
    return Object.hasOwn(dictionaries, language)
        ? language
        : DEFAULT_LANGUAGE;
}

function resolveKey(dictionary, key) {
    return key.split('.').reduce(
        (value, part) => value?.[part],
        dictionary
    );
}