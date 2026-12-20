import {
    BackgroundStrategy
} from './BackgroundStrategy.js';

export class StaticBackground extends BackgroundStrategy {

    constructor(source) {

        super();

        this.source = source;

        this.element = null;
    }


    mount(container) {

        if (this.element) return;

        this.element = document.createElement('img');

        this.element.className =
            'menu-background-image';

        this.element.src = this.source;

        this.element.alt = '';

        this.element.draggable = false;

        this.element.setAttribute(
            'aria-hidden',
            'true'
        );

        container.appendChild(this.element);
    }


    async show() {

        if (!this.element) return false;

        this.element.hidden = false;

        return true;
    }


    hide() {

        if (!this.element) return;

        this.element.hidden = true;
    }


    destroy() {

        this.element?.remove();

        this.element = null;
    }
}