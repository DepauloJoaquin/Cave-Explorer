import { translate } from '../../i18n/i18n.js';

import {
    settings,
    updateSettings
} from '../../core/settings.js';

import '../../styles/tutorial.css';


const SECTIONS = [

    { id: 'movement', icon: '01', keys: ['W A S D', 'SPACE'] },

    { id: 'combat', icon: '02', keys: ['LMB', 'X'] },

    { id: 'elements', icon: '03', keys: ['RMB'] },

    { id: 'inventory', icon: '04', keys: ['TAB'] },

    { id: 'abilities', icon: '05', keys: ['1–0', 'Q / E', 'SHIFT + 1–0'] },

    { id: 'brush', icon: '06', keys: ['SCROLL'] }
];


export class TutorialView {

    constructor(root = document.body) {

        this.root = root;
    }

    show() {

        return new Promise(resolve => {

            const dialog = document.createElement('dialog');

            dialog.className = 'tutorial-dialog';

            dialog.setAttribute(
                'aria-labelledby',
                'tutorial-title'
            );

            dialog.innerHTML = `

                <header class="tutorial-header">

                    <span class="tutorial-eyebrow">
                        ◆ CAVE EXPLORER
                    </span>

                    <h2 id="tutorial-title"></h2>

                    <p class="tutorial-description"></p>

                </header>

                <div class="tutorial-content"></div>

                <footer class="tutorial-footer">

                    <label class="tutorial-preference">

                        <input type="checkbox">

                        <span></span>

                    </label>

                    <button
                        type="button"
                        class="tutorial-start"
                        data-sound="ui_select"
                        data-hover="on"
                        autofocus
                    ></button>

                </footer>
            `;

            const find = selector =>
                dialog.querySelector(selector);


            find('#tutorial-title').textContent =
                translate('tutorial.title');

            find('.tutorial-description').textContent =
                translate('tutorial.description');

            find('.tutorial-preference span').textContent =
                translate('tutorial.dontShow');

            find('.tutorial-start').textContent =
                translate('tutorial.start');


            const content = find('.tutorial-content');

            for (const section of SECTIONS) {

                content.appendChild(
                    this.createSection(section)
                );
            }

            const checkbox = find('input');

            checkbox.checked = !settings.showTutorial;


            function finish() {

                updateSettings({

                    showTutorial: !checkbox.checked
                });

                dialog.close();
            }

            find('.tutorial-start').addEventListener(
                'click',
                finish
            );

            dialog.addEventListener('cancel', event => {

                event.preventDefault();

                finish();
            });

            dialog.addEventListener('keydown', event => {

                event.stopPropagation();
            });

            dialog.addEventListener('close', () => {

                dialog.remove();

                resolve();

            }, { once: true });

            this.root.appendChild(dialog);

            dialog.showModal();
        });
    }


    createSection(section) {

        const article = document.createElement('article');

        article.className = 'tutorial-section';

        const icon = document.createElement('span');

        icon.className = 'tutorial-number';

        icon.textContent = section.icon;


        const content = document.createElement('div');

        const title = document.createElement('h3');

        title.textContent = translate(
            `tutorial.sections.${section.id}.title`
        );

        const description = document.createElement('p');

        description.textContent = translate(
            `tutorial.sections.${section.id}.description`
        );


        const keys = document.createElement('div');

        keys.className = 'tutorial-keys';

        for (const key of section.keys) {

            const element = document.createElement('kbd');

            element.textContent = key;

            keys.appendChild(element);
        }

        content.append(title, description, keys);

        article.append(icon, content);

        return article;
    }
}