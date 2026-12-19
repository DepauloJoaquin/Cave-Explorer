import {
    ToolController,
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
    getToolDescription,
    getToolGroupName,
    getDebugLabel,
    getElementName
} from '../i18n/toolLocalization.js';


export class ToolPanel {

    constructor(root, controller = null) {

        this.controller =
            controller ?? new ToolController();

        this.ownsController = !controller;

        this.buttons = new Map();

        this.groupTitles = new Map();

        this.debugButtons = [];

        this.lastProbe = null;

        this.onSelect = null;

        this.abortController = new AbortController();

        this.build(root);

        this.bindEvents();

        this.unsubscribeController =
            this.controller.subscribe(

                event => this.handleControllerChange(event)
            );

        this.syncSelection();

        this.syncRadius();

        this.refreshLanguage();

        this.unsubscribeLanguage = onLanguageChange(

            () => this.refreshLanguage()
        );
    }


    // ==================================================
    // PUBLIC STATE
    // ==================================================

    get active() {

        return this.controller.active;
    }


    get radius() {

        return this.controller.radius;
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const panel =
            document.createElement('aside');

        panel.className = 'tool-panel';

        panel.innerHTML = `

            <header class="tool-header">

                <b class="tool-title"></b>

                <button
                    class="tool-collapse"
                    type="button"
                    data-sound="none"
                    data-hover="on"
                    aria-expanded="true"
                >−</button>

            </header>

            <div class="tool-body">

                <div class="tool-active">

                    <span class="tool-swatch"></span>

                    <div>

                        <b class="tool-active-name"></b>

                        <small class="tool-active-desc"></small>

                    </div>

                </div>

                <label class="tool-brush">

                    <span class="tool-brush-label"></span>

                    <input
                        type="range"
                        min="8"
                        max="96"
                        step="2"
                        value="24"
                    >

                    <output>24px</output>

                </label>

                <div class="tool-groups"></div>

                <div class="tool-probe">

                    <span class="probe-label"></span>

                    <b class="probe-value">—</b>

                </div>

                <p class="tool-hint"></p>

            </div>

        `;

        root.appendChild(panel);

        this.panel = panel;

        this.groups = panel.querySelector(
            '.tool-groups'
        );

        this.title = panel.querySelector(
            '.tool-title'
        );

        this.collapseButton = panel.querySelector(
            '.tool-collapse'
        );

        this.range = panel.querySelector(
            'input[type="range"]'
        );

        this.output = panel.querySelector(
            'output'
        );

        this.activeName = panel.querySelector(
            '.tool-active-name'
        );

        this.activeDescription = panel.querySelector(
            '.tool-active-desc'
        );

        this.swatch = panel.querySelector(
            '.tool-swatch'
        );

        this.probeValue = panel.querySelector(
            '.probe-value'
        );

        this.buildGroups();
    }


    // ==================================================
    // TOOL GROUPS
    // ==================================================

    buildGroups() {

        for (const group of this.controller.groups) {

            const tools =
                this.controller.getToolsByGroup(group.id);

            if (!tools.length) continue;

            const section =
                document.createElement('section');

            const title =
                document.createElement('h3');

            const grid =
                document.createElement('div');

            grid.className = 'tool-grid';

            title.textContent =
                getToolGroupName(group);

            section.append(title, grid);

            this.groupTitles.set(group, title);

            for (const tool of tools) {

                const button =
                    this.createToolButton(tool);

                grid.appendChild(button);

                this.buttons.set(tool.id, button);
            }

            this.groups.appendChild(section);
        }
    }


    createToolButton(tool) {

        const button =
            document.createElement('button');

        button.type = 'button';

        button.className = 'tool-button';

        button.dataset.toolId = tool.id;

        button.dataset.sound = 'none';

        button.dataset.hover = 'on';

        button.style.setProperty(

            '--tool-color',

            tool.color
        );

        const icon =
            document.createElement('span');

        icon.className = 'tool-dot';

        icon.textContent = tool.icon ?? '';

        const name =
            document.createElement('span');

        name.className = 'tool-button-name';

        name.textContent = getToolName(tool);

        button.append(icon, name);

        button.title = getToolDescription(tool)

            || getToolName(tool);

        return button;
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        const options = {

            signal: this.abortController.signal
        };

        this.range.addEventListener(

            'input',

            () => {

                this.controller.setRadius(

                    Number(this.range.value)
                );
            },

            options
        );


        this.collapseButton.addEventListener(

            'click',

            () => this.toggle(),

            options
        );


        this.groups.addEventListener(

            'click',

            event => {

                const button =
                    event.target.closest?.('[data-tool-id]');

                if (!button) return;

                if (
                    getAppState() !== AppState.PLAYING
                ) return;

                this.controller.selectById(

                    button.dataset.toolId
                );
            },

            options
        );


        window.addEventListener(

            'keydown',

            event => {

                if (
                    !this.canHandleShortcut(event)
                ) return;

                if (event.key.toLowerCase() === 't') {

                    this.toggle();
                }
            },

            options
        );
    }


    canHandleShortcut(event) {

        if (
            getAppState() !== AppState.PLAYING
        ) return false;

        if (

            event.repeat ||

            event.ctrlKey ||

            event.altKey ||

            event.metaKey

        ) return false;

        if (

            event.target instanceof HTMLElement &&

            event.target.closest(

                'input, select, textarea, [contenteditable]'
            )

        ) return false;

        return true;
    }


    // ==================================================
    // CONTROLLER OBSERVER
    // ==================================================

    handleControllerChange(event) {

        switch (event.type) {

            case ToolChangeType.SELECTION:

                this.syncSelection();

                this.onSelect?.(event.current);

                break;


            case ToolChangeType.RADIUS:

                this.syncRadius();

                break;
        }
    }


