import {
    toolText,
    getToolName,
    getShortToolName,
    getToolDescription,
    getToolGroupName
} from '../../i18n/toolLocalization.js';

import {
    renderToolIcon
} from '../icons/ToolIcons.js';

const KEYS = [
    '1', '2', '3', '4', '5',
    '6', '7', '8', '9', '0'
];


export class InventoryView {

    constructor(root, actions = {}) {

        this.actions = actions;

        this.categoryButtons = new Map();
        this.toolButtons = new Map();
        this.slotButtons = [];

        this.equippedSlots = [];

        this.selectedTool = null;
        this.previousFocus = null;

        this.abortController = new AbortController();

        this.build(root);
        this.bindEvents();
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const overlay = document.createElement('div');

        overlay.className = 'inventory-overlay';
        overlay.hidden = true;

        overlay.innerHTML = `
            <section
                class="inventory-panel"
                role="dialog"
                aria-modal="true"
                aria-labelledby="inventory-title"
            >

                <header class="inventory-header">

                    <div>
                        <span class="inventory-brand">
                            ◆ CAVE EXPLORER
                        </span>

                        <h2 id="inventory-title"></h2>
                    </div>

                    <div class="inventory-header-actions">

                        <div class="inventory-shortcuts">
                            <kbd>TAB</kbd>
                            <kbd>ESC</kbd>
                        </div>

                        <button
                            type="button"
                            class="inventory-close"
                            data-sound="none"
                            data-hover="on"
                        >✕</button>

                    </div>

                </header>

                <nav class="inventory-categories"></nav>

                <div class="inventory-content">

                    <div class="inventory-tools">
                        <div class="inventory-grid"></div>
                    </div>

                    <aside class="inventory-details">

                        <div class="inventory-preview">
                            <span class="inventory-preview-icon"></span>
                        </div>

                        <h3 class="inventory-tool-name"></h3>

                        <p class="inventory-tool-description"></p>

                        <div class="inventory-equipped" hidden>

                            <span
                                class="inventory-equipped-check"
                                aria-hidden="true"
                            >✓</span>

                            <div class="inventory-equipped-keys"></div>

                        </div>

                        <label class="inventory-brush">

                            <span class="inventory-brush-label"></span>

                            <output>24px</output>

                            <input
                                type="range"
                                min="8"
                                max="96"
                                step="2"
                                value="24"
                            >

                            <span class="inventory-brush-limits">
                                <span>8px</span>
                                <span>96px</span>
                            </span>

                        </label>

                    </aside>

                </div>

                <footer class="inventory-footer">

                    <div class="inventory-footer-header">

                        <h3 class="inventory-slots-title"></h3>

                        <div class="inventory-shortcuts">
                            <kbd>Shift</kbd>
                            <span>+</span>
                            <kbd>1–0</kbd>
                        </div>

                    </div>

                    <div class="inventory-slots"></div>

                    <p
                        class="inventory-hint"
                        aria-live="polite"
                    ></p>

                </footer>

            </section>
        `;

        root.appendChild(overlay);

        this.overlay = overlay;

        const find = selector =>
            overlay.querySelector(selector);

        this.panel = find('.inventory-panel');
        this.title = find('#inventory-title');
        this.closeButton = find('.inventory-close');

        this.categories = find('.inventory-categories');
        this.grid = find('.inventory-grid');
        this.toolsContainer = find('.inventory-tools');

        this.preview = find('.inventory-preview-icon');
        this.toolName = find('.inventory-tool-name');
        this.toolDescription = find('.inventory-tool-description');

        this.equipped = find('.inventory-equipped');
        this.equippedKeys = find('.inventory-equipped-keys');

        this.brushLabel = find('.inventory-brush-label');
        this.range = find('input[type="range"]');
        this.radiusOutput = find('output');

        this.slotsTitle = find('.inventory-slots-title');
        this.slots = find('.inventory-slots');
        this.hint = find('.inventory-hint');
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        const options = {
            signal: this.abortController.signal
        };

        this.closeButton.addEventListener(
            'click',
            () => this.actions.onClose?.(),
            options
        );

        this.overlay.addEventListener(
            'click',
            event => {

                if (event.target === this.overlay) {
                    this.actions.onClose?.();
                }
            },
            options
        );

        this.categories.addEventListener(
            'click',
            event => {

                const button = event.target.closest?.(
                    '[data-category-id]'
                );

                if (!button) return;

                this.actions.onCategorySelect?.(
                    button.dataset.categoryId
                );
            },
            options
        );

        this.grid.addEventListener(
            'click',
            event => {

                const button = event.target.closest?.(
                    '[data-tool-id]'
                );

                if (!button) return;

                this.actions.onToolSelect?.(
                    button.dataset.toolId
                );
            },
            options
        );

        this.slots.addEventListener(
            'click',
            event => {

                const button = event.target.closest?.(
                    '[data-slot-index]'
                );

                if (!button) return;

                this.actions.onSlotSelect?.(
                    Number(button.dataset.slotIndex)
                );
            },
            options
        );

        this.range.addEventListener(
            'input',
            () => {

                this.actions.onRadiusChange?.(
                    Number(this.range.value)
                );
            },
            options
        );
    }


