export class FullscreenController {

    constructor({
        onExit = () => {}
    } = {}) {

        this.onExit = onExit;

        this.wasFullscreen = Boolean(
            document.fullscreenElement
        );

        this.intentionalExit = false;

        this.pending = false;

        this.lastExternalExit = -Infinity;

        this.abortController = null;
    }


    // ==================================================
    // INITIALIZATION
    // ==================================================

    init() {

        if (this.abortController) return;

        this.abortController = new AbortController();

        this.wasFullscreen = Boolean(
            document.fullscreenElement
        );

        document.addEventListener(

            'fullscreenchange',

            () => this.handleChange(),

            {
                signal: this.abortController.signal
            }
        );
    }


    // ==================================================
    // STATE QUERIES
    // ==================================================

    get isFullscreen() {

        return Boolean(
            document.fullscreenElement
        );
    }

    shouldIgnoreEscape() {

        return (

            this.isFullscreen ||

            this.wasFullscreen ||

            performance.now() -
                this.lastExternalExit < 300
        );
    }


    // ==================================================
    // FULLSCREEN TOGGLE
    // ==================================================

    async toggle() {

        if (this.pending) return;

        this.pending = true;

        try {

            if (this.isFullscreen) {

                this.intentionalExit = true;

                await document.exitFullscreen();

            } else {

                await document.documentElement
                    .requestFullscreen();
            }

        } catch (error) {

            this.intentionalExit = false;

            console.warn(
                '[FullscreenController]',
                error
            );

        } finally {

            this.pending = false;
        }
    }


    // ==================================================
    // STATE CHANGES
    // ==================================================

    handleChange() {

        const isFullscreen = this.isFullscreen;

        const exited =
            this.wasFullscreen && !isFullscreen;

        this.wasFullscreen = isFullscreen;

        if (!exited) return;

        const intentional = this.intentionalExit;

        this.intentionalExit = false;

        if (intentional) return;

        this.lastExternalExit = performance.now();

        this.onExit();
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.abortController?.abort();

        this.abortController = null;

        this.intentionalExit = false;

        this.lastExternalExit = -Infinity;
    }
}