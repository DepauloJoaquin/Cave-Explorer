// =====================================================================
// PRUEBAS A/B DE RENDIMIENTO (herramienta de desarrollo)
// =====================================================================
// No la carga el juego. Desde la consola del navegador:
//
//   const perf = await import('/src/debug/perfAB.js');
//   await perf.run(6000)                    // mide 6 s moviendo al personaje
//   await perf.heavy()                      // agrega 2300 partículas y mide
//   await perf.ab('nombre', () => {...A}, () => {...B})
//
// run() mueve al personaje (izquierda/derecha y propulsor) para que la
// cámara, el streaming de chunks y la física trabajen como jugando, y
// devuelve FPS, p99, CPU y GPU promedio y las secciones más caras del
// monitor de rendimiento (benchmark.js). ab() alterna A y B varias veces
// en el mismo estado del mundo: es la única comparación justa (el costo
// cambia mucho según cuántas partículas y piletas haya cerca).
// =====================================================================

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function run(ms = 6000, label = '') {
    const g = window.game;
    const b = g.benchmark;
    const p = g.player;
    const t0 = performance.now();
    const iv = setInterval(() => {
        p.keys.clear();
        const ph = Math.floor((performance.now() - t0) / 1500) % 4;
        p.keys.add(ph % 2 ? 'a' : 'd');
        if (ph >= 2) p.keys.add('w');
    }, 100);
    await sleep(ms);
    clearInterval(iv);
    p.keys.clear();

    const s = b.samples.filter((x) => x.t >= t0 + 500);
    const n = s.length || 1;
    const sec = {};
    for (const x of s) for (const [k, v] of Object.entries(x.sections)) sec[k] = (sec[k] || 0) + v / n;
    const fr = s.map((x) => x.frameMS).sort((a, c) => a - c);
    const st = g.fluids.getParticleStats();
    const steps = s.reduce((a, x) => a + x.steps, 0);
    const lf = s.reduce((a, x) => a + (x.sections.LiquidFun || 0), 0);
    return {
        label,
        fps: Math.round((n * 1000) / (ms - 500)),
        p99ms: +(fr[Math.floor(n * 0.99)] ?? 0).toFixed(2),
        // Costo de un paso de LiquidFun y pasos por segundo (60 = física
        // a tiempo real; menos = la física se atrasa)
        lfStepMs: +(lf / Math.max(1, steps)).toFixed(2),
        stepsPerSec: Math.round((steps * 1000) / (ms - 500)),
        cpu: +(s.reduce((a, x) => a + x.cpuMS, 0) / n).toFixed(3),
        gpu: +(s.reduce((a, x) => a + (x.gpuMS || 0), 0) / n).toFixed(3),
        top: Object.entries(sec).sort((a, c) => c[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v.toFixed(3)}`),
        parts: st.dense + st.gas,
        chunks: g.terrain.chunks.size
    };
}

// Escena de prueba repetible: preset, FPS sin límite, zoom elegido y el
// mundo reiniciado (las piletas recién creadas, todavía moviéndose:
// es el caso más caro para LiquidFun)
export async function scenario(preset = 'ultra', { zoom = 0.5, ms = 6000, extra = {}, reset = true } = {}) {
    const g = window.game;
    const { applyPreset } = await import('/src/core/settings.js');
    applyPreset(preset);
    g.updateSettings({ fpsCap: -1, cameraZoom: zoom, ...extra });
    if (reset) g.resetWorld();
    await sleep(1500);
    return run(ms, preset);
}

// Partículas metidas dentro de la roca (se escaparon por una pared sin
// colisiones). Debería dar 0 o casi 0.
export function leaks() {
    const g = window.game;
    let inside = 0;
    let total = 0;
    for (let s = 0; s < 2; s++) {
        const v = g.fluids.view(s);
        const heapF = g.Box2D.HEAPF32;
        const heapU = g.Box2D.HEAPU8;
        for (let i = 0; i < v.count; i++) {
            if (heapU[v.col + i * 4] === 0) continue;
            total++;
            const x = heapF[v.pos + i * 2] * 100;
            const y = heapF[v.pos + i * 2 + 1] * 100;
            if (g.terrain.getLoadedCell(Math.floor(x / 8), Math.floor(y / 8)) > 0) inside++;
        }
    }
    return { inside, total };
}

export async function heavy(label = 'pesado') {
    const g = window.game;
    const p = g.player;
    for (let i = 0; i < 1800; i++) g.fluids.spawnParticle('water', p.x - 260 + (i % 60) * 9, p.y - 330 + Math.floor(i / 60) * 9);
    for (let i = 0; i < 500; i++) g.fluids.spawnParticle(i % 2 ? 'steam' : 'smoke', p.x - 150 + (i % 25) * 12, p.y - 220 + Math.floor(i / 25) * 10);
    await sleep(1500);
    return run(7000, label);
}

export async function ab(label, onA, onB, ms = 3000, rounds = 2) {
    const A = [];
    const B = [];
    for (let i = 0; i < rounds; i++) {
        onA();
        A.push(await run(ms));
        onB();
        B.push(await run(ms));
    }
    onA();
    const avg = (arr, k) => +(arr.reduce((s, x) => s + x[k], 0) / arr.length).toFixed(3);
    const sum = (arr) => ({ fps: avg(arr, 'fps'), cpu: avg(arr, 'cpu'), gpu: avg(arr, 'gpu'), p99: avg(arr, 'p99ms') });
    return { label, A: sum(A), B: sum(B), topA: A[A.length - 1].top.slice(0, 6) };
}
