class LoadingProgress {

    constructor() {

        this.listeners = new Set();

        this.reset();
    }

    reset() {

        this.startedAt = performance.now();

        this.previousTime = this.startedAt;

        this.current = null;

        this.history = [];
    }

    report(percent, key) {

        const now = performance.now();

        if (this.current) {

            this.history.push({

                stage: this.current.key,

                milliseconds: Math.round(
                    now - this.previousTime
                )
            });
        }

        this.previousTime = now;

        this.current = { percent, key };

        for (const listener of this.listeners) {

            listener(this.current);
        }
    }

    subscribe(listener) {

        this.listeners.add(listener);

        return () => this.listeners.delete(listener);
    }

    printReport() {

        console.group('Cave Explorer — Startup performance');

        console.table(this.history);

        console.info(
            `Total: ${Math.round(
                performance.now() - this.startedAt
            )} ms`
        );

        console.groupEnd();
    }
}

export const loadingProgress = new LoadingProgress();