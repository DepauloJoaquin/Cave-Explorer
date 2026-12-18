// =====================================================================
// BENCHMARK · MONITOR DE RENDIMIENTO (F10)
// =====================================================================
// Mide cuánto cuesta cada parte del juego y lo muestra en un panel:
//
//   measure(nombre, fn)  tiempo de CPU de un subsistema (se suma si se
//                        llama varias veces en el mismo frame, p. ej.
//                        LiquidFun con 2 pasos de física)
//   frameStart()         al empezar el frame (CPU y consulta de GPU)
//   frameEnd()           después de dibujar (cierra la consulta de GPU)
//   recordFrame(ms, c)   guarda el frame con sus contadores
//
// Qué significa cada número:
//   FPS real          frames por segundo que se muestran
//   CPU por frame     tiempo que el juego tarda en calcular un frame
//                     (física + lógica + armar el dibujo). Es el trabajo
//                     REAL, aunque haya V-Sync o límite de FPS.
//   FPS potencial     1000 / CPU por frame: cuántos FPS podría dar el
//                     procesador sin límite (si la GPU no frena antes).
//   GPU por frame     tiempo que tarda la placa de video en dibujar
//                     (EXT_disjoint_timer_query; si el navegador no lo
//                     expone aparece "n/d").
//   1% low            FPS del 1% de frames más lentos (los tirones).
//
// Los frames se guardan en una ventana de WINDOW_MS (con 240 FPS una
// ventana de 600 frames duraba 2,5 s: ahora siempre son los últimos 5 s).
// =====================================================================

import './benchmark.css';
import { sound } from '../audio/sound.js';

const WINDOW_MS = 5000;     // segundos de historial para los promedios
const MAX_SAMPLES = 6000;   // tope de seguridad (6000 frames = 5 s a 1200 FPS)
const GRAPH_FRAMES = 240;   // frames que muestra el gráfico

// Grupos del desglose (por prefijo/nombre). El orden es el de la lista.
const GROUPS = [
    { id: 'fisica', label: 'Física y simulación', color: '#5cc8ff', match: ['LiquidFun', 'Colisiones del terreno', 'Fuerzas de gases', 'Temperatura y reacciones', 'Sim - '] },
    { id: 'mundo', label: 'Mundo', color: '#9dff7a', match: ['Terreno procedural', 'Generacion de piletas', 'Streaming de fluidos', 'Escena y jugador'] },
    { id: 'juego', label: 'Juego', color: '#ffc43d', match: ['Herramientas', 'Enemigos', 'Botiquines', 'Efectos (VFX)', 'Antorchas', 'HUD', 'Sonido ambiente', 'Depuracion'] },
    { id: 'render', label: 'Render', color: '#ff8ad8', match: ['Texturas del terreno', 'Graficos de fluidos', 'Recoleccion de luces', 'Render', 'Iluminacion'] }
];

// Secciones que son PARTE de otra (no se suman al total del grupo)
const NESTED = new Set(['Sim - Lectura', 'Sim - Particulas', 'Sim - Celdas', 'Sim - Fases', 'Sim - Escritura', 'Sim - Terreno termico',
    'Render: escena', 'Render: FSR temporal', 'Render: oclusion', 'Render: luces', 'Render: materiales']);

function groupOf(name) {
    for (const g of GROUPS) {
        for (const m of g.match) {
            if (name === m || name.startsWith(m)) return g;
        }
    }
    return { id: 'otros', label: 'Otros', color: '#aabbd0' };
}

function percentile(sorted, p) {
    if (sorted.length === 0) return 0;
    return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1))];
}

