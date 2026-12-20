import '../../styles/languageSettings.css';

import { translate, getLanguage, onLanguageChange } from '../../i18n/i18n.js';

import { LanguageSettingsView } from './LanguageSettingsView.js';
import {
    SETTINGS_SCHEMA,
    SETTINGS_TABS,
    CONTROLS_SCHEMA
} from './settingsSchema.js';

import {
    SettingsControlFactory
} from './SettingsControlFactory.js';

import {
    LocalizedTextRegistry
} from '../../i18n/LocalizedTextRegistry.js';

export class SettingsView {

    constructor(root) {

        this.root = root;

        this.controls = new Map();

        this.sections = new Map();

        this.tabButtons = new Map();

        this.textRegistry = new LocalizedTextRegistry();

        this.controlFactory = new SettingsControlFactory(
            this.controls,
            this.textRegistry
        );

        this.tab = 'graphics';

        this.languageView = null;

        this.unsubscribeLanguage = null;

        this.abortController = new AbortController();
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    _setText(element, text) {

        if (
            typeof text === 'string' &&
            text.startsWith('settings.')
        ) {

            this.textRegistry.bind(
                element,
                text
            );

            return;
        }

        element.textContent = text ?? '';
    }

    refreshLanguage() {

    this.textRegistry.refresh();

    this.setGpu(this.gpu);
}


    // ==================================================
    // BUILD
    // ==================================================

    build(actions = {}) {

        this.languageView?.destroy();

        this.unsubscribeLanguage?.();

        this.textRegistry.clear();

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

        const tabs = [
            ...SETTINGS_TABS,
            {
                id: 'language',
                label: 'settings.tabs.language'
            }
        ];

        for (const tab of tabs) {

            this.createTab(tab);

            const section = tab.id === 'language'

                ? this.buildLanguage()

                : tab.id === 'controls'

                    ? this.buildControls()

                    : this.buildSection(tab.id, actions);

            const heading = document.createElement('h2');

            heading.className = 'settings-category-title';

            this._setText(
                heading,
                tab.label
            );

            section.prepend(heading);

            this.sections.set(
                tab.id,
                section
            );

            this.body.appendChild(section);
        }

        this.addActionButton(

            this.sections.get('camera'),

            'settings.actions.resetCamera',

            actions.resetCamera
        );

        this.addActionButton(

            this.sections.get('particles'),

            'settings.actions.resetParticles',

            actions.resetParticles
        );

        if (actions.testSound) {

            this.addActionButton(

                this.sections.get('sound'),

                'settings.actions.testSound',

                actions.testSound,

                'none'
            );
        }

        this.addActionButton(

            this.footer,

            'settings.actions.resetAll',

            actions.resetAll
        );

        this.showTab(this.tab);

        this.unsubscribeLanguage = onLanguageChange(
            () => this.refreshLanguage()
        );

        this.refreshLanguage();
    }


    // ==================================================
    // TABS
    // ==================================================

    createTab(tab) {

        const button = document.createElement('button');

        button.type = 'button';

        this._setText(
            button,
            tab.label
        );

        button.dataset.category = tab.id;

        button.setAttribute('role', 'tab');

        button.addEventListener(

            'click',

            () => this.showTab(tab.id),

            {
                signal: this.abortController.signal
            }
        );

        this.tabButtons.set(
            tab.id,
            button
        );

        this.nav.appendChild(button);
    }


    // ==================================================
    // SECTIONS
    // ==================================================

    buildSection(category, actions) {

        const schema = SETTINGS_SCHEMA[category];

        if (!schema) {

            throw new Error(
                `Unknown settings category: ${category}`
            );
        }

        const section = this.createSection();

        for (const group of schema) {

            this.createGroup(
                section,
                group.label
            );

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

    buildLanguage() {

        const section = this.createSection();

        this.languageView =
            new LanguageSettingsView(section);

        return section;
    }


    buildControls() {

        const section = this.createSection();

        const list = document.createElement('dl');

        list.className = 'pause-keys';

        for (const control of CONTROLS_SCHEMA) {

            const dt = document.createElement('dt');

            this._setText(
                dt,
                control.keys
            );

            const dd = document.createElement('dd');

            this._setText(
                dd,
                control.description
            );

            list.append(
                dt,
                dd
            );
        }

        section.appendChild(list);

        return section;
    }

    createSection() {

        const section = document.createElement('section');

        section.className = 'pause-section settings-section';

        section.setAttribute(
            'role',
            'tabpanel'
        );

        return section;
    }

    createGroup(parent, label) {

        const title = document.createElement('h3');

        this._setText(
            title,
            label
        );

        parent.appendChild(title);
    }


    // ==================================================
    // ACTION BUTTONS
    // ==================================================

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

        this._setText(
            button,
            label
        );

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


    // ==================================================
    // NAVIGATION
    // ==================================================

    showTab(id) {

        if (!this.sections.has(id)) return;

        this.tab = id;

        this.footer.hidden =
            id === 'language' || id === 'controls';

        for (const [tabId, button] of this.tabButtons) {

            const active = tabId === id;

            button.classList.toggle(
                'active',
                active
            );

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


    // ==================================================
    // SETTINGS SYNCHRONIZATION
    // ==================================================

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

    this.gpu = gpu;

    if (!gpu) {

        this.gpuLabel.textContent = '';

        this.gpuLabel.hidden = true;

        return;
    }

    this.gpuLabel.hidden = false;

    const tierKeys = {

        integrada: 'settings.gpu.integrated',

        dedicada: 'settings.gpu.dedicated',

        desconocida: 'settings.gpu.unknown'
    };

    const tierKey = tierKeys[gpu.tier];

    const tier = tierKey
        ? translate(tierKey)
        : (gpu.tier ?? translate('settings.gpu.unknown'));

    const recommendation = gpu.tier === 'integrada'

        ? translate('settings.gpu.recommendation')

        : '';

    this.gpuLabel.textContent = translate(

        'settings.gpu.information',

        {
            name: gpu.name ?? '',
            tier,
            recommendation
        }
    );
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


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.languageView?.destroy();

        this.unsubscribeLanguage?.();

        this.languageView = null;

        this.unsubscribeLanguage = null;

        this.abortController.abort();

        this.textRegistry.clear();

        this.controls.clear();

        this.sections.clear();

        this.tabButtons.clear();

        this.root.replaceChildren();
    }
}