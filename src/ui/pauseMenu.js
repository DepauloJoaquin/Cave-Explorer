// =====================================================================
// MENÚ DE PAUSA (tecla Escape)
// =====================================================================
// Pausa el juego y muestra la configuración en pestañas:
//   Gráficos  preset, escala de render (FSR), nitidez, RTX, frame
//             generation, calidad de líquidos, luces, FPS...
//   Sonido    volumen general, efectos, ambiente, silencio
//   Efectos   animaciones, hit-stop, temblor, viñeta de daño
//   Controles teclas del juego
// Todo cambio se aplica al instante y se guarda (core/settings.js).
// =====================================================================

import {
    settings,
    updateSettings,
    applyPreset,
    resetSettings,
    resetGroup,
    onSettingsChange,
    RENDER_SCALES,
    CAMERA_DEFAULTS,
    PARTICLE_DEFAULTS,
    FPS_VSYNC,
    FPS_UNLIMITED
} from '../core/settings.js';
import { sound } from '../audio/sound.js';

const TABS = [
    { id: 'graphics', label: 'Gráficos' },
    { id: 'camera', label: 'Cámara' },
    { id: 'particles', label: 'Partículas' },
    { id: 'sound', label: 'Sonido' },
    { id: 'effects', label: 'Efectos' },
    { id: 'controls', label: 'Controles' }
];

const FPS_OPTIONS = [
    { value: 30, label: '30' },
    { value: 60, label: '60' },
    { value: 120, label: '120' },
    { value: 144, label: '144' },
    { value: 165, label: '165' },
    { value: 240, label: '240' },
    { value: 360, label: '360' },
    { value: FPS_VSYNC, label: 'V-Sync (lo que dé el monitor)' },
    { value: FPS_UNLIMITED, label: 'Sin límite (sin V-Sync · rendimiento real)' }
];

const mult = (v) => `${Math.round(v * 100)}%`;

const PRESET_OPTIONS = [
    { value: 'minimo', label: 'Mínimo · todo al mínimo, sin límite de FPS' },
    { value: 'bajo', label: 'Bajo · gráficos integrados' },
    { value: 'medio', label: 'Medio' },
    { value: 'alto', label: 'Alto' },
    { value: 'ultra', label: 'Ultra' },
    { value: 'personalizado', label: 'Personalizado', disabled: true }
];

const UPSCALERS = [
    { value: 'temporal', label: 'FSR temporal · estilo FSR 2/3 (acumula frames)' },
    { value: 'fsr', label: 'FSR 1 · espacial + nitidez (CAS)' },
    { value: 'nearest', label: 'Pixel perfecto (vecino más cercano)' },
    { value: 'fsr4', label: 'FSR 4.1 · IA: requiere RDNA 4 y app nativa', disabled: true },
    { value: 'dlss', label: 'DLSS · requiere app nativa y GPU NVIDIA', disabled: true }
];

const CONTROLS = [
    ['W A S D / flechas', 'moverse · W / espacio: propulsor'],
    ['Click izquierdo', 'disparar (escopeta / AR15)'],
    ['X', 'cambiar entre escopeta y AR15'],
    ['Click derecho', 'disparar el elemento elegido'],
    ['Rueda', 'pincel: caudal · potencia del láser y los rayos · dispersión de la escopeta'],
    ['1 – 0 · Q / E', 'elegir habilidad'],
    ['Shift + número', 'guardar habilidad en esa tecla'],
    ['T', 'ocultar panel de herramientas'],
    ['+ / − · Ctrl + rueda', 'zoom de la cámara'],
    ['N', 'silenciar'],
    ['F', 'pantalla completa'],
    ['F10', 'monitor de rendimiento (benchmark)'],
    ['Esc', 'pausa y configuración']
];

