export class BackgroundStrategy {

    mount(container) {

        throw new Error('mount() must be implemented');
    }

    async show() {

        throw new Error('show() must be implemented');
    }

    hide() {

        throw new Error('hide() must be implemented');
    }

    destroy() {

        throw new Error('destroy() must be implemented');
    }
}