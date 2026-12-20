import { InventoryView } from './InventoryView.js';

import {
    ToolChangeType
} from '../../tools/ToolController.js';

import {
    AppState,
    getAppState,
    setAppState,
    onAppStateChange
} from '../../core/appState.js';

import {
    onLanguageChange
} from '../../i18n/i18n.js';

import { sound } from '../../audio/sound.js';


export class InventoryController {

    constructor(root, toolController, hotbar, options = {}) {

        this.toolController = toolController;
        this.hotbar = hotbar;

        this.canOpen = options.canOpen ?? (() => true);

        this.activeCategory =
            toolController.active?.group
            ?? toolController.groups[0]?.id
            ?? null;

        this.blockedCloseKey = null;

        this.abortController = new AbortController();

        this.view = new InventoryView(root, {

            onClose: () => this.close(),

            onCategorySelect: id =>
                this.selectCategory(id),

            onToolSelect: id =>
                this.selectTool(id),

            onSlotSelect: index =>
                this.assignSlot(index),

            onRadiusChange: radius =>
                this.setRadius(radius)
        });

        this.bindEvents();
        this.subscribeToChanges();

        this.view.refreshLanguage();
    }


    // ==================================================
    // STATE
    // ==================================================

    get isOpen() {

        return this.view.visible;
    }


    open() {

        if (
            getAppState() !== AppState.PLAYING ||
            !this.canOpen()
        ) {

            return false;
        }

        return setAppState(AppState.INVENTORY);
    }


    close() {

        if (getAppState() !== AppState.INVENTORY) {

            return false;
        }

        return setAppState(AppState.PLAYING);
    }


    toggle() {

        return this.isOpen
            ? this.close()
            : this.open();
    }


    // ==================================================
    // KEYBOARD
    // ==================================================

    bindEvents() {

        const options = {
            signal: this.abortController.signal,
            capture: true
        };

        window.addEventListener(
            'keydown',
            event => this.handleKeyboard(event),
            options
        );

        window.addEventListener(
            'keyup',
            event => {

                if (
                    event.key.toLowerCase() ===
                    this.blockedCloseKey
                ) {

                    this.blockedCloseKey = null;
                }
            },
            options
        );

        window.addEventListener(
            'blur',
            () => {

                this.blockedCloseKey = null;
            },
            options
        );
    }


    handleKeyboard(event) {

        const key = event.key.toLowerCase();

        const state = getAppState();

        const modified =
            event.ctrlKey ||
            event.altKey ||
            event.metaKey;

        // No interferir con atajos del navegador.

        if (modified) return;

        // Evitar aperturas y cierres por repeticion.

        if (key === this.blockedCloseKey) {

            if (event.repeat) {

                event.preventDefault();

                event.stopImmediatePropagation();

                return;
            }

            this.blockedCloseKey = null;
        }


        if (state === AppState.INVENTORY) {

            event.stopImmediatePropagation();

            if (
                key === 'escape' ||
                (key === 'tab' && !event.shiftKey)
            ) {

                event.preventDefault();

                if (!event.repeat) {

                    this.blockedCloseKey = key;

                    this.close();
                }

                return;
            }


            if (key === 'tab' && event.shiftKey) {

                this.handleTabNavigation(event);

                return;
            }


            const match = /^Digit(\d)$/.exec(event.code);

            if (match && event.shiftKey) {

                event.preventDefault();

                if (!event.repeat) {

                    const index =
                        (Number(match[1]) + 9) % 10;

                    this.assignSlot(index);
                }
            }

            return;
        }


        if (
            state !== AppState.PLAYING ||
            key !== 'tab' ||
            event.shiftKey ||
            !this.canOpen()
        ) {

            return;
        }


        if (
            event.target instanceof HTMLElement &&
            event.target.closest(
                'input, select, textarea, [contenteditable]'
            )
        ) {

            return;
        }

        event.preventDefault();

        event.stopImmediatePropagation();

        if (!event.repeat) {

            this.blockedCloseKey = key;

            this.open();
        }
    }

    // ==================================================
    // KEYBOARD ACCESSIBILITY
    // ==================================================

    handleTabNavigation(event) {

        const focusable = Array.from(

            this.view.panel.querySelectorAll(
                'button:not([disabled]), ' +
                'input:not([disabled]), ' +
                'select:not([disabled]), ' +
                'textarea:not([disabled]), ' +
                '[tabindex]:not([tabindex="-1"])'
            )

        ).filter(
            element => element.getClientRects().length > 0
        );

        if (!focusable.length) {

            event.preventDefault();

            return;
        }

        const first = focusable[0];

        const last = focusable[
            focusable.length - 1
        ];

        const current = document.activeElement;


        if (!this.view.panel.contains(current)) {

            event.preventDefault();

            (event.shiftKey ? last : first).focus();

        } else if (
            event.shiftKey &&
            current === first
        ) {

            event.preventDefault();

            last.focus();

        } else if (
            !event.shiftKey &&
            current === last
        ) {

            event.preventDefault();

            first.focus();
        }
    }