    syncSelection() {

        const tool = this.active;

        for (const [id, button] of this.buttons) {

            const active =

                Boolean(tool) &&

                id === tool.id;

            button.classList.toggle(

                'active',

                active
            );

            button.setAttribute(

                'aria-pressed',

                String(active)
            );
        }

        this.refreshActiveTool();
    }


    syncRadius() {

        this.range.value = this.radius;

        this.output.textContent =

            `${this.radius}px`;
    }


    // ==================================================
    // DEBUG CONTROLS
    // ==================================================

    addToggle(

        label,

        key,

        onChange,

        color = '#5cf2ff'

    ) {

        if (!this.viewGrid) {

            const section =
                document.createElement('section');

            this.viewTitle =
                document.createElement('h3');

            this.viewTitle.textContent =
                toolText('view');

            this.viewGrid =
                document.createElement('div');

            this.viewGrid.className =
                'tool-grid';

            section.append(

                this.viewTitle,

                this.viewGrid
            );

            this.groups.prepend(section);
        }

        let enabled = false;

        const button =
            document.createElement('button');

        button.type = 'button';

        button.className = 'tool-button';

        button.dataset.sound = 'none';

        button.dataset.hover = 'on';

        button.setAttribute(

            'aria-pressed',

            'false'
        );

        button.style.setProperty(

            '--tool-color',

            color
        );

        const icon =
            document.createElement('span');

        icon.className = 'tool-dot';

        icon.textContent = key.toUpperCase();

        const name =
            document.createElement('span');

        name.textContent =
            getDebugLabel(label, key);

        button.append(icon, name);

        button.title =

            `${name.textContent} (${key.toUpperCase()})`;


        const set = value => {

            enabled = value;

            button.classList.toggle(

                'active',

                enabled
            );

            button.setAttribute(

                'aria-pressed',

                String(enabled)
            );

            sound.play(

                enabled

                    ? 'ui_toggle_on'

                    : 'ui_toggle_off'
            );

            onChange(enabled);
        };


        const options = {

            signal: this.abortController.signal
        };


        button.addEventListener(

            'click',

            () => {

                if (
                    getAppState() === AppState.PLAYING
                ) {

                    set(!enabled);
                }
            },

            options
        );


        window.addEventListener(

            'keydown',

            event => {

                if (
                    !this.canHandleShortcut(event)
                ) return;

                if (event.key.toLowerCase() === key) {

                    set(!enabled);
                }
            },

            options
        );


        this.debugButtons.push({

            label,

            key,

            button,

            name
        });

        this.viewGrid.appendChild(button);
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.title.textContent =

            toolText('title').toUpperCase();

        this.collapseButton.title =

            toolText('collapse');

        this.collapseButton.setAttribute(

            'aria-label',

            toolText('collapse')
        );

        this.panel.querySelector(

            '.tool-brush-label'

        ).textContent = toolText('brush');

        this.panel.querySelector(

            '.probe-label'

        ).textContent = toolText('probe');

        this.panel.querySelector(

            '.tool-hint'

        ).textContent = toolText('toolHint');


        for (const [group, title] of this.groupTitles) {

            title.textContent =

                getToolGroupName(group);
        }


        for (const tool of this.controller.tools) {

            const button =
                this.buttons.get(tool.id);

            if (!button) continue;

            button.querySelector(

                '.tool-button-name'

            ).textContent = getToolName(tool);

            button.title =

                getToolDescription(tool)

                || getToolName(tool);
        }


        if (this.viewTitle) {

            this.viewTitle.textContent =

                toolText('view');
        }


        for (const item of this.debugButtons) {

            item.name.textContent =

                getDebugLabel(item.label, item.key);

            item.button.title =

                `${item.name.textContent} (${item.key.toUpperCase()})`;
        }


        this.refreshActiveTool();

        if (this.lastProbe) {

            this.showProbe(this.lastProbe);
        }
    }


    // ==================================================
    // ACTIONS
    // ==================================================

    toggle() {

        if (
            getAppState() !== AppState.PLAYING
        ) return;

        const collapsed =

            this.panel.classList.toggle('collapsed');

        this.collapseButton.textContent =

            collapsed ? '+' : '−';

        this.collapseButton.setAttribute(

            'aria-expanded',

            String(!collapsed)
        );

        sound.play('ui_panel', {

            pitch: collapsed ? 0.85 : 1.1
        });
    }


    select(tool) {

        return this.controller.select(tool);
    }


    refreshActiveTool() {

        const tool = this.active;

        this.swatch.style.background =

            tool?.color ?? '#304751';

        this.activeName.textContent =

            getToolName(tool);

        this.activeDescription.textContent =

            getToolDescription(tool);
    }


    cycle(step) {

        if (
            getAppState() !== AppState.PLAYING
        ) return;

        const next =

            this.controller.cycle(step);

        if (!next) return;

        this.buttons.get(next.id)?.scrollIntoView({

            block: 'nearest'
        });
    }


    changeRadius(delta) {

        return this.controller.changeRadius(delta);
    }


    // ==================================================
    // TEMPERATURE PROBE
    // ==================================================

    showProbe(result) {

        if (!result) return;

        this.lastProbe = result;

        const name =

            getElementName(result.element);

        const temperature =

            Math.round(result.temp);

        const text =

            `${name} · ${temperature} °C`;

        if (this.probeValue.textContent !== text) {

            this.probeValue.textContent = text;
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

        this.onSelect = null;

        this.buttons.clear();

        this.groupTitles.clear();

        this.debugButtons = [];

        this.lastProbe = null;

        if (this.ownsController) {

            this.controller.destroy();
        }

        this.panel.remove();
    }
}