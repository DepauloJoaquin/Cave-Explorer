import {
    onLanguageChange
} from '../../i18n/i18n.js';

import {
    toolText
} from '../../i18n/toolLocalization.js';


export class InventoryButton {

    constructor(root, onOpen) {

        this.onOpen = onOpen;

        this.abortController = new AbortController();

        this.build(root);

        this.bindEvents();

        this.refreshLanguage();

        this.unsubscribeLanguage = onLanguageChange(
            () => this.refreshLanguage()
        );
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const element = document.createElement('div');

        element.className =
            'exploration-inventory-access';

        const header = document.createElement('div');

        header.className =
            'exploration-inventory-header';

        const button = document.createElement('button');

        button.type = 'button';

        button.className = 'sound-toggle';

        button.dataset.hover = 'on';

        button.dataset.sound = 'none';

        header.appendChild(button);

        element.appendChild(header);

        root.appendChild(element);

        this.element = element;

        this.button = button;
    }


    // ==================================================
    // EVENTS
    // ==================================================

    bindEvents() {

        this.button.addEventListener(

            'click',

            () => this.onOpen?.(),

            {
                signal: this.abortController.signal
            }
        );
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.button.textContent =
            `${toolText('inventoryButton')} [TAB]`;

        this.button.title =
            toolText('inventoryOpen');

        this.button.setAttribute(

            'aria-label',

            toolText('inventoryOpen')
        );
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController.abort();

        this.unsubscribeLanguage?.();

        this.unsubscribeLanguage = null;

        this.onOpen = null;

        this.element.remove();
    }
}