    // ==================================================
    // SUBSCRIPTIONS
    // ==================================================

    subscribeToChanges() {

        this.unsubscribeAppState =
            onAppStateChange(

                (current, previous) =>
                    this.handleAppStateChange(
                        current,
                        previous
                    )
            );

        this.unsubscribeTools =
            this.toolController.subscribe(

                event => this.handleToolChange(event)
            );

        this.unsubscribeHotbar =
            this.hotbar.subscribe(

                event => this.handleHotbarChange(event)
            );

        this.unsubscribeLanguage =
            onLanguageChange(

                () => this.refreshLanguage()
            );
    }


    // ==================================================
    // APP STATE
    // ==================================================

    handleAppStateChange(current, previous) {

        if (current === AppState.INVENTORY) {

            this.activeCategory =
                this.toolController.active?.group
                ?? this.activeCategory;

            this.render();

            this.view.show();

            sound.play('ui_panel', {
                pitch: 1.1
            });

        } else if (previous === AppState.INVENTORY) {

            this.view.hide();

            if (current === AppState.PLAYING) {

                sound.play('ui_panel', {
                    pitch: 0.85
                });
            }
        }
    }


    // ==================================================
    // CATEGORIES
    // ==================================================

    selectCategory(id) {

        if (getAppState() !== AppState.INVENTORY) {

            return false;
        }

        const exists = this.toolController.groups.some(
            group => group.id === id
        );

        if (!exists) return false;

        if (this.activeCategory === id) return false;

        this.activeCategory = id;

        this.view.setActiveCategory(id);

        this.renderTools();

        this.view.clearFeedback();

        return true;
    }


    // ==================================================
    // TOOL SELECTION
    // ==================================================

    selectTool(id) {

        if (getAppState() !== AppState.INVENTORY) {

            return false;
        }

        const selected =
            this.toolController.selectById(id);

        if (selected) {

            this.view.clearFeedback();
        }

        return selected;
    }


    handleToolChange(event) {

        if (!this.isOpen) return;

        switch (event.type) {

            case ToolChangeType.SELECTION:

                this.view.setActiveTool(
                    event.current?.id
                );

                this.view.renderDetails(
                    event.current
                );

                this.view.syncSlots(
                    event.current?.id
                );

                break;

            case ToolChangeType.RADIUS:

                this.view.setRadius(
                    event.current
                );

                break;
        }
    }


    // ==================================================
    // BRUSH
    // ==================================================

    setRadius(radius) {

        if (getAppState() !== AppState.INVENTORY) {

            return false;
        }

        return this.toolController.setRadius(radius);
    }


    // ==================================================
    // HOTBAR
    // ==================================================

    assignSlot(index) {

        if (getAppState() !== AppState.INVENTORY) {

            return false;
        }

        const tool = this.toolController.active;

        if (!tool) return false;

        return this.hotbar.setSlot(index, tool);
    }


    handleHotbarChange(event) {

        if (
            !this.isOpen ||
            event.type !== 'slot-changed'
        ) {

            return;
        }


        this.view.updateSlot(
            event.index,
            event.current,
            this.toolController.active?.id
        );

        this.view.showAssignment(
            event.index,
            event.current
        );
    }


    // ==================================================
    // RENDER
    // ==================================================

    render() {

        const active = this.toolController.active;

        this.view.refreshLanguage();

        this.view.renderCategories(
            this.toolController.groups,
            this.activeCategory
        );

        this.renderTools();

        this.view.renderDetails(active);

        this.view.setRadius(
            this.toolController.radius
        );

        this.view.renderSlots(
            this.hotbar.getSlots(),
            active?.id
        );
    }


    renderTools() {

        const tools =
            this.toolController.getToolsByGroup(
                this.activeCategory
            );

        this.view.renderTools(
            tools,
            this.toolController.active?.id
        );
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        if (this.isOpen) {

            this.render();

            this.view.closeButton.focus({
                preventScroll: true
            });

        } else {

            this.view.refreshLanguage();
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        if (getAppState() === AppState.INVENTORY) {

            this.close();
        }

        this.unsubscribeAppState?.();
        this.unsubscribeTools?.();
        this.unsubscribeHotbar?.();
        this.unsubscribeLanguage?.();

        this.unsubscribeAppState = null;
        this.unsubscribeTools = null;
        this.unsubscribeHotbar = null;
        this.unsubscribeLanguage = null;

        this.view.destroy();
    }
}