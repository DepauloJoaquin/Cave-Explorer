// =====================================================================
// PROCESAR AUDIO (sonidos de Soundza -> src/assets/sfx y music)
// =====================================================================
//   node tools/process-audio.mjs <carpeta con los .wav originales>
//
// Lo que hace con cada archivo (todo en JS, sin ffmpeg):
//   efectos      mono, sin silencio al principio/final, fundido corto
//                al final, volumen igualado (loudness de corto plazo)
//   loops        mono, volumen nivelado (que no "respire" al repetirse),
//                se descartan los bordes (las IA hacen fade in/out) y se
//                cruza el final con el principio: repetición sin corte
//   ambiente     estéreo, 40 s del medio, fundido cruzado de 2 s
//   música       estéreo, ya viene sin cortes: solo se iguala el volumen
// Salida: WAV PCM 16 bits (el juego los lee directo, sin decodificar).
// =====================================================================

import fs from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
// Segundo argumento opcional: carpeta de salida (para probar sin tocar el juego)
const SFX_OUT = process.argv[3] ? path.resolve(process.argv[3]) : path.join(ROOT, 'src/assets/sfx');
const MUSIC_OUT = process.argv[3] ? path.resolve(process.argv[3]) : path.join(ROOT, 'src/assets/music');

const LOOPS = new Set(['jetpack', 'cutter', 'beam_heat', 'beam_cold', 'beam_erase', 'stream', 'torch', 'lava_near']);
const AMBIENT = new Set(['ambient_cave', 'ambient_wind']);
const isMusic = (name) => name.startsWith('music_');

// Loudness objetivo (dBFS de la ventana de 100 ms más fuerte)
const TARGET = { ui: -15, loop: -17, ambient: -22, music: -16, default: -12 };

// ---------------------------------------------------------------------
// WAV
// ---------------------------------------------------------------------

function readWav(file) {
    const buf = fs.readFileSync(file);
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('no es WAV');
    let pos = 12;
    let fmt = null;
    let data = null;
    while (pos + 8 <= buf.length) {
        const id = buf.toString('ascii', pos, pos + 4);
        const size = buf.readUInt32LE(pos + 4);
        const body = pos + 8;
        if (id === 'fmt ') {
            let format = buf.readUInt16LE(body);
            const channels = buf.readUInt16LE(body + 2);
            const rate = buf.readUInt32LE(body + 4);
            const bits = buf.readUInt16LE(body + 14);
            if (format === 0xfffe) format = buf.readUInt16LE(body + 24); // extensible
            fmt = { format, channels, rate, bits };
        } else if (id === 'data') {
            data = buf.subarray(body, Math.min(buf.length, body + size));
        }
        pos = body + size + (size & 1);
    }
    if (!fmt || !data) throw new Error('WAV incompleto');

    const { format, channels, bits } = fmt;
    const bytes = bits / 8;
    const frames = Math.floor(data.length / (bytes * channels));
    const out = Array.from({ length: channels }, () => new Float32Array(frames));
    for (let i = 0; i < frames; i++) {
        for (let c = 0; c < channels; c++) {
            const o = (i * channels + c) * bytes;
            let v;
            if (format === 3) v = bits === 64 ? data.readDoubleLE(o) : data.readFloatLE(o);
            else if (bits === 16) v = data.readInt16LE(o) / 32768;
            else if (bits === 24) v = data.readIntLE(o, 3) / 8388608;
            else if (bits === 32) v = data.readInt32LE(o) / 2147483648;
            else if (bits === 8) v = (data[o] - 128) / 128;
            else throw new Error(`bits ${bits}`);
            out[c][i] = v;
        }
    }
    return { rate: fmt.rate, channels: out };
}

