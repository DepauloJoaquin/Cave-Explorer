import {
    translate,
    getLanguage,
    onLanguageChange
} from './i18n.js';

let unsubscribeLanguage = null;

export function initDomTranslator() {
    if (unsubscribeLanguage) return;

    translateDocument();

    unsubscribeLanguage = onLanguageChange(() => {
        translateDocument();
    });

    document.documentElement.classList.remove('i18n-loading');
}

export function translateDocument() {
    document.documentElement.lang = getLanguage();

    translateTextContent();
    translateTitles();
    translateAriaLabels();
}

function translateTextContent() {
    const elements = document.querySelectorAll('[data-i18n]');

    for (const element of elements) {
        element.textContent = translate(element.dataset.i18n);
    }
}

function translateTitles() {
    const elements = document.querySelectorAll('[data-i18n-title]');

    for (const element of elements) {
        element.title = translate(element.dataset.i18nTitle);
    }
}

function translateAriaLabels() {
    const elements = document.querySelectorAll('[data-i18n-aria]');

    for (const element of elements) {
        element.setAttribute(
            'aria-label',
            translate(element.dataset.i18nAria)
        );
    }
}

export function destroyDomTranslator() {
    unsubscribeLanguage?.();
    unsubscribeLanguage = null;
}