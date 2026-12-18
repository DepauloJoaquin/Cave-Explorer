import {
    settings,
    updateSettings
} from '../../core/settings.js';

export class SettingsControlFactory {

    constructor(controls, textRegistry) {

    this._controls = controls;

    this._textRegistry = textRegistry;
    }


    _setText(element, text) {

    if (
        typeof text === 'string' &&
        text.startsWith('settings.') &&
        this._textRegistry
    ) {

        this._textRegistry.bind(
            element,
            text
        );

        return;
    }

    element.textContent = text ?? '';
    }
    
    createRow(parent, label, hint, key) {

    const row = document.createElement('label');

    row.className = 'pause-row';

    row.dataset.key = key;

    const text = document.createElement('span');

    text.className = 'pause-label';

    const title = document.createElement('span');

    title.className = 'settings-control-label';

    this._setText(title, label);

    text.appendChild(title);

    if (hint) {

        const small = document.createElement('small');

        this._setText(small, hint);

        text.appendChild(small);
    }

    row.appendChild(text);

    parent.appendChild(row);

    return row;
    }

    createSelect(
        parent,
        key,
        label,
        options,
        onChange = null,
        hint = null
    ) {

        const row = this.createRow(
            parent, label, hint, key
        );

        const select = document.createElement('select');

        for (const item of options) {

            const option = document.createElement('option');

            option.value = String(item.value);
            this._setText(option, item.label);
            option.disabled = Boolean(item.disabled);

            select.appendChild(option);
        }

        const numeric =
            typeof options[0].value === 'number';

        select.addEventListener('change', () => {

            const value = numeric
                ? Number(select.value)
                : select.value;

            if (onChange) {
                onChange(value);
            } else {
                updateSettings({ [key]: value });
            }
        });

        row.appendChild(select);

        this._controls.set(key, () => {
            select.value = String(settings[key]);
        });

        return row;
    }

    createToggle(parent, key, label, hint = null) {

        const row = this.createRow(
            parent, label, hint, key
        );

        row.classList.add('pause-toggle');

        const input = document.createElement('input');

        input.type = 'checkbox';
        input.setAttribute('role', 'switch');

        input.addEventListener('change', () => {
            updateSettings({
                [key]: input.checked
            });
        });

        row.appendChild(input);

        this._controls.set(key, () => {
            input.checked = Boolean(settings[key]);
        });

        return row;
    }

    createSlider(
        parent,
        key,
        label,
        min,
        max,
        step,
        format,
        hint = null,
        { commit = false } = {}
    ) {

        const row = this.createRow(
            parent, label, hint, key
        );

        const wrap = document.createElement('span');

        wrap.className = 'pause-slider';

        const input = document.createElement('input');

        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = step;

        const output = document.createElement('output');

        input.addEventListener('input', () => {

            const value = Number(input.value);

            output.textContent = format(value);

            if (!commit) {
                updateSettings({ [key]: value });
            }
        });

        if (commit) {
            input.addEventListener('change', () => {
                updateSettings({
                    [key]: Number(input.value)
                });
            });
        }

        wrap.append(input, output);
        row.appendChild(wrap);

        this._controls.set(key, () => {
            input.value = settings[key];

            output.textContent = format(
                Number(settings[key])
            );
        });

        return row;
    }

    createControl(parent, definition, actions = {}) {

    const {
        type,
        key,
        label,
        hint
    } = definition;

    switch (type) {

        case 'select': {

            const action = definition.action
                ? actions[definition.action]
                : null;

            if (
                definition.action &&
                typeof action !== 'function'
            ) {
                throw new Error(
                    `Unknown settings action: ${definition.action}`
                );
            }

            return this.createSelect(
                parent,
                key,
                label,
                definition.options,
                action,
                hint
            );
        }

        case 'toggle':

            return this.createToggle(
                parent,
                key,
                label,
                hint
            );

        case 'slider':

            return this.createSlider(
                parent,
                key,
                label,
                definition.min,
                definition.max,
                definition.step,
                definition.format,
                hint,
                {
                    commit: definition.commit ?? false
                }
            );

        default:

            throw new Error(
                `Unknown settings control type: ${type}`
            );
    }
}
}