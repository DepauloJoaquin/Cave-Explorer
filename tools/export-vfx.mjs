#!/usr/bin/env node
// =====================================================================
// EXPORTAR ANIMACIONES (VFX) CON PIXELFX
// =====================================================================
// Renderiza efectos de la librería pixelfx (skill instalada en
// ~/.claude/skills/pixelfx) y los guarda como sprite sheets RECORTADOS
// en src/assets/vfx/ + un manifiesto vfx.json que lee src/game/vfx.js.
//
// Por qué recortar: los lienzos de pixelfx son grandes (hasta 300x240)
// y casi todo es transparente. Recortando cada efecto a la caja que
// realmente ocupa y bajando los fps a 20, las texturas quedan chicas
// (importante en gráficos integrados: menos VRAM y menos ancho de banda).
//
//   node tools/export-vfx.mjs                (todos)
//   node tools/export-vfx.mjs explosion heal (algunos)
//   PIXELFX_DIR=ruta/a/pixelfx node tools/export-vfx.mjs
// =====================================================================

import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'src', 'assets', 'vfx');

const candidates = [
    process.env.PIXELFX_DIR,
    join(homedir(), '.claude', 'skills', 'pixelfx'),
    join(HERE, '..', '..', 'pixelfx')
].filter(Boolean);
const PFX = candidates.find((d) => existsSync(join(d, 'tools', 'lib', 'fxlib.mjs')));
if (!PFX) {
    console.error('No se encontró pixelfx. Definí PIXELFX_DIR.');
    process.exit(1);
}

const { loadEffect, renderFrames } = await import(pathToFileURL(join(PFX, 'tools', 'lib', 'fxlib.mjs')).href);
const { encodePNG } = await import(pathToFileURL(join(PFX, 'tools', 'lib', 'png.mjs')).href);
const { PAL } = await import(pathToFileURL(join(PFX, 'src', 'core', 'color.js')).href);

// name: nombre en el juego · id: efecto de pixelfx · start/end: tramo (s)
// keep: rectángulo (coordenadas locales, origen = ancla) que se conserva
const EFFECTS = [
    // Granadas, hidrógeno: explosión con fuego, humo y escombros
    { name: 'explosion', id: 'explosions/small-explosion', fps: 20, end: 1.9 },
    // Cortador de roca: chispas al pegar en la pared (mira a la derecha)
    { name: 'spark', id: 'impacts/hit-spark', fps: 24, options: { height: 0, aim: 0 } },
    // Bloques sólidos que pegan contra la roca
    { name: 'impact', id: 'impacts/bullet-impact', fps: 20, end: 0.9, options: { height: 0 } },
    // Escupitajo de ácido que salpica (sin la gota que cae al principio)
    { name: 'acid', id: 'nature/acid-splash', fps: 20, start: 0.33, end: 2.2 },
    // Criatura: aparece y muere en una nube verde
    { name: 'poof', id: 'spawn/poof', fps: 20, end: 1.3, options: { palette: PAL.poison } },
    // Botiquín: destello curativo verde
    { name: 'heal', id: 'holy/heal', fps: 20, options: { palette: PAL.heal } },
    // Reaparición del astronauta
    { name: 'warp', id: 'scifi/warp-in', fps: 20, end: 2.6 },
    // Polvo al aterrizar desde alto
    { name: 'land', id: 'impacts/heavy-landing', fps: 20, end: 1.0 },
    // Fogonazo del arma (granadas y bloques)
    { name: 'muzzle', id: 'projectiles/muzzle-pistol', fps: 24, end: 0.5, options: { height: 0 } },
    // Antorchas de pared repartidas por la cueva (loop)
    // (brillo propio bajo: la luz de verdad la pone el juego, con sombras)
    { name: 'torch', id: 'fire/torch', fps: 15, loop: true, options: { light: 0.2 } },
    // Llama del propulsor: una sola tobera, sin los tanques
    { name: 'jet', id: 'scifi/jetpack', fps: 20, loop: true, options: { length: 18 }, keep: { x0: -48, x1: 0, y0: 1, y1: 200 } }
];

const only = process.argv.slice(2);
const MAX_SHEET = 2048;

