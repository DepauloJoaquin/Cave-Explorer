import {
    translate,
    getLanguage,
    getAvailableLanguages,
    setLanguage,
    onLanguageChange
} from '../../i18n/i18n.js';


const LANGUAGE_NAMES = Object.freeze({

    es: 'Español',

    en: 'English'
});


export class LanguageSettingsView {

    constructor(root) {

        this.root = root;

        this.buttons = new Map();

        this.abortController = new AbortController();

        this.build();

        this.unsubscribeLanguage = onLanguageChange(
            () => this.refresh()
        );

        this.refresh();
    }


    // ==================================================
    // BUILD
    // ==================================================

    build() {

        this.element = document.createElement('div');

        this.element.className = 'language-settings';

        this.heading = document.createElement('h3');

        this.description = document.createElement('p');

        this.description.className =
            'language-settings-description';

        const group = document.createElement('div');

        group.className = 'language-settings-options';

        group.setAttribute('role', 'group');


        for (const id of getAvailableLanguages()) {

            const button = document.createElement('button');

            button.type = 'button';
            button.dataset.hover = 'on';
            button.dataset.sound = 'ui_select';

            button.className = 'language-settings-option';

            button.lang = id;

            button.textContent = LANGUAGE_NAMES[id] ?? id;

            button.dataset.languageOption = id;

            button.setAttribute('aria-pressed', 'false');

            button.addEventListener(

                'click',

                () => setLanguage(id),

                {
                    signal: this.abortController.signal
                }
            );

            this.buttons.set(id, button);

            group.appendChild(button);
        }

        this.group = group;

        this.element.append(

            this.heading,

            this.description,

            group
        );

        this.root.appendChild(this.element);
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refresh() {

        const language = getLanguage();

        const title = translate(
            'settings.language.title'
        );

        this.heading.textContent = title;

        this.group.setAttribute('aria-label', title);

        this.description.textContent = translate(
            'settings.language.description'
        );


        for (const [id, button] of this.buttons) {

            const active = id === language;

            button.classList.toggle('active', active);

            button.setAttribute(

                'aria-pressed',

                String(active)
            );
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        this.unsubscribeLanguage?.();

        this.unsubscribeLanguage = null;

        this.buttons.clear();

        this.element.remove();
    }
}