export class Benchmark {
    constructor() {
        this.samples = [];
        this.currentSections = {};

        this.counters = {};
        this.particles = 0;
        this.chunks = 0;

        this.visible = false;
        this.lastRefresh = 0;
        this.frameStartTime = 0;
        this.lastCpuMS = 0;

        // Consulta de tiempo de GPU (se conecta con attachGL)
        this.gl = null;
        this.timerExt = null;
        this.gpuActive = null;
        this.gpuPending = [];
        this.gpuPool = [];
        this.lastGpuMS = -1;

        this.createUI();
        this.setupControls();
    }

    // -----------------------------------------------------------------
    // INTERFAZ
    // -----------------------------------------------------------------

    createUI() {
        this.fpsCounter = document.createElement('div');
        this.fpsCounter.id = 'fps-counter';
        document.body.appendChild(this.fpsCounter);

        this.panel = document.createElement('section');
        this.panel.id = 'benchmark-panel';
        this.panel.className = 'benchmark-hidden';

        this.panel.innerHTML = `
            <header>
                <h2>Performance Monitor</h2>
                <button id="benchmark-close" aria-label="Cerrar">✕</button>
            </header>

            <div class="benchmark-stats">
                <div>FPS real <strong id="bm-fps">--</strong></div>
                <div>FPS promedio <strong id="bm-avg">--</strong></div>
                <div>1% low <strong id="bm-low">--</strong></div>
                <div>Frame medio <strong id="bm-frame">--</strong></div>
                <div>Frame P95 / P99 <strong id="bm-p95">--</strong></div>
                <div>Frames lentos <strong id="bm-slow">--</strong></div>
                <div class="bm-accent">CPU por frame <strong id="bm-cpu">--</strong></div>
                <div class="bm-accent">FPS potencial (CPU) <strong id="bm-potential">--</strong></div>
                <div class="bm-accent">GPU por frame <strong id="bm-gpu">--</strong></div>
                <div class="bm-accent">Pasos de física / frame <strong id="bm-steps">--</strong></div>
            </div>

            <h3>Tiempo por frame <small class="bm-legend">— 16,7 ms = 60 FPS · — 6,9 ms = 144 FPS</small></h3>
            <canvas id="bm-graph" width="600" height="110"></canvas>

            <h3>Tiempo por subsistema <small class="bm-legend">CPU: ms por frame · % del tiempo real</small></h3>
            <div id="benchmark-sections"></div>

            <h3>Contadores</h3>
            <div id="benchmark-counters" class="benchmark-counters"></div>

            <footer>
                <button id="benchmark-reset">Reiniciar</button>
                <button id="benchmark-export">Exportar JSON</button>
            </footer>

            <small>F10: mostrar / ocultar · los promedios son de los últimos 5 s</small>
        `;

        document.body.appendChild(this.panel);

        this.graph = this.panel.querySelector('#bm-graph');
        this.graphCtx = this.graph.getContext('2d');

        this.panel.querySelector('#benchmark-close')
            .addEventListener('click', () => this.toggle());

        this.panel.querySelector('#benchmark-reset')
            .addEventListener('click', () => this.reset());

        this.panel.querySelector('#benchmark-export')
            .addEventListener('click', () => this.exportJSON());
    }

    setupControls() {
        window.addEventListener('keydown', (event) => {
            if (event.code === 'F10') {
                event.preventDefault();
                this.toggle();
                sound.play('ui_panel', { pitch: this.visible ? 1.1 : 0.85 });
            }
        });
    }

    toggle() {
        this.visible = !this.visible;

        this.panel.classList.toggle(
            'benchmark-hidden',
            !this.visible
        );

        if (this.visible) this.refresh();
    }

    // -----------------------------------------------------------------
    // MEDICIÓN DE CPU
    // -----------------------------------------------------------------

    // Medir el tiempo de una función
    measure(name, callback) {
        const start = performance.now();

        try {
            return callback();
        } finally {
            const duration = performance.now() - start;

            this.currentSections[name] =
                (this.currentSections[name] || 0) + duration;
        }
    }

    // Sumar un tiempo ya medido (para cosas que no son una función)
    add(name, ms) {
        this.currentSections[name] = (this.currentSections[name] || 0) + ms;
    }

