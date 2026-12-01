// =====================================================================
// BARRA DE HABILIDADES (teclas 1 a 0)
// =====================================================================
// Acceso rápido a 10 habilidades, aparte del panel de elementos:
//   1-9, 0           elegir la habilidad de esa ranura
//   Shift + número   guardar en esa ranura lo que esté elegido en el
//                    panel (se recuerda en este navegador)
//   click            elegir la ranura
// Elegir una ranura selecciona esa herramienta en el panel, así que el
// arma dispara eso con el click derecho.
// =====================================================================

import { TOOLS } from '../tools/tools.js';
import { sound } from '../audio/sound.js';

const DEFAULT_SLOTS = [
    'element:lava',     // 1
    'element:water',    // 2
    'explosion',        // 3
    'element:acid',     // 4
    'cold',             // 5
    'heat',             // 6
    'element:oil',      // 7
    'element:salt',     // 8
    'element:ice',      // 9
    'erase'             // 0
];

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const STORAGE_KEY = 'cave-explorer-hotbar';

// Nombres cortos para que entren en la ranura
const SHORT = {
    'element:acid': 'Ácido',
    'element:brine': 'Salada',
    'element:molten_iron': 'Hierro f.',
    'element:molten_glass': 'Vidrio f.',
    'element:co2': 'CO2',
    'element:acid_gas': 'Gas ácido',
    'element:hydrogen': 'Hidróg.',
    'element:deep_rock': 'Granito',
    'element:dry_ice': 'H. seco',
    'element:ore': 'Veta',
    'explosion': 'Granada',
    'shotgun': 'Escopeta',
    'ar15': 'AR15',
    'erase': 'Desintegr.'
};

function shortName(tool) {
    return SHORT[tool.id] ?? tool.name.split(' ')[0];
}

export class Hotbar {
    constructor(root, toolPanel) {
        this.toolPanel = toolPanel;
        this.slots = this.load();

        const bar = document.createElement('div');
        bar.className = 'hotbar';
        bar.innerHTML = `
            <div class="hotbar-slots"></div>
            <div class="hotbar-hint">1–0: habilidad · Shift + número: guardar la elegida en el panel</div>
        `;
        root.appendChild(bar);
        this.bar = bar;
        this.slotsEl = bar.querySelector('.hotbar-slots');

        this.render();

        window.addEventListener('keydown', (event) => {
            const match = /^Digit(\d)$/.exec(event.code);
            if (!match || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;

            const index = KEYS.indexOf(match[1]);

            if (event.shiftKey) {
                this.assign(index, this.toolPanel.active);
            } else {
                this.use(index);
            }

            event.preventDefault();
        });
    }

    load() {
        let saved = null;
        try {
            saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        } catch {
            saved = null;
        }

        return DEFAULT_SLOTS.map((id, k) => {
            const savedId = Array.isArray(saved) ? saved[k] : null;
            return TOOLS.find((t) => t.id === savedId) ?? TOOLS.find((t) => t.id === id) ?? null;
        });
    }

    save() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.slots.map((t) => t?.id ?? null)));
        } catch {
            // sin almacenamiento (modo privado): se pierde al recargar
        }
    }

    render() {
        this.slotsEl.innerHTML = '';
        this.buttons = [];

        this.slots.forEach((tool, k) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'hotbar-slot';
            // Elegir la habilidad ya suena ('select' en main.js)
            button.dataset.sound = 'none';
            button.dataset.hover = 'on';
            button.style.setProperty('--slot-color', tool?.color ?? '#34506a');
            button.title = tool ? `${tool.name} (tecla ${KEYS[k]})` : `Vacía (Shift + ${KEYS[k]} para guardar)`;
            button.innerHTML = `
                <span class="hotbar-key">${KEYS[k]}</span>
                <span class="hotbar-icon">${tool?.icon ?? ''}</span>
                <span class="hotbar-name">${tool ? shortName(tool) : '—'}</span>
            `;
            button.addEventListener('click', () => this.use(k));
            this.slotsEl.appendChild(button);
            this.buttons.push(button);
        });

        this.sync(this.toolPanel.active);
    }

    use(index) {
        const tool = this.slots[index];
        if (!tool) return;
        this.toolPanel.select(tool);
        this.pulse(index);
    }

    assign(index, tool) {
        if (!tool) return;
        this.slots[index] = tool;
        this.save();
        this.render();
        this.pulse(index);
        sound.play('ui_save', { pitch: 0.9 + index * 0.025 });
    }

    pulse(index) {
        const button = this.buttons[index];
        if (!button) return;
        button.classList.remove('pulse');
        void button.offsetWidth; // reiniciar la animación
        button.classList.add('pulse');
    }

    // Marcar la ranura de la herramienta elegida (venga de donde venga)
    sync(tool) {
        this.buttons?.forEach((button, k) => {
            button.classList.toggle('active', this.slots[k] === tool);
        });
    }
}
