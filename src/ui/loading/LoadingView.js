import { translate } from '../../i18n/i18n.js';

import {
    loadingProgress
} from '../../core/loading/LoadingProgress.js';

import '../../styles/loadingScreen.css';


export class LoadingView {

    constructor(root = document.body) {

        this.element = document.createElement('div');

        this.element.className = 'loading-screen';

        this.element.hidden = true;

        this.element.innerHTML = `

            <div class="loading-content">

                <div class="loading-symbol">◆</div>

                <h1>CAVE EXPLORER</h1>

                <span class="loading-subtitle"></span>

                <div class="loading-information">

                    <span
                        class="loading-status"
                        role="status"
                    ></span>

                    <span class="loading-percent">
                        0%
                    </span>

                </div>

                <progress
                    class="loading-progress"
                    max="100"
                    value="0"
                    aria-label="Loading"
                ></progress>

                <p class="loading-tip"></p>

            </div>
        `;

        root.appendChild(this.element);

        this.status = this.element.querySelector(
            '.loading-status'
        );

        this.percent = this.element.querySelector(
            '.loading-percent'
        );

        this.progress = this.element.querySelector(
            '.loading-progress'
        );

        this.unsubscribe = loadingProgress.subscribe(
            state => this.update(state)
        );
    }


    // ==================================================
    // VISIBILITY
    // ==================================================

    show() {

        this.element.querySelector(
            '.loading-subtitle'
        ).textContent = translate('loading.subtitle');

        this.element.querySelector(
            '.loading-tip'
        ).textContent = translate('loading.tip');

        this.progress.setAttribute(
            'aria-label',
            translate('loading.subtitle')
        );

        this.update({

            percent: 0,

            key: 'loading.preparing'
        });

        this.element.hidden = false;
    }


    hide() {

        this.element.hidden = true;
    }


    // ==================================================
    // PROGRESS
    // ==================================================

    update({ percent, key }) {

        this.status.textContent = translate(key);

        this.percent.textContent = `${percent}%`;

        this.progress.value = percent;
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this.unsubscribe?.();

        this.element.remove();
    }
}