mkdirSync(OUT, { recursive: true });
const manifestFile = join(OUT, 'vfx.json');
const manifest = existsSync(manifestFile) ? JSON.parse(readFileSync(manifestFile, 'utf8')) : {};

for (const cfg of EFFECTS) {
    if (only.length && !only.includes(cfg.name)) continue;

    const fx = await loadEffect(cfg.id, join(PFX, 'src', 'fx'));
    const r = renderFrames(fx, { bg: 'none', fps: cfg.fps, actor: false, options: cfg.options ?? {} });
    const { w, h } = r;
    const [ox, oy] = fx.meta.origin;

    let frames = r.frames.filter((f) => f.t >= (cfg.start ?? 0) - 1e-6 && f.t <= (cfg.end ?? Infinity) + 1e-6).map((f) => f.clear);

    // Conservar solo una zona (por ejemplo: la llama sin los tanques)
    if (cfg.keep) {
        const k = cfg.keep;
        for (const px of frames) {
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const lx = x - ox;
                    const ly = y - oy;
                    if (lx < k.x0 || lx >= k.x1 || ly < k.y0 || ly >= k.y1) px[(y * w + x) * 4 + 3] = 0;
                }
            }
        }
    }

    // Píxeles casi invisibles -> transparentes (comprime mejor y no suman nada)
    for (const px of frames) {
        for (let i = 3; i < px.length; i += 4) if (px[i] < 10) px[i] = 0;
    }

    // Quitar frames vacíos del final (los one-shot terminan desvaneciéndose)
    const alphaSum = (px) => { let s = 0; for (let i = 3; i < px.length; i += 4) s += px[i]; return s; };
    while (!cfg.loop && frames.length > 1 && alphaSum(frames[frames.length - 1]) < 255 * 3) frames.pop();

    // Caja que ocupa el efecto en todos sus frames
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (const px of frames) {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                if (px[(y * w + x) * 4 + 3] === 0) continue;
                if (x < x0) x0 = x;
                if (x > x1) x1 = x;
                if (y < y0) y0 = y;
                if (y > y1) y1 = y;
            }
        }
    }
    if (x1 < 0) { console.warn(`${cfg.name}: vacío`); continue; }
    x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1);
    x1 = Math.min(w - 1, x1 + 1); y1 = Math.min(h - 1, y1 + 1);
    const fw = x1 - x0 + 1;
    const fh = y1 - y0 + 1;

    // Si no entra en una textura de 2048, saltear frames (menos fps)
    let step = 1;
    const fits = (n) => {
        const cols = Math.max(1, Math.min(n, Math.floor(MAX_SHEET / fw)));
        return Math.ceil(n / cols) * fh <= MAX_SHEET;
    };
    while (!fits(Math.ceil(frames.length / step))) step++;
    if (step > 1) frames = frames.filter((_, i) => i % step === 0);

    const n = frames.length;
    let cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt((n * fh) / fw))));
    cols = Math.min(cols, Math.floor(MAX_SHEET / fw));
    const rows = Math.ceil(n / cols);
    const SW = cols * fw;
    const SH = rows * fh;
    const sheet = new Uint8ClampedArray(SW * SH * 4);

    frames.forEach((px, i) => {
        const bx = (i % cols) * fw;
        const by = Math.floor(i / cols) * fh;
        for (let y = 0; y < fh; y++) {
            const src = ((y + y0) * w + x0) * 4;
            sheet.set(px.subarray(src, src + fw * 4), ((by + y) * SW + bx) * 4);
        }
    });

    const file = `${cfg.name}.png`;
    writeFileSync(join(OUT, file), encodePNG(SW, SH, sheet));

    manifest[cfg.name] = {
        file,
        source: cfg.id,
        frameW: fw,
        frameH: fh,
        cols,
        frames: n,
        fps: cfg.fps / step,
        loop: !!cfg.loop,
        pivotX: ox - x0,
        pivotY: oy - y0
    };

    console.log(`${cfg.name.padEnd(10)} ${cfg.id.padEnd(28)} ${n} frames ${fw}x${fh}  sheet ${SW}x${SH}`);
}

writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
console.log(`-> ${OUT}`);
