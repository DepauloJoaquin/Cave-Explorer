import {
    toolText,
    getElementName
} from '../../i18n/toolLocalization.js';


export class ProbeView {

    constructor(root) {

        this.lastResult = null;

        this.build(root);

        this.refreshLanguage();
    }


    // ==================================================
    // BUILD
    // ==================================================

    build(root) {

        const element = document.createElement('aside');

        element.className = 'exploration-probe';

        element.innerHTML = `

            <div class="exploration-probe-header">

                <span class="exploration-probe-indicator"></span>

                <span class="exploration-probe-label"></span>

            </div>

            <div class="exploration-probe-content">

                <span class="exploration-probe-material">—</span>

                <strong class="exploration-probe-temperature">—</strong>

            </div>

        `;

        root.appendChild(element);

        this.element = element;

        this.label = element.querySelector(
            '.exploration-probe-label'
        );

        this.material = element.querySelector(
            '.exploration-probe-material'
        );

        this.temperature = element.querySelector(
            '.exploration-probe-temperature'
        );

        this.indicator = element.querySelector(
            '.exploration-probe-indicator'
        );
    }


    // ==================================================
    // UPDATE
    // ==================================================

    update(result) {

        if (!result) return;

        this.lastResult = result;

        const name = result.element

            ? getElementName(result.element)

            : toolText('air');

        const temperature = Number.isFinite(result.temp)

            ? `${Math.round(result.temp)} °C`

            : '—';


        // Evitar escrituras innecesarias en el DOM.

        if (this.material.textContent !== name) {

            this.material.textContent = name;
        }

        if (this.temperature.textContent !== temperature) {

            this.temperature.textContent = temperature;
        }


        const tier = this.getTemperatureTier(result.temp);

        if (this.element.dataset.temperature !== tier) {

            this.element.dataset.temperature = tier;
        }
    }


    getTemperatureTier(temperature) {

        if (!Number.isFinite(temperature)) {

            return 'normal';
        }

        if (temperature >= 500) {

            return 'extreme';
        }

        if (temperature >= 60) {

            return 'hot';
        }

        if (temperature <= 0) {

            return 'cold';
        }

        return 'normal';
    }


    // ==================================================
    // LOCALIZATION
    // ==================================================

    refreshLanguage() {

        this.label.textContent = toolText('probe');

        if (this.lastResult) {

            this.update(this.lastResult);
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.lastResult = null;

        this.element.remove();
    }
}