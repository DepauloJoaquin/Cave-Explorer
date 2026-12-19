import { TOOLS } from '../tools/tools.js';

import { sound } from '../audio/sound.js';

import {
    AppState,
    getAppState
} from '../core/appState.js';

import {
    onLanguageChange
} from '../i18n/i18n.js';

import {
    toolText,
    getToolName,
    getShortToolName
} from '../i18n/toolLocalization.js';


const DEFAULT_SLOTS = [

    'element:lava',
    'element:water',
    'explosion',
    'element:acid',
    'cold',
    'heat',
    'element:oil',
    'element:salt',
    'element:ice',
    'erase'
];


const KEYS = [

    '1', '2', '3', '4', '5',

    '6', '7', '8', '9', '0'
];


const STORAGE_KEY = 'cave-explorer-hotbar';


export class Hotbar {

    constructor(root, toolPanel) {

        this.toolPanel = toolPanel;

        this.slots = this.load();

        this.buttons = [];

        this.abortController = new AbortController();

        this.build(root);

        this.bindEvents();

        this.render();

        this.unsubscribeLanguage = onLanguageChange(
            () => this.refreshLanguage()
        );
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const bar = document.createElement('div');

        bar.className = 'hotbar';

        bar.innerHTML = `

            <div class="hotbar-active-name"></div>

            <div class="hotbar-slots"></div>

            <div class="hotbar-hint"></div>

        `;

        root.appendChild(bar);

        this.bar = bar;

        this.slotsEl = bar.querySelector(
            '.hotbar-slots'
        );

        this.activeName = bar.querySelector(
            '.hotbar-active-name'
        );

        this.hint = bar.querySelector(
            '.hotbar-hint'
        );
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        const options = {

            signal: this.abortController.signal
        };

        window.addEventListener(

            'keydown',

            (event) => {

                if (
                    getAppState() !== AppState.PLAYING
                ) return;

                if (
                    event.target instanceof HTMLElement &&
                    event.target.closest(
                        'input, select, textarea, [contenteditable]'
                    )
                ) return;

                const match =
                    /^Digit(\d)$/.exec(event.code);

                if (

                    !match ||

                    event.repeat ||

                    event.ctrlKey ||

                    event.altKey ||

                    event.metaKey

                ) return;

                const index = KEYS.indexOf(match[1]);

                if (index < 0) return;

                if (event.shiftKey) {

                    this.assign(
                        index,
                        this.toolPanel.active
                    );

                } else {

                    this.use(index);
                }

                event.preventDefault();
            },

            options
        );


        this.slotsEl.addEventListener(

            'click',

            (event) => {

                const button =
                    event.target.closest?.('.hotbar-slot');

                if (!button) return;

                this.use(
                    Number(button.dataset.index)
                );
            },

            options
        );
    }


    // ==================================================
    // STORAGE
    // ==================================================

    load() {

        let saved = null;

        try {

            saved = JSON.parse(
                localStorage.getItem(STORAGE_KEY)
            );

        } catch {

            saved = null;
        }

        return DEFAULT_SLOTS.map((id, index) => {

            const savedId = Array.isArray(saved)

                ? saved[index]

                : null;

            return TOOLS.find(
                tool => tool.id === savedId
            )

            ?? TOOLS.find(
                tool => tool.id === id
            )

            ?? null;
        });
    }


    save() {

        try {

            localStorage.setItem(

                STORAGE_KEY,

                JSON.stringify(
                    this.slots.map(
                        tool => tool?.id ?? null
                    )
                )
            );

        } catch {

            // Storage unavailable.
        }
    }


    // ==================================================
    // RENDER
    // ==================================================

    render() {

        this.slotsEl.replaceChildren();

        this.buttons = [];

        this.slots.forEach((tool, index) => {

            const button =
                document.createElement('button');

            button.type = 'button';

            button.className = 'hotbar-slot';

            button.dataset.index = index;

            button.dataset.sound = 'none';

            button.dataset.hover = 'on';

            button.style.setProperty(

                '--slot-color',

                tool?.color ?? '#304751'
            );

            button.innerHTML = `

                <span class="hotbar-key"></span>

                <span class="hotbar-icon"></span>

                <span class="hotbar-name"></span>

            `;

            button.querySelector(
                '.hotbar-key'
            ).textContent = KEYS[index];

            button.querySelector(
                '.hotbar-icon'
            ).textContent = tool?.icon ?? '';

            this.slotsEl.appendChild(button);

            this.buttons.push(button);
        });

        this.refreshLanguage();

        this.sync(this.toolPanel.active);
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.hint.textContent =
            toolText('hotbarHint');

        this.buttons.forEach((button, index) => {

            const tool = this.slots[index];

            const name = getToolName(tool);

            button.querySelector(
                '.hotbar-name'
            ).textContent = getShortToolName(tool);

            button.title = tool

                ? `${name} (${toolText('key')} ${KEYS[index]})`

                : `${toolText('empty')} (Shift + ${KEYS[index]} ${toolText('assign')})`;

            button.setAttribute(
                'aria-label',
                button.title
            );
        });

        this.activeName.textContent =
            getToolName(this.toolPanel.active);
    }


    // ==================================================
    // ACTIONS
    // ==================================================

    use(index) {

        if (
            getAppState() !== AppState.PLAYING
        ) return;

        const tool = this.slots[index];

        if (!tool) return;

        this.toolPanel.select(tool);

        this.pulse(index);
    }


    assign(index, tool) {

        if (
            getAppState() !== AppState.PLAYING
        ) return;

        if (!tool || !this.buttons[index]) return;

        this.slots[index] = tool;

        this.save();

        this.render();

        this.pulse(index);

        sound.play('ui_save', {

            pitch: 0.9 + index * 0.025
        });
    }


    pulse(index) {

        const button = this.buttons[index];

        if (!button) return;

        button.classList.remove('pulse');

        void button.offsetWidth;

        button.classList.add('pulse');
    }


    sync(tool) {

        this.activeName.textContent =
            getToolName(tool);

        this.buttons.forEach((button, index) => {

            const active =

                Boolean(tool) &&

                this.slots[index]?.id === tool.id;

            button.classList.toggle(
                'active',
                active
            );

            button.setAttribute(
                'aria-pressed',
                String(active)
            );
        });
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        this.unsubscribeLanguage?.();

        this.unsubscribeLanguage = null;

        this.bar.remove();

        this.buttons = [];
    }
}