function writeWav(file, rate, channels) {
    const n = channels[0].length;
    const ch = channels.length;
    const buf = Buffer.alloc(44 + n * ch * 2);
    buf.write('RIFF', 0, 'ascii');
    buf.writeUInt32LE(36 + n * ch * 2, 4);
    buf.write('WAVE', 8, 'ascii');
    buf.write('fmt ', 12, 'ascii');
    buf.writeUInt32LE(16, 16);
    buf.writeUInt16LE(1, 20);
    buf.writeUInt16LE(ch, 22);
    buf.writeUInt32LE(rate, 24);
    buf.writeUInt32LE(rate * ch * 2, 28);
    buf.writeUInt16LE(ch * 2, 32);
    buf.writeUInt16LE(16, 34);
    buf.write('data', 36, 'ascii');
    buf.writeUInt32LE(n * ch * 2, 40);
    let o = 44;
    for (let i = 0; i < n; i++) {
        for (let c = 0; c < ch; c++) {
            // dither triangular muy suave: evita "granulado" en los finales
            const d = (Math.random() - Math.random()) / 65536;
            const v = Math.max(-1, Math.min(1, channels[c][i] + d));
            buf.writeInt16LE(Math.round(v * 32767), o);
            o += 2;
        }
    }
    fs.writeFileSync(file, buf);
}

// ---------------------------------------------------------------------
// HERRAMIENTAS
// ---------------------------------------------------------------------

const db = (v) => 20 * Math.log10(Math.max(1e-9, v));
const undb = (d) => 10 ** (d / 20);

function toMono(chs) {
    if (chs.length === 1) return chs[0];
    const out = new Float32Array(chs[0].length);
    for (let i = 0; i < out.length; i++) {
        let s = 0;
        for (const c of chs) s += c[i];
        out[i] = s / chs.length;
    }
    return out;
}

function removeDc(chs) {
    for (const c of chs) {
        let m = 0;
        for (let i = 0; i < c.length; i++) m += c[i];
        m /= c.length || 1;
        for (let i = 0; i < c.length; i++) c[i] -= m;
    }
}

// Filtro pasa-altos de 1 polo (saca retumbe sub-grave que solo ensucia)
function highpass(chs, rate, hz) {
    const rc = 1 / (2 * Math.PI * hz);
    const a = rc / (rc + 1 / rate);
    for (const c of chs) {
        let prevX = c[0];
        let prevY = 0;
        for (let i = 0; i < c.length; i++) {
            const x = c[i];
            const y = a * (prevY + x - prevX);
            prevX = x;
            prevY = y;
            c[i] = y;
        }
    }
}

function peakOf(chs) {
    let p = 0;
    for (const c of chs) for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i]));
    return p;
}

// RMS de la ventana de 100 ms más fuerte (aprox. loudness de corto plazo)
function loudest(chs, rate) {
    const w = Math.max(1, Math.floor(rate * 0.1));
    const n = chs[0].length;
    let best = 0;
    for (let start = 0; start < n; start += Math.floor(w / 2)) {
        const end = Math.min(n, start + w);
        let s = 0;
        for (const c of chs) for (let i = start; i < end; i++) s += c[i] * c[i];
        const rms = Math.sqrt(s / ((end - start) * chs.length));
        best = Math.max(best, rms);
        if (end === n) break;
    }
    return best;
}

function averageRms(chs) {
    let s = 0;
    let n = 0;
    for (const c of chs) for (let i = 0; i < c.length; i++) { s += c[i] * c[i]; n++; }
    return Math.sqrt(s / (n || 1));
}

function slice(chs, a, b) {
    return chs.map((c) => c.slice(a, b));
}

function gain(chs, g) {
    for (const c of chs) for (let i = 0; i < c.length; i++) c[i] *= g;
}

// Limitador suave: si el pico pasa `ceiling`, comprime la parte de arriba
function softLimit(chs, ceiling) {
    const knee = ceiling * 0.8;
    for (const c of chs) {
        for (let i = 0; i < c.length; i++) {
            const v = c[i];
            const a = Math.abs(v);
            if (a > knee) {
                const over = (a - knee) / (ceiling - knee);
                c[i] = Math.sign(v) * (knee + (ceiling - knee) * Math.tanh(over));
            }
        }
    }
}

// Normalizar: loudness al objetivo, sin pasar el pico de -1 dBFS
function normalize(chs, rate, targetDb, { average = false } = {}) {
    const level = average ? averageRms(chs) : loudest(chs, rate);
    const g = undb(targetDb) / Math.max(1e-6, level);
    gain(chs, g);
    softLimit(chs, undb(-1));
    return g;
}