    // -----------------------------------------------------------------
    // MEDICIÓN DE GPU (EXT_disjoint_timer_query_webgl2)
    // -----------------------------------------------------------------
    // La GPU trabaja en paralelo: el resultado de un frame llega 1-3
    // frames después. Se abren consultas y se leen cuando están listas.

    attachGL(gl) {
        this.gl = gl;
        try {
            this.timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        } catch {
            this.timerExt = null;
        }
    }

    get gpuSupported() {
        return !!this.timerExt;
    }

    frameStart() {
        this.frameStartTime = performance.now();

        const gl = this.gl;
        const ext = this.timerExt;
        if (!ext || this.gpuActive || this.gpuPending.length > 8) return;

        const query = this.gpuPool.pop() ?? gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        this.gpuActive = query;
    }

    frameEnd() {
        this.lastCpuMS = performance.now() - this.frameStartTime;

        const gl = this.gl;
        const ext = this.timerExt;
        if (!ext) return;

        if (this.gpuActive) {
            gl.endQuery(ext.TIME_ELAPSED_EXT);
            this.gpuPending.push(this.gpuActive);
            this.gpuActive = null;
        }

        // Leer las consultas que ya terminaron
        while (this.gpuPending.length > 0) {
            const query = this.gpuPending[0];
            if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;

            const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
            const ns = gl.getQueryParameter(query, gl.QUERY_RESULT);
            this.gpuPending.shift();
            this.gpuPool.push(query);
            if (!disjoint) this.lastGpuMS = ns / 1e6;
        }
    }

    // -----------------------------------------------------------------
    // REGISTRO
    // -----------------------------------------------------------------

    // Registrar un frame completo. counters: números del estado del
    // juego (partículas, chunks, enemigos...) que se muestran tal cual.
    // steps: pasos de física que se hicieron en este frame.
    recordFrame(frameMS, counters = {}, steps = 0) {
        if (!Number.isFinite(frameMS) || frameMS <= 0) {
            return;
        }

        const now = performance.now();

        this.counters = counters;
        this.particles = counters.particles ?? 0;
        this.chunks = counters.chunks ?? 0;

        this.samples.push({
            t: now,
            frameMS,
            cpuMS: this.lastCpuMS,
            gpuMS: this.lastGpuMS,
            steps,
            sections: this.currentSections
        });

        // Ventana de tiempo (y tope de seguridad)
        const samples = this.samples;
        let drop = 0;
        while (drop < samples.length && now - samples[drop].t > WINDOW_MS) drop++;
        if (samples.length - drop > MAX_SAMPLES) drop = samples.length - MAX_SAMPLES;
        if (drop > 0) samples.splice(0, drop);

        this.currentSections = {};

        if (now - this.lastRefresh >= 300) {
            this.refresh();
            this.lastRefresh = now;
        }
    }

