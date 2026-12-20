import {
    settings,
    applyPreset,
    resetSettings,
    resetGroup,
    onSettingsChange,
    CAMERA_DEFAULTS,
    PARTICLE_DEFAULTS
} from '../../core/settings.js';

export class SettingsController {

    constructor(view, { onTestSound = null } = {}) {

        this.view = view;

        this.onTestSound = onTestSound;

        this.unsubscribe = null;

        this.initialized = false;
    }

    init() {

        if (this.initialized) return;

        this.view.build({

            applyPreset: (preset) => {

                applyPreset(preset);
            },

            resetCamera: () => {

                resetGroup(CAMERA_DEFAULTS);
            },

            resetParticles: () => {

                resetGroup(PARTICLE_DEFAULTS);
            },

            resetAll: () => {

                resetSettings();
            },

            testSound: this.onTestSound

        });

        this.unsubscribe = onSettingsChange(() => {

            this.refresh();
        });

        this.initialized = true;

        this.refresh();
    }

    refresh() {

        this.view.refresh(settings);
    }

    destroy() {

        if (!this.initialized) return;

        this.unsubscribe?.();

        this.unsubscribe = null;

        this.view.destroy();

        this.initialized = false;
    }
}