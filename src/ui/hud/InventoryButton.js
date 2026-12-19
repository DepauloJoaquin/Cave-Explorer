export class InventoryButton {

    constructor(root) {

        this.build(root);
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const element = document.createElement('div');

        element.className = 'exploration-inventory-access';


        const header = document.createElement('div');

        // Compatibilidad temporal con GameRuntime.

        header.className =
            'tool-header exploration-inventory-header';


        const anchor = document.createElement('span');

        anchor.hidden = true;

        anchor.setAttribute('aria-hidden', 'true');


        header.appendChild(anchor);

        element.appendChild(header);

        root.appendChild(element);


        this.element = element;

        this.header = header;

        this.anchor = anchor;
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.element.remove();
    }
}