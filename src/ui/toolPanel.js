import {
    ToolController,
    ToolChangeType
} from '../tools/ToolController.js';

import {
    AppState,
    getAppState
} from '../core/appState.js';

import {
    onLanguageChange
} from '../i18n/i18n.js';

import {
    ProbeView
} from './hud/ProbeView.js';

import {
    InventoryButton
} from './hud/InventoryButton.js';

import {
    DebugController
} from '../debug/DebugController.js';

import '../styles/explorationHud.css';


// ======================================================
// TOOL PANEL - TEMPORARY COMPATIBILITY ADAPTER
// ======================================================
//
// El panel lateral ya no se construye.
//
// Esta clase conserva temporalmente la interfaz que
// GameRuntime utiliza para conectar los componentes.
//
// No administra herramientas ni construye inventarios.
//
// ======================================================

export class ToolPanel {

    constructor(root, controller = null) {

        this.controller = controller ?? new ToolController();

        this.ownsController = controller === null;

        this.onSelect = null;

        this.build(root);

        this.bindController();

        this.unsubscribeLanguage = onLanguageChange(

            () => this.refreshLanguage()
        );
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const container = document.createElement('div');

        container.className = 'exploration-hud';

        root.appendChild(container);

        this.panel = container;


        // Sensor ambiental.

        this.probe = new ProbeView(container);


        // Acceso al inventario.

        this.inventoryButton = new InventoryButton(
            container
        );


        // Compatibilidad con la inserción del botón
        // que realiza actualmente GameRuntime.

        this.collapseButton =

            this.inventoryButton.anchor;


        // Controles técnicos independientes.

        this.debugController = new DebugController(
            container
        );
    }


    // ==================================================
    // CONTROLLER
    // ==================================================

    bindController() {

        this.unsubscribeController =

            this.controller.subscribe(event => {

                if (

                    event.type === ToolChangeType.SELECTION

                ) {

                    this.onSelect?.(event.current);
                }
            });
    }


    get active() {

        return this.controller.active;
    }


    get radius() {

        return this.controller.radius;
    }


    // ==================================================
    // TOOL ACTIONS
    // ==================================================

    select(tool) {

        return this.controller.select(tool);
    }


    cycle(step) {

        if (

            getAppState() !== AppState.PLAYING

        ) return null;

        return this.controller.cycle(step);
    }


    changeRadius(delta) {

        return this.controller.changeRadius(delta);
    }


    // ==================================================
    // PROBE
    // ==================================================

    showProbe(result) {

        this.probe.update(result);
    }


    // ==================================================
    // DEBUG
    // ==================================================

    addToggle(label, key, onChange, color) {

        return this.debugController.addToggle(

            label,

            key,

            onChange,

            color
        );
    }


    toggle() {

        this.debugController.togglePanel();
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.probe.refreshLanguage();

        this.debugController.refreshLanguage();
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.unsubscribeController?.();

        this.unsubscribeLanguage?.();

        this.unsubscribeController = null;

        this.unsubscribeLanguage = null;

        this.onSelect = null;


        this.debugController.destroy();

        this.inventoryButton.destroy();

        this.probe.destroy();


        if (this.ownsController) {

            this.controller.destroy();
        }


        this.panel.remove();
    }
}