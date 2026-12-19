import { TOOLS } from '../tools/tools.js';

import {
    ToolChangeType
} from '../tools/ToolController.js';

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


// ==================================================
// CONSTANTS
// ==================================================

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


// ==================================================
// HOTBAR
// ==================================================

export class Hotbar {

    constructor(root, toolController) {

        // Compatibilidad temporal con ToolPanel.

        this.controller =
            toolController.controller ?? toolController;

        this.slots = this.load();

        this.buttons = [];

        this.listeners = new Set();

        this.abortController = new AbortController();

        this.build(root);

        this.bindEvents();

        this.render();

        this.unsubscribeController =
            this.controller.subscribe(
                event => this.handleControllerChange(event)
            );

        this.unsubscribeLanguage =
            onLanguageChange(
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

            <div class="hotbar-active-name">

                <span class="hotbar-current-tool"></span>

                <span
                    class="hotbar-active-divider"
                    aria-hidden="true"
                ></span>

                <span class="hotbar-brush-size"></span>

            </div>

            <div class="hotbar-slots"></div>

            <div class="hotbar-hint"></div>

        `;

        root.appendChild(bar);

        this.bar = bar;

        this.slotsEl = bar.querySelector(
            '.hotbar-slots'
        );

        this.activeName = bar.querySelector(
            '.hotbar-current-tool'
        );

        this.brushSize = bar.querySelector(
            '.hotbar-brush-size'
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

            event => {

                if (!this.canHandleShortcut(event)) {
                    return;
                }

                const match =
                    /^Digit(\d)$/.exec(event.code);

                if (!match) return;

                const index = KEYS.indexOf(match[1]);

                if (index < 0) return;

                if (event.shiftKey) {

                    this.assign(
                        index,
                        this.controller.active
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

            event => {

                const button = event.target.closest?.(
                    '.hotbar-slot'
                );

                if (!button) return;

                this.use(
                    Number(button.dataset.index)
                );
            },

            options
        );
    }


    canHandleShortcut(event) {

        if (!this.canInteract()) return false;

        if (
            event.repeat ||
            event.ctrlKey ||
            event.altKey ||
            event.metaKey
        ) {
            return false;
        }

        if (
            event.target instanceof HTMLElement &&
            event.target.closest(
                'input, select, textarea, [contenteditable]'
            )
        ) {
            return false;
        }

        return true;
    }


    canInteract() {

        return getAppState() === AppState.PLAYING

            && !document.body.classList.contains(
                'cinematic-mode'
            );
    }


    // ==================================================
    // CONTROLLER OBSERVER
    // ==================================================

    handleControllerChange(event) {

        switch (event.type) {

            case ToolChangeType.SELECTION:

                this.sync(event.current);

                break;

            case ToolChangeType.RADIUS:

                this.syncRadius(event.current);

                break;
        }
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

            // El almacenamiento puede no estar disponible.
        }
    }


    // ==================================================
    // SLOT QUERIES
    // ==================================================

    getSlot(index) {

        if (!this.isValidIndex(index)) {
            return null;
        }

        return this.slots[index] ?? null;
    }


    getSlots() {

        return [...this.slots];
    }


    isValidIndex(index) {

        return Number.isInteger(index)
            && index >= 0
            && index < this.slots.length;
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

        this.sync(this.controller.active);

        this.syncRadius(this.controller.radius);
    }


    // ==================================================
    // INDIVIDUAL SLOT RENDERING
    // ==================================================

    renderSlot(index) {

        const button = this.buttons[index];

        if (!button) return;

        const tool = this.slots[index];

        button.style.setProperty(
            '--slot-color',
            tool?.color ?? '#304751'
        );

        button.querySelector(
            '.hotbar-icon'
        ).textContent = tool?.icon ?? '';

        this.refreshSlotLanguage(index);

        this.syncSlot(index);
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.hint.textContent =
            toolText('hotbarHint');

        this.buttons.forEach((button, index) => {

            this.refreshSlotLanguage(index);
        });

        this.activeName.textContent =
            getToolName(this.controller.active);

        this.syncRadius(this.controller.radius);

        this.brushSize.title =
            toolText('brush');
    }


    refreshSlotLanguage(index) {

        const button = this.buttons[index];

        if (!button) return;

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
    }


    // ==================================================
    // ACTIONS
    // ==================================================

    use(index) {

        if (!this.canInteract()) return false;

        if (!this.isValidIndex(index)) {
            return false;
        }

        const tool = this.slots[index];

        if (!tool) return false;

        const selected =
            this.controller.select(tool);

        if (!selected) return false;

        this.pulse(index);

        return true;
    }


    assign(index, tool) {

        if (!this.canInteract()) return false;

        return this.setSlot(index, tool);
    }


    setSlot(index, tool) {

        if (!this.isValidIndex(index)) {
            return false;
        }

        if (!tool) return false;

        const registeredTool =
            this.controller.getToolById(tool.id);

        if (!registeredTool) return false;

        const previous = this.slots[index];

        this.slots[index] = registeredTool;

        this.save();

        this.renderSlot(index);

        this.pulse(index);

        sound.play('ui_save', {
            pitch: 0.9 + index * 0.025
        });

        this.notify({
            type: 'slot-changed',
            index,
            current: registeredTool,
            previous
        });

        return true;
    }


    // ==================================================
    // VISUAL FEEDBACK
    // ==================================================

    pulse(index) {

        const button = this.buttons[index];

        if (!button) return;

        button.classList.remove('pulse');

        void button.offsetWidth;

        button.classList.add('pulse');
    }


    // ==================================================
    // ACTIVE TOOL SYNCHRONIZATION
    // ==================================================

    sync(tool = this.controller.active) {

        const name = getToolName(tool);

        if (this.activeName.textContent !== name) {

            this.activeName.textContent = name;
        }

        this.buttons.forEach((button, index) => {

            this.syncSlot(index, tool);
        });
    }


    syncSlot(
        index,
        tool = this.controller.active
    ) {

        const button = this.buttons[index];

        if (!button) return;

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
    }


    // ==================================================
    // BRUSH RADIUS SYNCHRONIZATION
    // ==================================================

    syncRadius(radius = this.controller.radius) {

        if (!Number.isFinite(radius)) return;

        const text = `${Math.round(radius)}px`;

        if (this.brushSize.textContent !== text) {

            this.brushSize.textContent = text;
        }

        this.brushSize.setAttribute(
            'aria-label',
            `${toolText('brush')}: ${text}`
        );
    }


    // ==================================================
    // OBSERVER
    // ==================================================

    subscribe(listener) {

        if (typeof listener !== 'function') {

            throw new TypeError(
                'Hotbar listener must be a function.'
            );
        }

        this.listeners.add(listener);

        return () => {

            this.listeners.delete(listener);
        };
    }


    notify(event) {

        for (const listener of this.listeners) {

            listener(event);
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        this.unsubscribeController?.();

        this.unsubscribeController = null;

        this.unsubscribeLanguage?.();

        this.unsubscribeLanguage = null;

        this.listeners.clear();

        this.bar.remove();

        this.buttons = [];
    }
}