// Recortar silencio inicial/final de un efecto
function trimOneShot(chs, rate) {
    const p = peakOf(chs);
    const n = chs[0].length;
    const startThr = p * 0.01; // -40 dB del pico
    const endThr = p * 0.004;  // -48 dB del pico
    const level = (i) => Math.max(...chs.map((c) => Math.abs(c[i])));

    let a = 0;
    while (a < n && level(a) < startThr) a++;
    a = Math.max(0, a - Math.floor(rate * 0.002));

    // Final: buscar la última ventana de 10 ms con algo audible
    const w = Math.floor(rate * 0.01);
    let b = n;
    for (let end = n; end > a + w; end -= w) {
        let m = 0;
        for (let i = end - w; i < end; i++) m = Math.max(m, level(i));
        if (m >= endThr) { b = Math.min(n, end + Math.floor(rate * 0.02)); break; }
    }
    return slice(chs, a, Math.max(a + w, b));
}

function fades(chs, rate, inS, outS) {
    const n = chs[0].length;
    const fi = Math.min(n, Math.floor(rate * inS));
    const fo = Math.min(n, Math.floor(rate * outS));
    for (const c of chs) {
        for (let i = 0; i < fi; i++) c[i] *= i / fi;
        for (let i = 0; i < fo; i++) {
            const t = i / fo; // 0 -> 1 hacia el final
            c[n - fo + i] *= Math.cos(t * Math.PI / 2) ** 2;
        }
    }
}

// Nivelar la envolvente de un sonido continuo: donde baja, sube; donde
// sube, baja (strength 0 = nada, 1 = volumen totalmente parejo). Evita
// que un loop "respire" cada vez que se repite.
function flatten(chs, rate, windowS, strength) {
    const n = chs[0].length;
    const w = Math.max(1, Math.floor(rate * windowS));
    const power = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
        let s = 0;
        for (const c of chs) s += c[i] * c[i];
        power[i + 1] = power[i] + s / chs.length;
    }
    const env = new Float32Array(n);
    let mean = 0;
    for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - (w >> 1));
        const b = Math.min(n, i + (w >> 1));
        env[i] = Math.sqrt((power[b] - power[a]) / Math.max(1, b - a));
        mean += env[i];
    }
    mean /= n;
    for (let i = 0; i < n; i++) {
        const g = Math.max(0.35, Math.min(3, (mean / Math.max(1e-6, env[i])) ** strength));
        for (const c of chs) c[i] *= g;
    }
}

// Loop sin corte: el final se funde (igual potencia) con el principio
function makeLoop(chs, rate, edgeS, xfadeS) {
    const n = chs[0].length;
    let edge = Math.floor(rate * edgeS);
    if (n - 2 * edge < rate * 1.2) edge = Math.floor(n * 0.08);
    const body = slice(chs, edge, n - edge);
    const m = body[0].length;
    const x = Math.min(Math.floor(rate * xfadeS), Math.floor(m / 3));
    const out = body.map((c) => {
        const o = c.slice(0, m - x);
        for (let i = 0; i < x; i++) {
            const t = i / x;
            o[i] = c[i] * Math.sin(t * Math.PI / 2) + c[m - x + i] * Math.cos(t * Math.PI / 2);
        }
        return o;
    });
    return out;
}

// Re-muestrear (interpolación de 4 puntos, con un pasa-bajos previo
// simple cuando se baja la frecuencia)
function resample(chs, from, to) {
    if (from === to) return chs;
    const ratio = from / to;
    return chs.map((c) => {
        let src = c;
        if (to < from) {
            // promedio móvil para atenuar lo que no entra
            const k = Math.max(1, Math.round(ratio));
            if (k > 1) {
                src = new Float32Array(c.length);
                let acc = 0;
                for (let i = 0; i < c.length; i++) {
                    acc += c[i];
                    if (i >= k) acc -= c[i - k];
                    src[i] = acc / Math.min(i + 1, k);
                }
            }
        }
        const n = Math.floor(src.length / ratio);
        const out = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            const x = i * ratio;
            const i1 = Math.floor(x);
            const f = x - i1;
            const y0 = src[Math.max(0, i1 - 1)];
            const y1 = src[i1];
            const y2 = src[Math.min(src.length - 1, i1 + 1)];
            const y3 = src[Math.min(src.length - 1, i1 + 2)];
            const a = -0.5 * y0 + 1.5 * y1 - 1.5 * y2 + 0.5 * y3;
            const b = y0 - 2.5 * y1 + 2 * y2 - 0.5 * y3;
            const cc = -0.5 * y0 + 0.5 * y2;
            out[i] = ((a * f + b) * f + cc) * f + y1;
        }
        return out;
    });
}

