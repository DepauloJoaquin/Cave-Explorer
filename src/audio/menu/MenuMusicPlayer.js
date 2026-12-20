export class MenuMusicPlayer {

    constructor(source) {

        this.audio = new Audio(source);

        this.audio.loop = true;
        this.audio.preload = 'auto';
        this.audio.volume = 0;

        this.targetVolume = 0;

        this.fadeFrame = null;
        this.fadeResolve = null;

        this.playRequest = 0;
    }


    // ==================================================
    // PLAYBACK
    // ==================================================

    async play() {

        const request = ++this.playRequest;

        try {

            await this.audio.play();

            if (request !== this.playRequest) {
                return false;
            }

            return true;

        } catch (error) {

            if (
                error.name !== 'NotAllowedError' &&
                error.name !== 'AbortError'
            ) {
                console.warn(
                    '[MenuMusic] Playback error:',
                    error
                );
            }

            return false;
        }
    }

    pause() {

        this.playRequest++;

        this.cancelFade();

        this.audio.pause();
    }

    get isPlaying() {

        return !this.audio.paused;
    }


    // ==================================================
    // VOLUME
    // ==================================================

    setVolume(volume) {

        this.cancelFade();

        this.targetVolume = Math.max(
            0,
            Math.min(1, volume)
        );

        this.audio.volume = this.targetVolume;
    }


    // ==================================================
    // FADES
    // ==================================================

    fadeTo(volume, duration = 500) {

        this.cancelFade();

        const target = Math.max(
            0,
            Math.min(1, volume)
        );

        this.targetVolume = target;

        if (duration <= 0) {

            this.audio.volume = target;

            return Promise.resolve(true);
        }

        const initialVolume = this.audio.volume;

        const startTime = performance.now();

        return new Promise((resolve) => {

            this.fadeResolve = resolve;

            const animate = (now) => {

                const progress = Math.min(
                    (now - startTime) / duration,
                    1
                );

                this.audio.volume =
                    initialVolume +
                    (target - initialVolume) * progress;

                if (progress < 1) {

                    this.fadeFrame =
                        requestAnimationFrame(animate);

                    return;
                }

                this.fadeFrame = null;
                this.fadeResolve = null;

                resolve(true);
            };

            this.fadeFrame =
                requestAnimationFrame(animate);
        });
    }

    cancelFade() {

        if (this.fadeFrame !== null) {

            cancelAnimationFrame(this.fadeFrame);

            this.fadeFrame = null;
        }

        const resolve = this.fadeResolve;

        this.fadeResolve = null;

        resolve?.(false);
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    stop() {

        this.pause();

        this.audio.currentTime = 0;
        this.audio.volume = 0;
    }

    destroy() {

        this.stop();

        this.audio.removeAttribute('src');

        this.audio.load();
    }
}