export class PauseMenu {
    constructor({ onOpen, onClose, onRestart }) {
        this.onOpen = onOpen;
        this.onClose = onClose;
        this.onRestart = onRestart;
        this.open = false;
        this.tab = 'graphics';
        this.controls = new Map(); // clave de settings -> función que refresca el control

        this.build();

        window.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || event.repeat) return;
            event.preventDefault();
            this.toggle();
        });

        onSettingsChange(() => this.refresh());
    }

    // -----------------------------------------------------------------
    // CONSTRUCCIÓN
    // -----------------------------------------------------------------

    build() {
        const root = document.createElement('div');
        root.className = 'pause-menu';
        root.hidden = true;
        root.innerHTML = `
            <div class="pause-panel" role="dialog" aria-modal="true" aria-labelledby="pause-title">
                <header class="pause-head">
                    <div>
                        <h2 id="pause-title">PAUSA</h2>
                        <p class="pause-gpu"></p>
                    </div>
                    <button type="button" class="pause-close" aria-label="Cerrar menú" data-sound="none" data-hover="on">Esc</button>
                </header>
                <nav class="pause-tabs" role="tablist"></nav>
                <div class="pause-body"></div>
                <footer class="pause-foot">
                    <button type="button" class="pause-btn ghost" data-act="defaults" data-sound="ui_back">Restablecer valores</button>
                    <button type="button" class="pause-btn ghost" data-act="restart" data-sound="ui_back">Reiniciar partida</button>
                    <button type="button" class="pause-btn primary" data-act="resume" data-sound="none" data-hover="on">Continuar</button>
                </footer>
            </div>`;

        document.body.appendChild(root);
        this.root = root;
        this.body = root.querySelector('.pause-body');

        root.querySelector('.pause-close').addEventListener('click', () => this.close());
        root.querySelector('[data-act="resume"]').addEventListener('click', () => this.close());
        root.querySelector('[data-act="restart"]').addEventListener('click', () => {
            this.close();
            this.onRestart?.();
        });
        root.querySelector('[data-act="defaults"]').addEventListener('click', () => resetSettings());

        // Click fuera del panel: continuar
        root.addEventListener('pointerdown', (event) => {
            if (event.target === root) this.close();
        });

        const nav = root.querySelector('.pause-tabs');
        this.tabButtons = TABS.map((tab) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.role = 'tab';
            button.textContent = tab.label;
            button.addEventListener('click', () => this.showTab(tab.id));
            nav.appendChild(button);
            return { id: tab.id, button };
        });

        this.sections = {
            graphics: this.buildGraphics(),
            camera: this.buildCamera(),
            particles: this.buildParticles(),
            sound: this.buildSound(),
            effects: this.buildEffects(),
            controls: this.buildControls()
        };
        for (const section of Object.values(this.sections)) this.body.appendChild(section);

        this.showTab(this.tab);
    }

    buildGraphics() {
        const s = this.section();

        this.group(s, 'Calidad');
        this.select(s, 'preset', 'Preset', PRESET_OPTIONS, (value) => applyPreset(value),
            'BAJO está pensado para gráficos integrados (Intel UHD/Iris, Radeon Vega). Los presets también ajustan ' +
            'la física de partículas (subpasos y zona simulada), que en placas dedicadas es lo que más pesa.');
        this.select(s, 'fpsCap', 'Límite de FPS', FPS_OPTIONS, null,
            'V-Sync: tantos FPS como Hz tenga tu monitor. Sin límite: el juego calcula todos los frames que puede ' +
            '(la física sigue a 60 pasos fijos por segundo, así que nada cambia de velocidad).');
        this.select(s, 'dprCap', 'Densidad de píxeles', [
            { value: 1, label: '1x (recomendado en integradas)' },
            { value: 1.5, label: '1.5x' }, { value: 2, label: '2x (pantallas retina)' }
        ]);
        this.switchRow(s, 'showFps', 'Mostrar FPS');

        this.group(s, 'Escalado (FSR)');
        this.select(s, 'renderScale', 'Resolución de render', RENDER_SCALES,
            null, 'Dibuja el mundo a menos resolución y lo escala. 50% = 4 veces menos píxeles.');
        this.select(s, 'upscaler', 'Escalador', UPSCALERS, null,
            'Temporal reconstruye resolución completa juntando varios frames (con escala menor a 100%). ' +
            'FSR 4.1 y DLSS usan IA dentro del driver con SDK nativos (DX12/Vulkan): los navegadores no los exponen.');
        this.slider(s, 'sharpness', 'Nitidez', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`);

        this.group(s, 'Frame generation');
        this.switchRow(s, 'frameGen', 'Frame generation (FG)',
            'Dibuja 1 de cada 2 frames; el otro se genera re-proyectando el anterior con el movimiento de la cámara.');

        this.group(s, 'Iluminación');
        this.slider(s, 'brightness', 'Brillo de la cueva', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`,
            'Cuánto se ve lo que no está iluminado por ninguna luz.');
        this.switchRow(s, 'rtx', 'RTX · trazado de rayos 2D',
            'Sombras suaves por rayo, oclusión ambiental y haces de luz en el aire.');
        this.select(s, 'rtxQuality', 'Calidad de rayos', [
            { value: 'bajo', label: 'Baja (10 pasos)' },
            { value: 'medio', label: 'Media (18 pasos)' },
            { value: 'alto', label: 'Alta (32 pasos)' }
        ]);
        this.select(s, 'lightRes', 'Resolución de luces', [
            { value: 0.25, label: '25%' }, { value: 0.33, label: '33%' },
            { value: 0.5, label: '50%' }, { value: 0.75, label: '75%' }
        ]);
        this.slider(s, 'maxLights', 'Luces de partículas', 4, 31, 1, (v) => `${v}`);
        this.switchRow(s, 'materialFx', 'Shaders de materiales',
            'Vidrio, hielo, cuarzo, metal y obsidiana brillan con la luz; madera con vetas y roca con relieve. ' +
            'Cuesta una pasada extra de la GPU (casi nada).');

        this.group(s, 'Fluidos');
        this.select(s, 'liquidQuality', 'Calidad de líquidos', [
            { value: 'bajo', label: 'Baja (filtro a 50%)' },
            { value: 'medio', label: 'Media (filtro a 75%)' },
            { value: 'alto', label: 'Alta (filtro completo)' }
        ]);
        this.switchRow(s, 'gasBlur', 'Desenfoque de gases');

        return s;
    }

    buildCamera() {
        const s = this.section();

        this.group(s, 'Zoom');
        this.slider(s, 'cameraZoom', 'Zoom al personaje', 0.5, 4, 0.25, (v) => `${v.toFixed(2)}x`,
            'Más zoom = se ve menos mundo: se cargan menos chunks, se simulan menos partículas y se dibuja menos. ' +
            'Atajos: + / − o Ctrl + rueda.');

        this.group(s, 'Seguimiento');
        this.slider(s, 'cameraSmooth', 'Rapidez de seguimiento', 2, 20, 1, (v) => `${v}`,
            'Más alto = la cámara se pega más al personaje.');

        this.group(s, 'Carga del mundo');
        this.select(s, 'chunkMargin', 'Chunks extra alrededor de la vista', [
            { value: 1, label: '1 (menos memoria y CPU)' },
            { value: 2, label: '2 (recomendado)' },
            { value: 3, label: '3 (nunca se ve aparecer el terreno)' }
        ], null, 'Terreno que se carga fuera de la pantalla.');

        this.resetButton(s, 'Restablecer cámara', CAMERA_DEFAULTS);
        return s;
    }

    buildParticles() {
        const s = this.section();
        const x = (v) => `${v.toFixed(2)}x`;

        this.group(s, 'Cantidad');
        this.slider(s, 'particleMaxDense', 'Máximo de líquidos y polvos', 500, 12000, 250, (v) => `${v}`,
            'Al bajarlo se borran las que sobran. Más partículas = LiquidFun más lento.');
        this.slider(s, 'particleMaxGas', 'Máximo de gases', 200, 6000, 100, (v) => `${v}`);
        this.switchRow(s, 'poolsEnabled', 'Piletas en las cuevas',
            'Lagos de agua, lava, ácido y petróleo en los chunks nuevos.');

        this.group(s, 'Tamaño y aspecto');
        this.slider(s, 'particleRadius', 'Radio físico', 0.05, 0.14, 0.01, (v) => `${Math.round(v * 100)} px`,
            'Tamaño real de cada partícula en LiquidFun (8 px = una celda). Al soltarlo se reinicia la partida.',
            { commit: true });
        this.slider(s, 'liquidSize', 'Tamaño visual de líquidos', 0.5, 2, 0.05, mult);
        this.slider(s, 'powderSize', 'Tamaño visual de polvos', 0.5, 2, 0.05, mult);
        this.slider(s, 'gasSize', 'Tamaño visual de gases', 0.5, 3, 0.05, mult);
        this.slider(s, 'gasOpacity', 'Opacidad de gases', 0.2, 2, 0.05, mult);
        this.slider(s, 'liquidCohesion', 'Cohesión visual de líquidos', 0.2, 0.8, 0.02, (v) => v.toFixed(2),
            'Más bajo = el líquido se ve más unido; más alto = gotas más chicas y separadas.');

        this.group(s, 'Física (LiquidFun)');
        this.select(s, 'particleIterations', 'Calidad de la física', [
            { value: 0, label: 'Automática (recomendada)' },
            { value: 1, label: '1 subpaso (más rápido)' },
            { value: 2, label: '2 subpasos' },
            { value: 3, label: '3 subpasos' },
            { value: 4, label: '4 subpasos (más estable, más lento)' }
        ], null, 'Subpasos del solver de partículas en cada paso de física.');
        this.slider(s, 'particleDensity', 'Densidad', 0.25, 4, 0.05, x, 'Cuánto empujan las partículas.');
        this.slider(s, 'particleGravity', 'Gravedad de líquidos y polvos', 0, 3, 0.05, x);
        this.slider(s, 'particleDamping', 'Amortiguación de choques', 0, 3, 0.05, x,
            'Más alto = rebotan menos entre ellas.');

        this.group(s, 'Gases');
        this.slider(s, 'gasRise', 'Fuerza de subida / bajada', 0, 3, 0.05, x);
        this.slider(s, 'gasDiffusion', 'Dispersión', 0, 4, 0.05, x, 'Movimiento aleatorio.');
        this.slider(s, 'gasDrag', 'Rozamiento con el aire', 0, 3, 0.05, x);

        this.group(s, 'Arma (chorro)');
        this.slider(s, 'streamRate', 'Caudal', 0.25, 4, 0.05, x, 'Partículas por segundo (la rueda del mouse también lo cambia).');
        this.slider(s, 'streamSpeed', 'Velocidad del chorro', 0.25, 3, 0.05, x);

        this.group(s, 'Rendimiento');
        this.select(s, 'particleZone', 'Chunks simulados alrededor de la vista', [
            { value: 0, label: '0 (solo lo visible: más rápido)' },
            { value: 1, label: '1 (recomendado)' },
            { value: 2, label: '2 (simula más lejos)' }
        ], null, 'Fuera de esta zona las partículas se guardan y no cuestan nada.');
        this.switchRow(s, 'particleSmoothing', 'Movimiento suave a FPS altos',
            'La física corre a 60 pasos por segundo; con esto las partículas se mueven suave entre pasos (144/240 Hz).');

        this.resetButton(s, 'Restablecer partículas', PARTICLE_DEFAULTS);
        return s;
    }

    resetButton(parent, label, defaults) {
        const wrap = document.createElement('div');
        wrap.className = 'pause-reset';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pause-btn ghost';
        button.dataset.sound = 'ui_back';
        button.textContent = label;
        button.addEventListener('click', () => resetGroup(defaults));
        wrap.appendChild(button);
        parent.appendChild(wrap);
    }

    buildSound() {
        const s = this.section();
        const pct = (v) => `${Math.round(v * 100)}%`;
        this.group(s, 'Volumen');
        this.slider(s, 'masterVolume', 'General', 0, 1, 0.05, pct);
        this.slider(s, 'musicVolume', 'Música', 0, 1, 0.05, pct);
        this.slider(s, 'sfxVolume', 'Efectos', 0, 1, 0.05, pct,
            'Arma, criaturas, pasos, explosiones.');
        this.slider(s, 'ambientVolume', 'Ambiente de la cueva', 0, 1, 0.05, pct,
            'Viento, gotas, antorchas y lava.');
        this.slider(s, 'uiVolume', 'Interfaz (botones y menú)', 0, 1, 0.05, pct);
        this.switchRow(s, 'muted', 'Silenciar todo (N)');

        this.group(s, 'Música');
        this.switchRow(s, 'musicEnabled', 'Música de fondo');
        this.switchRow(s, 'dynamicMusic', 'Música dinámica',
            'Cambia a un tema de combate cuando las criaturas te persiguen.');

        this.group(s, 'Avanzado');
        this.switchRow(s, 'caveReverb', 'Eco de la cueva',
            'Reverberación natural en disparos, explosiones y ambiente. Apagalo para un sonido más seco.');
        this.switchRow(s, 'spatialAudio', 'Sonido estéreo posicional',
            'Lo que pasa a tu izquierda suena a la izquierda. Apagalo si usás un solo parlante.');
        this.switchRow(s, 'backgroundAudio', 'Sonar en segundo plano',
            'Seguir sonando con otra ventana encima. Apagado, el audio se pausa y no gasta CPU.');
        this.select(s, 'maxVoices', 'Sonidos simultáneos', [
            { value: 16, label: '16 (equipos modestos)' },
            { value: 24, label: '24' },
            { value: 32, label: '32 (recomendado)' },
            { value: 48, label: '48' }
        ], null, 'Tope de sonidos a la vez. Cuando se llena, se descartan primero pasos y gotas.');

        const test = document.createElement('div');
        test.className = 'pause-reset';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'pause-btn ghost';
        button.dataset.sound = 'none';
        button.dataset.hover = 'on';
        button.textContent = 'Probar sonido';
        // En pausa los efectos están mudos: la prueba va por la interfaz,
        // con el volumen de efectos
        button.addEventListener('click', () => {
            sound.play('pickup_big', { busName: 'ui', volume: settings.sfxVolume });
        });
        test.appendChild(button);
        s.appendChild(test);
        return s;
    }

    buildEffects() {
        const s = this.section();
        this.group(s, 'Animaciones');
        this.switchRow(s, 'vfx', 'Animaciones de efectos (pixelfx)',
            'Explosiones, chispas, salpicaduras de ácido, curación y teletransporte.');
        this.switchRow(s, 'hitStop', 'Hit-stop', 'Congela unos milisegundos al matar o explotar: los golpes se sienten con peso.');
        this.group(s, 'Cámara y pantalla');
        this.slider(s, 'screenShake', 'Temblor de pantalla', 0, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`);
        this.switchRow(s, 'damageVignette', 'Viñeta roja al recibir daño');
        return s;
    }

    buildControls() {
        const s = this.section();
        const list = document.createElement('dl');
        list.className = 'pause-keys';
        for (const [key, what] of CONTROLS) {
            const dt = document.createElement('dt');
            dt.textContent = key;
            const dd = document.createElement('dd');
            dd.textContent = what;
            list.append(dt, dd);
        }
        s.appendChild(list);
        return s;
    }

    // -----------------------------------------------------------------
    // CONTROLES
    // -----------------------------------------------------------------

    section() {
        const s = document.createElement('section');
        s.className = 'pause-section';
        return s;
    }

    group(parent, title) {
        const h = document.createElement('h3');
        h.textContent = title;
        parent.appendChild(h);
    }

    row(parent, label, hint, key) {
        const row = document.createElement('label');
        row.className = 'pause-row';
        row.dataset.key = key;
        const text = document.createElement('span');
        text.className = 'pause-label';
        text.textContent = label;
        if (hint) {
            const small = document.createElement('small');
            small.textContent = hint;
            text.appendChild(small);
        }
        row.appendChild(text);
        parent.appendChild(row);
        return row;
    }

    select(parent, key, label, options, onChange = null, hint = null) {
        const row = this.row(parent, label, hint, key);
        const select = document.createElement('select');
        for (const o of options) {
            const option = document.createElement('option');
            option.value = String(o.value);
            option.textContent = o.label;
            option.disabled = !!o.disabled;
            select.appendChild(option);
        }
        const numeric = typeof options[0].value === 'number';
        select.addEventListener('change', () => {
            const value = numeric ? Number(select.value) : select.value;
            if (onChange) onChange(value);
            else updateSettings({ [key]: value });
        });
        row.appendChild(select);
        this.controls.set(key, () => { select.value = String(settings[key]); });
    }

    switchRow(parent, key, label, hint = null) {
        const row = this.row(parent, label, hint, key);
        row.classList.add('pause-toggle');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.role = 'switch';
        input.addEventListener('change', () => updateSettings({ [key]: input.checked }));
        row.appendChild(input);
        this.controls.set(key, () => { input.checked = !!settings[key]; });
    }

    // commit: aplicar recién al soltar el slider (para lo que reinicia)
    slider(parent, key, label, min, max, step, format, hint = null, { commit = false } = {}) {
        const row = this.row(parent, label, hint, key);
        const wrap = document.createElement('span');
        wrap.className = 'pause-slider';
        const input = document.createElement('input');
        input.type = 'range';
        input.min = min;
        input.max = max;
        input.step = step;
        const out = document.createElement('output');
        input.addEventListener('input', () => {
            out.textContent = format(Number(input.value));
            if (!commit) updateSettings({ [key]: Number(input.value) });
        });
        if (commit) {
            input.addEventListener('change', () => updateSettings({ [key]: Number(input.value) }));
        }
        wrap.append(input, out);
        row.appendChild(wrap);
        this.controls.set(key, () => {
            input.value = settings[key];
            out.textContent = format(Number(settings[key]));
        });
    }

    refresh() {
        for (const fn of this.controls.values()) fn();
        const gpu = settings.gpu;
        if (gpu) {
            this.root.querySelector('.pause-gpu').textContent =
                `GPU: ${gpu.name} · ${gpu.tier}` + (gpu.tier === 'integrada' ? ' (preset recomendado: Bajo)' : '');
        }
        // Opciones que no aplican quedan atenuadas
        this.dim('rtxQuality', !settings.rtx);
        this.dim('sharpness', settings.upscaler === 'nearest');
    }

    dim(key, off) {
        for (const row of this.root.querySelectorAll('.pause-row')) {
            if (row.dataset.key === key) row.classList.toggle('dimmed', off);
        }
    }

    // -----------------------------------------------------------------
    // ABRIR / CERRAR
    // -----------------------------------------------------------------

    showTab(id) {
        this.tab = id;
        for (const { id: tid, button } of this.tabButtons) {
            const active = tid === id;
            button.classList.toggle('active', active);
            button.setAttribute('aria-selected', String(active));
        }
        for (const [tid, section] of Object.entries(this.sections)) {
            section.hidden = tid !== id;
        }
    }

    toggle() {
        if (this.open) this.close();
        else this.show();
    }

    show() {
        if (this.open) return;
        this.open = true;
        this.refresh();
        this.root.hidden = false;
        requestAnimationFrame(() => this.root.classList.add('visible'));
        this.root.querySelector('[data-act="resume"]').focus({ preventScroll: true });
        sound.play('ui_open');
        this.onOpen?.();
    }

    close() {
        if (!this.open) return;
        this.open = false;
        sound.play('ui_close');
        this.root.classList.remove('visible');
        this.root.hidden = true;
        this.onClose?.();
    }
}