// ---------------------------------------------------------------------
// PROCESO
// ---------------------------------------------------------------------

if (!SRC) {
    console.error('Uso: node tools/process-audio.mjs <carpeta con .wav>');
    process.exit(1);
}
fs.mkdirSync(SFX_OUT, { recursive: true });
fs.mkdirSync(MUSIC_OUT, { recursive: true });

const rows = [];
for (const file of fs.readdirSync(SRC).filter((f) => f.endsWith('.wav')).sort()) {
    const name = file.replace(/\.wav$/, '');
    const base = name.replace(/-\d+$/, '');
    let { rate, channels } = readWav(path.join(SRC, file));
    const srcInfo = `${rate}Hz ${channels.length}ch`;
    removeDc(channels);

    let kind;
    let outRate;
    let outDir = SFX_OUT;

    if (isMusic(base)) {
        kind = 'música';
        // Sin re-muestreo; el loop ya viene armado, pero algunos tienen un
        // salto en la unión (click): un fundido de 12 ms lo borra (el tema
        // queda 12 ms más corto, imperceptible)
        channels = makeLoop(channels, rate, 0, 0.012);
        normalize(channels, rate, TARGET.music, { average: true });
        outRate = rate;
        outDir = MUSIC_OUT;
    } else if (AMBIENT.has(base)) {
        kind = 'ambiente';
        highpass(channels, rate, 25);
        const n = channels[0].length;
        const len = Math.min(n, Math.floor(rate * 42));
        const start = Math.floor((n - len) / 2);
        channels = slice(channels, start, start + len);
        channels = makeLoop(channels, rate, 0, 2);
        channels = resample(channels, rate, 32000);
        outRate = 32000;
        normalize(channels, outRate, TARGET.ambient, { average: true });
    } else if (LOOPS.has(base)) {
        kind = 'loop';
        channels = [toMono(channels)];
        highpass(channels, rate, 30);
        // Fuego y lava tienen chasquidos/burbujas: se nivelan poco
        const natural = base === 'torch' || base === 'lava_near';
        flatten(channels, rate, natural ? 0.6 : 0.3, natural ? 0.35 : 0.7);
        channels = makeLoop(channels, rate, 0.25, 0.45);
        channels = resample(channels, rate, 44100);
        outRate = 44100;
        normalize(channels, outRate, TARGET.loop, { average: true });
    } else {
        kind = base.startsWith('ui_') ? 'interfaz' : 'efecto';
        channels = [toMono(channels)];
        highpass(channels, rate, 30);
        channels = trimOneShot(channels, rate);
        channels = resample(channels, rate, 44100);
        outRate = 44100;
        const dur = channels[0].length / outRate;
        fades(channels, outRate, 0.0015, Math.min(0.06, dur * 0.25));
        normalize(channels, outRate, base.startsWith('ui_') ? TARGET.ui : TARGET.default);
    }

    const out = path.join(outDir, `${name}.wav`);
    writeWav(out, outRate, channels);
    const dur = channels[0].length / outRate;
    rows.push({
        name,
        kind,
        src: srcInfo,
        dur: dur.toFixed(2),
        peak: db(peakOf(channels)).toFixed(1),
        loud: db(loudest(channels, outRate)).toFixed(1),
        kb: Math.round(fs.statSync(out).size / 1024)
    });
}

console.table(rows);
const total = rows.reduce((s, r) => s + r.kb, 0);
console.log(`Total: ${(total / 1024).toFixed(1)} MB en ${rows.length} archivos`);