    calculateStats() {
        const samples = this.samples;
        if (samples.length === 0) return null;

        const n = samples.length;
        const frames = new Float64Array(n);
        let sumFrame = 0;
        let sumCpu = 0;
        let sumSteps = 0;
        let maxSteps = 0;
        let sumGpu = 0;
        let gpuCount = 0;
        let slow = 0;

        for (let k = 0; k < n; k++) {
            const s = samples[k];
            frames[k] = s.frameMS;
            sumFrame += s.frameMS;
            sumCpu += s.cpuMS;
            sumSteps += s.steps;
            if (s.steps > maxSteps) maxSteps = s.steps;
            if (s.gpuMS >= 0) {
                sumGpu += s.gpuMS;
                gpuCount++;
            }
            if (s.frameMS > 33.4) slow++;
        }

        frames.sort();

        const average = sumFrame / n;
        const duration = (samples[n - 1].t - samples[0].t) || sumFrame;

        // 1% low: promedio del 1% de frames más lentos, en FPS
        const worst = Math.max(1, Math.floor(n * 0.01));
        let sumWorst = 0;
        for (let k = n - worst; k < n; k++) sumWorst += frames[k];

        const sections = {};
        for (const sample of samples) {
            for (const name in sample.sections) {
                sections[name] = (sections[name] || 0) + sample.sections[name];
            }
        }
        // % del tiempo real que se lleva cada subsistema. Con FPS muy
        // altos el promedio por frame engaña: LiquidFun corre 60 veces
        // por segundo aunque haya 2000 frames, así que "por frame" da casi
        // 0 ms pero sigue costando lo mismo por segundo.
        const share = {};
        for (const name in sections) {
            share[name] = (sections[name] / Math.max(1, sumFrame)) * 100;
            sections[name] /= n;
        }

        const cpu = sumCpu / n;

        return {
            frames: n,
            seconds: duration / 1000,
            averageFPS: 1000 / average,
            averageFrameMS: average,
            p95FrameMS: percentile(frames, 0.95),
            p99FrameMS: percentile(frames, 0.99),
            low1FPS: 1000 / (sumWorst / worst),
            slowFrames: slow,
            cpuFrameMS: cpu,
            potentialFPS: cpu > 0 ? 1000 / cpu : 0,
            gpuFrameMS: gpuCount > 0 ? sumGpu / gpuCount : null,
            physicsStepsAvg: sumSteps / n,
            physicsStepsMax: maxSteps,
            sections,
            share
        };
    }

    // -----------------------------------------------------------------
    // DIBUJO DEL PANEL
    // -----------------------------------------------------------------

    refresh() {
        const latest = this.samples.at(-1);
        if (!latest) return;

        // Contador chico de arriba a la izquierda (FPS real de los últimos
        // ~0,5 s, no el del último frame suelto: con 240 FPS saltaba mucho)
        const recent = this.samples;
        let k = recent.length - 1;
        while (k > 0 && latest.t - recent[k - 1].t < 500) k--;
        const span = latest.t - recent[k].t;
        const fps = span > 0 ? ((recent.length - 1 - k) * 1000) / span : 1000 / latest.frameMS;

        this.fpsCounter.textContent =
            `${fps.toFixed(0)} FPS · ${latest.frameMS.toFixed(1)} ms · CPU ${latest.cpuMS.toFixed(1)} ms`;

        this.fpsCounter.className =
            fps >= 55 ? 'fps-good' :
            fps >= 30 ? 'fps-medium' : 'fps-bad';

        if (!this.visible) return;

        const stats = this.calculateStats();
        const set = (id, value) => {
            this.panel.querySelector(id).textContent = value;
        };

        set('#bm-fps', fps.toFixed(1));
        set('#bm-avg', stats.averageFPS.toFixed(1));
        set('#bm-low', stats.low1FPS.toFixed(1));
        set('#bm-frame', stats.averageFrameMS.toFixed(2) + ' ms');
        set('#bm-p95', `${stats.p95FrameMS.toFixed(1)} / ${stats.p99FrameMS.toFixed(1)}`);
        set('#bm-slow', `${stats.slowFrames} de ${stats.frames}`);
        set('#bm-cpu', stats.cpuFrameMS.toFixed(2) + ' ms');
        set('#bm-potential', stats.potentialFPS.toFixed(0));
        set('#bm-gpu', stats.gpuFrameMS === null
            ? (this.gpuSupported ? 'midiendo…' : 'n/d')
            : stats.gpuFrameMS.toFixed(2) + ' ms');
        set('#bm-steps', `${stats.physicsStepsAvg.toFixed(2)} (máx ${stats.physicsStepsMax})`);

        this.drawGraph(stats.p99FrameMS);
        this.drawSections(stats.sections, stats.share);
        this.drawCounters();
    }