    // ==================================================
    // CATEGORIES
    // ==================================================

    renderCategories(groups, activeId) {

        this.categories.replaceChildren();
        this.categoryButtons.clear();

        for (const group of groups) {

            const button = document.createElement('button');

            button.type = 'button';
            button.className = 'inventory-category';
            button.dataset.categoryId = group.id;
            button.dataset.hover = 'on';

            button.textContent = getToolGroupName(group);

            this.categories.appendChild(button);

            this.categoryButtons.set(
                group.id,
                button
            );
        }

        this.setActiveCategory(activeId);
    }


    setActiveCategory(id) {

        for (const [categoryId, button]
            of this.categoryButtons) {

            const active = categoryId === id;

            button.classList.toggle('active', active);

            button.setAttribute(
                'aria-pressed',
                String(active)
            );
        }
    }


    // ==================================================
    // TOOL GRID
    // ==================================================

    renderTools(tools, activeId) {

        this.grid.replaceChildren();
        this.toolButtons.clear();

        for (const tool of tools) {

            const button = this.createToolButton(tool);

            this.grid.appendChild(button);

            this.toolButtons.set(tool.id, button);
        }

        this.toolsContainer.scrollTop = 0;

        this.setActiveTool(activeId);

        this.refreshEquipmentIndicators();
    }


    createToolButton(tool) {

        const button = document.createElement('button');

        button.type = 'button';
        button.className = 'inventory-tool';

        button.dataset.toolId = tool.id;
        button.dataset.hover = 'on';
        button.dataset.sound = 'none';

        button.style.setProperty(
            '--tool-color',
            tool.color ?? '#91a5af'
        );

        const equipped = document.createElement('span');

        equipped.className = 'inventory-tool-equipped';
        equipped.hidden = true;

        const icon = document.createElement('span');

        icon.className = 'inventory-tool-icon';

        renderToolIcon(icon, tool);

        const name = document.createElement('span');

        name.className = 'inventory-tool-label';
        name.textContent = getToolName(tool);

        button.title = getToolDescription(tool);

        button.setAttribute(
            'aria-label',
            getToolName(tool)
        );

        button.append(equipped, icon, name);

        return button;
    }


    setActiveTool(id) {

        for (const [toolId, button]
            of this.toolButtons) {

            const active = toolId === id;

            button.classList.toggle('active', active);

            button.setAttribute(
                'aria-pressed',
                String(active)
            );
        }
    }


    // ==================================================
    // EQUIPMENT INDICATORS
    // ==================================================

    getEquippedKeys(toolId) {

        if (!toolId) return [];

        return this.equippedSlots.reduce(
            (keys, tool, index) => {

                if (tool?.id === toolId) {
                    keys.push(KEYS[index]);
                }

                return keys;
            },
            []
        );
    }


    refreshEquipmentIndicators() {

        for (const [id, button] of this.toolButtons) {

            const keys = this.getEquippedKeys(id);

            const indicator = button.querySelector(
                '.inventory-tool-equipped'
            );

            indicator.hidden = keys.length === 0;

            indicator.textContent = keys.join(' · ');

            button.classList.toggle(
                'equipped',
                keys.length > 0
            );
        }

        this.refreshSelectedEquipment();
    }


    refreshSelectedEquipment() {

        const keys = this.getEquippedKeys(
            this.selectedTool?.id
        );

        this.equipped.hidden = keys.length === 0;

        this.equipped.title = toolText(
            'inventorySlots'
        );

        this.equippedKeys.replaceChildren();

        for (const key of keys) {

            const kbd = document.createElement('kbd');

            kbd.textContent = key;

            this.equippedKeys.appendChild(kbd);
        }
    }


    // ==================================================
    // TOOL DETAILS
    // ==================================================

    renderDetails(tool) {

        this.selectedTool = tool;

        renderToolIcon(this.preview, tool);

        this.toolName.textContent = getToolName(tool);

        this.toolDescription.textContent =
            getToolDescription(tool);

        this.refreshSelectedEquipment();
    }


