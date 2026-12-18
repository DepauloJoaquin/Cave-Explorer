
export class MainMenuView {

    constructor(root) {
        this._root = root;

        this._screens = root.querySelectorAll(
            '[data-screen]'
        );

        this._languageButtons = root.querySelectorAll(
            '[data-language]'
        );

        this._settingInputs = root.querySelectorAll(
            '[data-setting]'
        );

        this._playButton = root.querySelector('#play-button');

        this._status = root.querySelector('#menu-status');

        this._reloadButton = root.querySelector(
            '[data-action="reload"]'
        );

        this._events = new AbortController();
    }

    bindActions(handler) {
        this._root.addEventListener('click', (event) => {

            const button = event.target.closest(
                '[data-action]'
            );

            if (!button || button.disabled) return;

            handler(button.dataset.action);

        }, {
            signal: this._events.signal
        });
    }

    bindLanguage(handler) {
        this._root.addEventListener('click', (event) => {

            const button = event.target.closest(
                '[data-language]'
            );

            if (!button || button.disabled) return;

            handler(button.dataset.language);

        }, {
            signal: this._events.signal
        });
    }

    bindSettings(handler) {
        this._root.addEventListener('change', (event) => {

            const input = event.target;

            if (!input.matches('[data-setting]')) return;

            handler(
                input.dataset.setting,
                input.checked
            );

        }, {
            signal: this._events.signal
        });
    }

    showScreen(screen) {
        for (const element of this._screens) {

            element.hidden =
                element.dataset.screen !== screen;

        }
    }

    setLanguage(language) {
        for (const button of this._languageButtons) {

            const active =
                button.dataset.language === language;

            button.classList.toggle('active', active);

            button.setAttribute(
                'aria-pressed',
                String(active)
            );

        }
    }

    setSettings(settings) {
        for (const input of this._settingInputs) {

            input.checked = Boolean(
                settings[input.dataset.setting]
            );

        }
    }

    setStatus(message) {
        this._status.textContent = message;
    }

    setPlayEnabled(enabled) {
        this._playButton.disabled = !enabled;
    }

    setReloadVisible(visible) {
        this._reloadButton.hidden = !visible;
    }

    show() {
        this._root.hidden = false;
    }

    hide() {
        this._root.hidden = true;
    }

    destroy() {
        this._events.abort();
    }
}