    drawGraph(p99 = 16) {
        const canvas = this.graph;
        const ctx = this.graphCtx;
        const w = canvas.width;
        const h = canvas.height;
        const samples = this.samples;
        const n = Math.min(GRAPH_FRAMES, samples.length);
        // Escala automática: con 2000 FPS los frames duran 0,5 ms y en una
        // escala fija de 40 ms no se veía nada
        const maxMS = Math.max(1, Math.min(50, p99 * 1.6));
        const y = (ms) => h - Math.min(1, ms / maxMS) * h;

        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#0a121d';
        ctx.fillRect(0, 0, w, h);

        // Líneas de referencia: 60, 144 y 240 FPS (las que entran)
        for (const [ms, color] of [[16.67, '#ffcc6688'], [6.94, '#65e6a188'], [4.17, '#5cc8ff66']]) {
            if (ms > maxMS) continue;
            ctx.strokeStyle = color;
            ctx.beginPath();
            ctx.moveTo(0, y(ms) + 0.5);
            ctx.lineTo(w, y(ms) + 0.5);
            ctx.stroke();
        }

        const barW = w / GRAPH_FRAMES;
        for (let k = 0; k < n; k++) {
            const s = samples[samples.length - n + k];
            const x = (GRAPH_FRAMES - n + k) * barW;
            // Barra: frame completo; parte de abajo: CPU del juego
            ctx.fillStyle = s.frameMS > 33.4 ? '#ff7272' : s.frameMS > 16.8 ? '#ffcc66' : '#3b5878';
            ctx.fillRect(x, y(s.frameMS), Math.max(1, barW - 0.5), h - y(s.frameMS));
            ctx.fillStyle = '#5cc8ff';
            ctx.fillRect(x, y(s.cpuMS), Math.max(1, barW - 0.5), h - y(s.cpuMS));
        }

        ctx.fillStyle = '#8396aa';
        ctx.font = '10px monospace';
        ctx.fillText('frame', 4, 12);
        ctx.fillStyle = '#5cc8ff';
        ctx.fillText('CPU', 46, 12);
        ctx.fillStyle = '#8396aa';
        ctx.textAlign = 'right';
        ctx.fillText(`${maxMS.toFixed(1)} ms`, w - 4, 12);
        ctx.textAlign = 'left';
    }

    drawSections(sections, share = {}) {
        const container = this.panel.querySelector('#benchmark-sections');
        container.replaceChildren();

        // Agrupar
        const groups = new Map();
        for (const [name, ms] of Object.entries(sections)) {
            const g = groupOf(name);
            if (!groups.has(g.id)) groups.set(g.id, { ...g, total: 0, pct: 0, rows: [] });
            const entry = groups.get(g.id);
            entry.rows.push([name, ms]);
            if (!NESTED.has(name)) {
                entry.total += ms;
                entry.pct += share[name] ?? 0;
            }
        }

        const order = [...GROUPS.map((g) => g.id), 'otros'];
        const max = Math.max(0.01, ...Object.values(sections));
        const fmt = (ms, pct) => `${ms < 0.1 ? ms.toFixed(3) : ms.toFixed(2)} ms · ${pct.toFixed(1)}%`;

        for (const id of order) {
            const g = groups.get(id);
            if (!g) continue;

            const head = document.createElement('div');
            head.className = 'benchmark-group';
            head.innerHTML = `<span><i style="background:${g.color}"></i>${g.label}</span><strong>${fmt(g.total, g.pct)}</strong>`;
            container.appendChild(head);

            g.rows.sort((a, b) => b[1] - a[1]);
            for (const [name, ms] of g.rows) {
                const row = document.createElement('div');
                row.className = 'benchmark-section' + (NESTED.has(name) ? ' nested' : '');

                const label = document.createElement('span');
                label.textContent = name;

                const bar = document.createElement('b');
                bar.style.width = `${Math.min(100, (ms / max) * 100)}%`;
                bar.style.background = g.color;

                const value = document.createElement('strong');
                value.textContent = fmt(ms, share[name] ?? 0);

                row.append(label, value, bar);
                container.appendChild(row);
            }
        }
    }

