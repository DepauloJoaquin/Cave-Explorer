import {
    SETTINGS_SCHEMA,
    SETTINGS_TABS,
    CONTROLS_SCHEMA
} from './settingsSchema.js';

import {
    SettingsControlFactory
} from './SettingsControlFactory.js';

export class SettingsView {

    constructor(root) {

        this.root = root;

        this.controls = new Map();

        this.sections = new Map();

        this.tabButtons = new Map();

        this.controlFactory = new SettingsControlFactory(
            this.controls
        );

        this.tab = 'graphics';

        this.abortController = new AbortController();
    }

    build(actions = {}) {

        this.root.replaceChildren();

        this.controls.clear();
        this.sections.clear();
        this.tabButtons.clear();

        this.root.classList.add('settings-view');

        this.gpuLabel = document.createElement('p');
        this.gpuLabel.className = 'settings-gpu';

        this.nav = document.createElement('nav');
        this.nav.className = 'pause-tabs settings-tabs';
        this.nav.setAttribute('role', 'tablist');

        this.body = document.createElement('div');
        this.body.className = 'pause-body settings-body';

        this.footer = document.createElement('footer');
        this.footer.className = 'settings-footer';

        this.layout = document.createElement('div');

        this.layout.className = 'settings-layout';

        this.layout.append(
            this.nav,
            this.body
        );

        this.root.append(
            this.gpuLabel,
            this.layout,
            this.footer
        );

        for (const tab of SETTINGS_TABS) {

            this.createTab(tab);

            const section = tab.id === 'controls'
                ? this.buildControls()
                : this.buildSection(tab.id, actions);

            const heading = document.createElement('h2');

            heading.className = 'settings-category-title';

            heading.textContent = tab.label;

            section.prepend(heading);

            this.sections.set(tab.id, section);

            this.body.appendChild(section);
        }

        this.addActionButton(
            this.sections.get('camera'),
            'Restablecer cámara',
            actions.resetCamera
        );

        this.addActionButton(
            this.sections.get('particles'),
            'Restablecer partículas',
            actions.resetParticles
        );

        if (actions.testSound) {

            this.addActionButton(
                this.sections.get('sound'),
                'Probar sonido',
                actions.testSound,
                'none'
            );
        }

        this.addActionButton(
            this.footer,
            'Restablecer valores',
            actions.resetAll
        );

        this.showTab(this.tab);
    }

    createTab(tab) {

        const button = document.createElement('button');

        button.type = 'button';
        button.textContent = tab.label;
        button.dataset.category = tab.id;

        button.setAttribute('role', 'tab');

        button.addEventListener(
            'click',
            () => this.showTab(tab.id),
            {
                signal: this.abortController.signal
            }
        );

        this.tabButtons.set(tab.id, button);

        this.nav.appendChild(button);
    }

    buildSection(category, actions) {

        const schema = SETTINGS_SCHEMA[category];

        if (!schema) {
            throw new Error(
                `Unknown settings category: ${category}`
            );
        }

        const section = this.createSection();

        for (const group of schema) {

            this.createGroup(section, group.label);

            for (const definition of group.controls) {

                this.controlFactory.createControl(
                    section,
                    definition,
                    actions
                );
            }
        }

        return section;
    }

    buildControls() {

        const section = this.createSection();

        const list = document.createElement('dl');

        list.className = 'pause-keys';

        for (const control of CONTROLS_SCHEMA) {

            const dt = document.createElement('dt');

            dt.textContent = control.keys;

            const dd = document.createElement('dd');

            dd.textContent = control.description;

            list.append(dt, dd);
        }

        section.appendChild(list);

        return section;
    }

    createSection() {

        const section = document.createElement('section');

        section.className = 'pause-section settings-section';

        section.setAttribute('role', 'tabpanel');

        return section;
    }

    createGroup(parent, label) {

        const title = document.createElement('h3');

        title.textContent = label;

        parent.appendChild(title);
    }

    addActionButton(
        parent,
        label,
        action,
        sound = 'ui_back'
    ) {

        if (!parent || typeof action !== 'function') {
            return;
        }

        const wrapper = document.createElement('div');

        wrapper.className = 'pause-reset';

        const button = document.createElement('button');

        button.type = 'button';

        button.className = 'pause-btn ghost';

        button.dataset.sound = sound;

        if (sound === 'none') {
            button.dataset.hover = 'on';
        }

        button.textContent = label;

        button.addEventListener(
            'click',
            action,
            {
                signal: this.abortController.signal
            }
        );

        wrapper.appendChild(button);

        parent.appendChild(wrapper);
    }

    showTab(id) {

        if (!this.sections.has(id)) return;

        this.tab = id;

        for (const [tabId, button] of this.tabButtons) {

            const active = tabId === id;

            button.classList.toggle('active', active);

            button.setAttribute(
                'aria-selected',
                String(active)
            );
        }

        for (const [sectionId, section] of this.sections) {

            section.hidden = sectionId !== id;
        }

        this.body.scrollTop = 0;
    }

    refresh(settings) {

        for (const refreshControl of this.controls.values()) {

            refreshControl();
        }

        this.setGpu(settings.gpu);

        this.dim(
            'rtxQuality',
            !settings.rtx
        );

        this.dim(
            'sharpness',
            settings.upscaler === 'nearest'
        );
    }

    setGpu(gpu) {

        if (!gpu) {

            this.gpuLabel.textContent = '';

            this.gpuLabel.hidden = true;

            return;
        }

        this.gpuLabel.hidden = false;

        const recommendation = gpu.tier === 'integrada'
            ? ' (preset recomendado: Bajo)'
            : '';

        this.gpuLabel.textContent =
            `GPU: ${gpu.name} · ${gpu.tier}${recommendation}`;
    }

    dim(key, disabled) {

        const rows = this.root.querySelectorAll(
            '.pause-row'
        );

        for (const row of rows) {

            if (row.dataset.key !== key) continue;

            row.classList.toggle(
                'dimmed',
                disabled
            );
        }
    }

    destroy() {

        this.abortController.abort();

        this.controls.clear();

        this.sections.clear();

        this.tabButtons.clear();

        this.root.replaceChildren();
    }
}