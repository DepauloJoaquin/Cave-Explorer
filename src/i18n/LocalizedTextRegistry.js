import { translate } from './i18n.js';

export class LocalizedTextRegistry {

    constructor() {

        this._bindings = new Map();
    }

    bind(element, key, params = {}) {

        this._bindings.set(element, {
            key,
            params
        });

        this._translate(element);
    }

    unbind(element) {

        this._bindings.delete(element);
    }

    refresh() {

        for (const element of this._bindings.keys()) {

            this._translate(element);
        }
    }

    _translate(element) {

        const binding = this._bindings.get(element);

        if (!binding) return;

        const { key, params } = binding;

        element.textContent = translate(
            key,
            params
        );
    }

    clear() {

        this._bindings.clear();
    }
}