    setRadius(radius) {

        if (!Number.isFinite(radius)) return;

        this.range.value = radius;

        this.radiusOutput.textContent = `${radius}px`;

        const min = Number(this.range.min);
        const max = Number(this.range.max);

        const progress = Math.max(
            0,
            Math.min(100, (radius - min) / (max - min) * 100)
        );

        this.range.style.setProperty(
            '--brush-progress',
            `${progress}%`
        );
    }


    // ==================================================
    // QUICK SLOTS
    // ==================================================

    renderSlots(slots, activeId) {

        this.equippedSlots = [...slots];

        this.slots.replaceChildren();
        this.slotButtons = [];

        slots.forEach((tool, index) => {

            const button = document.createElement('button');

            button.type = 'button';
            button.className = 'inventory-slot';

            button.dataset.slotIndex = index;
            button.dataset.hover = 'on';
            button.dataset.sound = 'none';

            button.innerHTML = `
                <span class="inventory-slot-key"></span>
                <span class="inventory-slot-icon"></span>
                <span class="inventory-slot-name"></span>
            `;

            button.querySelector(
                '.inventory-slot-key'
            ).textContent = KEYS[index];

            this.slots.appendChild(button);
            this.slotButtons.push(button);

            this.updateSlot(
                index,
                tool,
                activeId,
                false
            );
        });

        this.refreshEquipmentIndicators();
    }


    updateSlot(index, tool, activeId, refresh = true) {

        const button = this.slotButtons[index];

        if (!button) return;

        this.equippedSlots[index] = tool;

        button.style.setProperty(
            '--slot-color',
            tool?.color ?? '#304751'
        );

        button.dataset.toolId = tool?.id ?? '';

        renderToolIcon(
            button.querySelector('.inventory-slot-icon'),
            tool
        );

        button.querySelector(
            '.inventory-slot-name'
        ).textContent = getShortToolName(tool);

        button.title = getToolName(tool);

        button.setAttribute(
            'aria-label',
            `${KEYS[index]}: ${getToolName(tool)}`
        );

        button.classList.toggle(
            'active',
            Boolean(tool) && tool.id === activeId
        );

        if (refresh) {

            this.refreshEquipmentIndicators();
        }
    }


    syncSlots(activeId) {

        for (const button of this.slotButtons) {

            button.classList.toggle(
                'active',
                Boolean(activeId) &&
                button.dataset.toolId === activeId
            );
        }
    }


    // ==================================================
    // ASSIGNMENT FEEDBACK
    // ==================================================

    showAssignment(index, tool) {

        const button = this.slotButtons[index];

        if (!button) return;

        // Reinicia la animación aunque se asigne
        // varias veces la misma ranura.

        button.classList.remove('assigned');

        void button.offsetWidth;

        button.classList.add('assigned');

        this.hint.classList.add('success');

        this.hint.textContent =
            `✓ ${getToolName(tool)} → ${KEYS[index]}`;
    }


    clearFeedback() {

        this.hint.classList.remove('success');

        this.hint.textContent =
            toolText('inventoryHint');
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.title.textContent =
            toolText('inventoryTitle');

        this.categories.setAttribute(
            'aria-label',
            toolText('inventoryCategories')
        );

        this.closeButton.title =
            toolText('inventoryClose');

        this.closeButton.setAttribute(
            'aria-label',
            toolText('inventoryClose')
        );

        this.brushLabel.textContent =
            toolText('brush');

        this.slotsTitle.textContent =
            toolText('inventorySlots');

        this.equipped.title =
            toolText('inventorySlots');

        this.clearFeedback();
    }


    // ==================================================
    // VISIBILITY
    // ==================================================

    show() {

        if (!this.overlay.hidden) return;

        this.previousFocus = document.activeElement;

        this.clearFeedback();

        this.overlay.hidden = false;

        this.closeButton.focus({
            preventScroll: true
        });
    }


    hide() {

        if (this.overlay.hidden) return;

        this.overlay.hidden = true;

        if (
            this.previousFocus instanceof HTMLElement &&
            this.previousFocus.isConnected
        ) {

            this.previousFocus.focus({
                preventScroll: true
            });
        }

        this.previousFocus = null;
    }


    get visible() {

        return !this.overlay.hidden;
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        this.hide();

        this.categoryButtons.clear();
        this.toolButtons.clear();

        this.slotButtons = [];
        this.equippedSlots = [];

        this.selectedTool = null;
        this.actions = {};

        this.overlay.remove();
    }
}