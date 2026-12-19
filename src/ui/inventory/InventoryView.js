import {
    toolText,
    getToolName,
    getShortToolName,
    getToolDescription,
    getToolGroupName
} from '../../i18n/toolLocalization.js';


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

                    <button
                        type="button"
                        class="inventory-close"
                        data-inventory-action="close"
                    >✕</button>

                </header>

                <nav class="inventory-categories"></nav>

                <div class="inventory-content">

                    <div class="inventory-tools">

                        <div class="inventory-grid"></div>

                    </div>

                    <aside class="inventory-details">

                        <div class="inventory-preview">

                            <span
                                class="inventory-preview-icon"
                            ></span>

                        </div>

                        <h3 class="inventory-tool-name"></h3>

                        <p class="inventory-tool-description"></p>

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

                        </label>

                    </aside>

                </div>

                <footer class="inventory-footer">

                    <h3 class="inventory-slots-title"></h3>

                    <div class="inventory-slots"></div>

                    <p class="inventory-hint"></p>

                </footer>

            </section>

        `;

        root.appendChild(overlay);

        this.overlay = overlay;

        this.panel = overlay.querySelector(
            '.inventory-panel'
        );

        this.title = overlay.querySelector(
            '#inventory-title'
        );

        this.closeButton = overlay.querySelector(
            '.inventory-close'
        );

        this.categories = overlay.querySelector(
            '.inventory-categories'
        );

        this.grid = overlay.querySelector(
            '.inventory-grid'
        );

        this.preview = overlay.querySelector(
            '.inventory-preview-icon'
        );

        this.toolName = overlay.querySelector(
            '.inventory-tool-name'
        );

        this.toolDescription = overlay.querySelector(
            '.inventory-tool-description'
        );

        this.brushLabel = overlay.querySelector(
            '.inventory-brush-label'
        );

        this.range = overlay.querySelector(
            'input[type="range"]'
        );

        this.radiusOutput = overlay.querySelector(
            'output'
        );

        this.slotsTitle = overlay.querySelector(
            '.inventory-slots-title'
        );

        this.slots = overlay.querySelector(
            '.inventory-slots'
        );

        this.hint = overlay.querySelector(
            '.inventory-hint'
        );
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

            const button =
                document.createElement('button');

            button.type = 'button';

            button.className = 'inventory-category';

            button.dataset.categoryId = group.id;

            button.textContent =
                getToolGroupName(group);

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

            button.classList.toggle(
                'active',
                active
            );

            button.setAttribute(
                'aria-pressed',
                String(active)
            );
        }
    }


    // ==================================================
    // TOOLS
    // ==================================================

    renderTools(tools, activeId) {

        this.grid.replaceChildren();

        this.toolButtons.clear();

        for (const tool of tools) {

            const button =
                this.createToolButton(tool);

            this.grid.appendChild(button);

            this.toolButtons.set(
                tool.id,
                button
            );
        }

        this.setActiveTool(activeId);
    }


    createToolButton(tool) {

        const button =
            document.createElement('button');

        button.type = 'button';

        button.className = 'inventory-tool';

        button.dataset.toolId = tool.id;

        button.style.setProperty(

            '--tool-color',

            tool.color
        );

        const icon =
            document.createElement('span');

        icon.className = 'inventory-tool-icon';

        icon.textContent = tool.icon ?? '';

        const name =
            document.createElement('span');

        name.className = 'inventory-tool-label';

        name.textContent = getToolName(tool);

        button.title = getToolDescription(tool);

        button.setAttribute(
            'aria-label',
            getToolName(tool)
        );

        button.append(icon, name);

        return button;
    }


    setActiveTool(id) {

        for (const [toolId, button]
            of this.toolButtons) {

            const active = toolId === id;

            button.classList.toggle(
                'active',
                active
            );

            button.setAttribute(
                'aria-pressed',
                String(active)
            );
        }
    }


    // ==================================================
    // TOOL DETAILS
    // ==================================================

    renderDetails(tool) {

        this.preview.style.background =

            tool?.color ?? '#304751';

        this.preview.textContent =

            tool?.icon ?? '';

        this.toolName.textContent =

            getToolName(tool);

        this.toolDescription.textContent =

            getToolDescription(tool);
    }


    setRadius(radius) {

        this.range.value = radius;

        this.radiusOutput.textContent =

            `${radius}px`;
    }


    // ==================================================
    // HOTBAR SLOTS
    // ==================================================

    renderSlots(slots, activeId) {

        this.slots.replaceChildren();

        this.slotButtons = [];

        slots.forEach((tool, index) => {

            const button =
                document.createElement('button');

            button.type = 'button';

            button.className = 'inventory-slot';

            button.dataset.slotIndex = index;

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
                activeId
            );
        });
    }


    updateSlot(index, tool, activeId) {

        const button = this.slotButtons[index];

        if (!button) return;

        button.style.setProperty(

            '--slot-color',

            tool?.color ?? '#304751'
        );

        button.dataset.toolId = tool?.id ?? '';

        button.querySelector(

            '.inventory-slot-icon'

        ).textContent = tool?.icon ?? '';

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

        this.hint.textContent =

            toolText('inventoryHint');
    }


    // ==================================================
    // VISIBILITY
    // ==================================================

    show() {

        if (!this.overlay.hidden) return;

        this.previousFocus = document.activeElement;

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

        this.actions = {};

        this.overlay.remove();
    }
}