    drawCounters() {
        const c = this.counters;
        const container = this.panel.querySelector('#benchmark-counters');
        const rows = [];
        const add = (label, value) => {
            if (value !== undefined && value !== null) rows.push([label, value]);
        };
        const num = (v) => (typeof v === 'number' ? v.toLocaleString('es-AR') : v);

        add('Partículas (densas / gases)', c.particleDense !== undefined
            ? `${num(c.particleDense)} / ${num(c.particleGas)}` : undefined);
        add('Tope de partículas', c.maxDense !== undefined ? `${num(c.maxDense)} / ${num(c.maxGas)}` : undefined);
        add('Partículas dibujadas', c.particlesDrawn !== undefined ? num(c.particlesDrawn) : undefined);
        add('Partículas guardadas (fuera de zona)', c.particlesFrozen !== undefined ? num(c.particlesFrozen) : undefined);
        add('Contactos LiquidFun (part. / terreno)', c.contacts !== undefined
            ? `${num(c.contacts)} / ${num(c.bodyContacts)}` : undefined);
        add('Chunks cargados', c.chunks !== undefined ? num(c.chunks) : undefined);
        add('Chunks con partículas simuladas', c.zoneChunks !== undefined ? num(c.zoneChunks) : undefined);
        add('Bloques con colisiones (LiquidFun)', c.physicsChunks !== undefined ? num(c.physicsChunks) : undefined);
        add('Subpasos de física en uso', c.physicsIterations !== undefined
            ? `${c.physicsIterations} · ${c.physicsStepMs.toFixed(2)} ms por paso` : undefined);
        add('Celdas térmicas (activas / procesadas)', c.thermalCells !== undefined
            ? `${num(c.thermalCells)} / ${num(c.thermalProcessed)}` : undefined);
        add('Criaturas vivas', c.enemies !== undefined ? num(c.enemies) : undefined);
        add('Efectos activos (VFX)', c.vfx !== undefined ? num(c.vfx) : undefined);
        add('Luces dibujadas', c.lights !== undefined ? num(c.lights) : undefined);
        add('Antorchas cercanas', c.torches !== undefined ? num(c.torches) : undefined);
        add('Zoom de cámara', c.zoom !== undefined ? `${c.zoom.toFixed(2)}x` : undefined);
        add('Resolución interna', c.renderRes);
        add('Límite de FPS', c.fpsMode);
        add('Motor LiquidFun', c.wasm);
        if (performance.memory) {
            add('Memoria JS', `${(performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB`);
        }

        container.replaceChildren(...rows.map(([label, value]) => {
            const row = document.createElement('div');
            const a = document.createElement('span');
            a.textContent = label;
            const b = document.createElement('strong');
            b.textContent = value;
            row.append(a, b);
            return row;
        }));
    }

    reset() {
        this.samples = [];
        this.currentSections = {};
        this.lastRefresh = 0;
        this.refresh();
    }

    exportJSON() {
        const report = {
            timestamp: new Date().toISOString(),
            seed: new URLSearchParams(location.search).get('seed'),
            screen: {
                width: window.innerWidth,
                height: window.innerHeight,
                devicePixelRatio: window.devicePixelRatio
            },
            particles: this.particles,
            chunks: this.chunks,
            counters: this.counters,
            settings: this.settingsSnapshot?.() ?? null,
            gpuTimer: this.gpuSupported,
            stats: this.calculateStats(),
            samples: this.samples
        };

        const blob = new Blob(
            [JSON.stringify(report, null, 2)],
            { type: 'application/json' }
        );

        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = 'benchmark-cave-explorer.json';
        link.click();

        URL.revokeObjectURL(url);
    }
}
