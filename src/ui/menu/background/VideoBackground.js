import {
    BackgroundStrategy
} from './BackgroundStrategy.js';

export class VideoBackground extends BackgroundStrategy {

    constructor(source) {

        super();

        this.source = source;

        this.element = null;

        this.revision = 0;
    }


    // ==================================================
    // INITIALIZATION
    // ==================================================

    mount(container) {

        if (this.element) return;

        const video = document.createElement('video');

        video.className =
            'menu-background-video';

        video.muted = true;

        video.defaultMuted = true;

        video.loop = true;

        video.playsInline = true;

        video.controls = false;

        video.preload = 'none';

        video.disablePictureInPicture = true;

        video.setAttribute(
            'aria-hidden',
            'true'
        );

        this.element = video;

        container.appendChild(video);
    }


    // ==================================================
    // PLAYBACK
    // ==================================================

    async show() {

        if (!this.element) return false;

        const video = this.element;

        const revision = ++this.revision;

        if (!video.getAttribute('src')) {

            video.src = this.source;
        }

        try {

            await video.play();

            if (
                revision !== this.revision ||
                video !== this.element
            ) {

                return false;
            }

            video.classList.add('is-visible');

            return true;

        } catch (error) {

            if (revision === this.revision) {

                video.classList.remove('is-visible');

                console.warn(
                    '[MenuBackground] Video unavailable:',
                    error
                );
            }

            return false;
        }
    }


    hide() {

        this.revision++;

        if (!this.element) return;

        this.element.pause();

        this.element.classList.remove(
            'is-visible'
        );
    }


    // ==================================================
    // RESOURCE MANAGEMENT
    // ==================================================

    destroy() {

        this.hide();

        if (!this.element) return;

        this.element.removeAttribute('src');

        this.element.load();

        this.element.remove();

        this.element = null;
    }
}