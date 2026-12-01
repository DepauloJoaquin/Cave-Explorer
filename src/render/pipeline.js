// =====================================================================
// PIPELINE DE RENDER (todo en la GPU)
// =====================================================================
// Reemplaza la iluminación vieja (un <canvas> 2D encima del juego que
// pintaba gradientes radiales con la CPU a resolución completa: lo más
// caro en una placa integrada). Ahora cada frame:
//
//   1. ESCENA     worldLayer -> sceneRT, a resolución INTERNA
//                 (pantalla x escala de render: 50%, 67%, 100%...).
//                 Los filtros de los líquidos también corren a esa
//                 resolución, así que bajar la escala ahorra mucho.
//   2. OCLUSIÓN   solo el terreno -> occRT (resolución de luces, chica).
//                 Su transparencia dice dónde hay roca.
//   3. LUCES      un cuadrado por luz, todos en UN draw call, sumados
//                 en lightRT. Con RTX activado, cada píxel traza un
//                 rayo hacia su luz atravesando occRT: la roca bloquea
//                 la luz (sombras suaves) y la superficie de las
//                 paredes queda iluminada unos píxeles hacia adentro.
//   4. COMPOSICIÓN pantalla completa: escena escalada (FSR: bilineal +
//                 nitidez adaptativa por contraste, como AMD CAS/RCAS)
//                 x luz + brillo de color. Con RTX además: oclusión
//                 ambiental (rincones y roca profunda más oscuros) y
//                 haces de luz visibles en el aire (volumétrico).
//
// FRAME GENERATION: con FG activado, uno de cada dos frames NO dibuja
// la escena (ni partículas, ni luces): se re-proyecta la última imagen
// con el movimiento de la cámara (como el "reprojection" de la VR).
// Duplica los FPS percibidos con la mitad del trabajo de la GPU.
// =====================================================================

import { Container, Geometry, Mesh, Shader, RenderTexture, Matrix } from 'pixi.js';
import { settings, RTX_STEPS } from '../core/settings.js';
import { updateLiquidFrame } from '../fluids/metaballs.js';

const MAX_LIGHTS = 48;
// Margen del mapa de materiales alrededor de la pantalla (px CSS)
export const MAT_MARGIN = 128;

// ---------------------------------------------------------------------
// SHADERS
// ---------------------------------------------------------------------

const MESH_VERTEX_HEAD = `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
vec4 toClip(vec2 p) {
    mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    return vec4((mvp * vec3(p, 1.0)).xy, 0.0, 1.0);
}
`;

const LIGHT_VERTEX = `
in vec2 aPosition;
in vec2 aCenter;
in vec2 aParams;
in vec3 aColor;
out vec2 vPos;
out vec2 vCenter;
out vec2 vParams;
out vec3 vColor;
${MESH_VERTEX_HEAD}
void main() {
    gl_Position = toClip(aPosition);
    vPos = aPosition;
    vCenter = aCenter;
    vParams = aParams;
    vColor = aColor;
}
`;

const LIGHT_FRAGMENT = `
in vec2 vPos;
in vec2 vCenter;
in vec2 vParams;   // radio (px), intensidad
in vec3 vColor;
out vec4 finalColor;

uniform sampler2D uOcc;
uniform vec2 uScreen;     // tamaño de pantalla (px CSS)
uniform float uSteps;     // pasos del rayo (0 = sin sombras)
uniform float uPen;       // cuánto entra la luz en la roca (px)
uniform float uDensity;   // opacidad de la roca por px

// Ruido de gradiente intercalado: desfasa los pasos del rayo por píxel
// (cambia bandas duras por un grano fino que el escalado suaviza)
float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
    vec2 d = vPos - vCenter;
    float len = length(d);
    float dist = len / vParams.x;
    if (dist >= 1.0) discard;

    // Misma caída que el gradiente de la iluminación original
    float f = dist < 0.35 ? mix(1.0, 0.85, dist / 0.35) : 0.85 * (1.0 - (dist - 0.35) / 0.65);

    float vis = 1.0;
    if (uSteps > 0.5 && len > 1.0) {
        vec2 dir = -d / len;
        // Si el píxel es roca, la luz entra uPen px (se ve la superficie)
        float self = texture(uOcc, vPos / uScreen).a;
        float pen = self > 0.5 ? uPen : 1.0;
        float marchLen = len - pen;
        if (marchLen > 0.0) {
            vec2 start = vPos + dir * pen;
            float stepLen = marchLen / uSteps;
            float jitter = ign(gl_FragCoord.xy);
            float depth = 0.0;
            for (int i = 0; i < 48; i++) {
                if (float(i) >= uSteps) break;
                vec2 p = start + dir * (stepLen * (float(i) + jitter));
                depth += texture(uOcc, p / uScreen).a;
            }
            vis = exp(-depth * stepLen * uDensity);
        }
    }

    float m = min(vParams.y * f * vis, 0.98);

    // Alfa: cuánta oscuridad quita esta luz, en forma logarítmica.
    // Las luces se SUMAN (blend add) y sum(-ln(1-m)) = -ln(prod(1-m)):
    // el resultado es igual a multiplicar la oscuridad que deja cada luz
    // (como el destination-out de la iluminación original). /4 para que
    // entre en una textura de 8 bits.
    finalColor = vec4(vColor * m, -log(1.0 - m) * 0.25);
}
`;

const QUAD_VERTEX = `
in vec2 aPosition;
in vec2 aUV;
out vec2 vUV;
${MESH_VERTEX_HEAD}
void main() {
    gl_Position = toClip(aPosition);
    vUV = aUV;
}
`;

const COMPOSITE_FRAGMENT = `
in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uScene;
uniform sampler2D uLight;
uniform sampler2D uOcc;

uniform vec4 uSceneTexel;   // 1/ancho, 1/alto, ancho, alto (píxeles de sceneRT)
uniform vec2 uOccTexel;     // 1/ancho, 1/alto de occRT
uniform vec2 uOffset;       // re-proyección de frame generation (UV)
uniform float uSharp;       // nitidez FSR/CAS (0 = apagada)
uniform float uNearest;     // 1 = escalado "pixel perfecto"
uniform float uDarkness;    // oscuridad ambiente (0.82)
uniform float uGlow;        // brillo de color de las luces
uniform float uFog;         // RTX: luz dispersada en el aire
uniform float uAO;          // RTX: oclusión ambiental

// Shader de materiales del terreno
uniform sampler2D uMat;     // R = id del material, A = sólido (matRT)
uniform vec4 uWorld;        // origen del mundo en pantalla (px), zoom, tiempo (s)
uniform vec2 uScreenPx;     // tamaño de pantalla (px CSS)
uniform vec4 uMatView;      // encuadre de matRT: origen del mundo (px), zoom
uniform vec2 uMatSize;      // tamaño de matRT (px CSS, pantalla + 2 márgenes)
uniform float uMatFx;       // 1 = activado

const vec3 BG = vec3(8.0, 13.0, 23.0) / 255.0;
const vec3 DARK = vec3(3.0, 7.0, 16.0) / 255.0;

// ---------------------------------------------------------------------
// MATERIALES: cada celda del terreno mide 8x8 px del mundo. Se calcula
// en qué celda cae el píxel (coordenadas del MUNDO, así el dibujo queda
// pegado a la roca al moverse la cámara), su material y si sus vecinas
// son aire (borde = superficie). La luz que le llega sale de uLight y
// su dirección del gradiente de uLight: los brillos se mueven con las
// linternas, antorchas y explosiones.
// ---------------------------------------------------------------------

float h12(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
}

// Material de la celda (0 = aire). Se lee en el CENTRO de la celda.
// matRT tiene su propio encuadre (uMatView: origen, zoom; uMatSize):
// se dibuja con margen y no se rehace en cada frame (ver pipeline.js)
vec2 matUV(vec2 cell) {
    return ((cell + 0.5) * 8.0 * uMatView.z + uMatView.xy) / uMatSize;
}

float matAt(vec2 cell) {
    vec4 m = texture(uMat, matUV(cell));
    return m.a > 0.5 ? floor(m.r * 255.0 + 0.5) : 0.0;
}

float solidAt(vec2 cell) {
    return step(0.5, texture(uMat, matUV(cell)).a);
}

// lit: color ya iluminado; L: luz; mask: cuánta luz llega (0..1)
vec3 materialFx(vec3 lit, vec3 base, vec2 uv, vec4 L, float mask) {
    vec2 wp = (uv * uScreenPx - uWorld.xy) / uWorld.z;   // px del mundo
    vec2 cell = floor(wp / 8.0);
    vec2 f = fract(wp / 8.0);
    float id = matAt(cell);
    if (id < 0.5) return lit;

    float t = uWorld.w;
    float hc = h12(cell);                 // azar fijo por celda
    float hp = h12(floor(wp));            // azar fijo por píxel del mundo

    // Vecinas: superficie hacia el aire y "normal" (apunta al aire)
    float sl = solidAt(cell + vec2(-1.0, 0.0));
    float sr = solidAt(cell + vec2(1.0, 0.0));
    float su = solidAt(cell + vec2(0.0, -1.0));
    float sd = solidAt(cell + vec2(0.0, 1.0));
    vec2 n = vec2(sl - sr, su - sd);
    float nl = length(n);
    n = nl > 0.0 ? n / nl : vec2(0.0);

    // Bisel: píxeles pegados a un borde que da al aire
    float w = 0.3;
    float edge = max(
        max((1.0 - sl) * (1.0 - smoothstep(0.0, w, f.x)), (1.0 - sr) * (1.0 - smoothstep(0.0, w, 1.0 - f.x))),
        max((1.0 - su) * (1.0 - smoothstep(0.0, w, f.y)), (1.0 - sd) * (1.0 - smoothstep(0.0, w, 1.0 - f.y))));

    // Dirección hacia la luz: hacia donde crece uLight. OPTIMIZACIÓN: son
    // 4 lecturas de textura; solo se hacen donde se usan (materiales
    // brillantes o bordes) y si llega luz. La roca interior (la mayor
    // parte de la pantalla) se las saltea.
    bool shiny = id == 3.0 || id == 4.0 || id == 5.0 || id == 7.0 || id == 8.0 || id == 10.0 || id == 11.0;
    vec2 ld = vec2(0.0, -1.0);
    if ((shiny || edge > 0.0) && mask > 0.02) {
        vec2 o = vec2(10.0) / uScreenPx;
        vec2 g = vec2(texture(uLight, uv + vec2(o.x, 0.0)).a - texture(uLight, uv - vec2(o.x, 0.0)).a,
                      texture(uLight, uv + vec2(0.0, o.y)).a - texture(uLight, uv - vec2(0.0, o.y)).a);
        float gLen = length(g);
        if (gLen > 1e-4) ld = g / gLen;
    }
    float facing = nl > 0.0 ? max(0.0, dot(n, ld)) : 0.0;

    vec3 lc = clamp(L.rgb * 2.5 + 0.25, 0.0, 1.0);     // color de la luz
    float lightAmt = mask;

    // Grano fino de 1 px del mundo (todas las rocas ganan textura)
    lit *= 0.93 + 0.14 * hp;

    // Bisel iluminado del lado de la luz, sombreado del otro
    float bevel = edge * (facing * 0.55 - (nl > 0.0 ? 0.12 : 0.0));

    if (id == 1.0 || id == 2.0 || id == 6.0) {
        // Roca, granito, basalto: relieve
        lit += base * bevel * lightAmt * 0.8;
        if (id == 6.0) lit *= 0.95 + 0.1 * step(0.82, h12(floor(wp / 2.0)));   // poros
    } else if (id == 3.0) {
        // Veta de hierro: relieve + motas metálicas que destellan
        lit += base * bevel * lightAmt * 0.8;
        float speck = step(0.9, h12(floor(wp / 2.0)));
        float tw = 0.5 + 0.5 * sin(t * 3.0 + hp * 40.0);
        lit += vec3(1.0, 0.86, 0.7) * speck * tw * (0.06 + 0.7 * lightAmt);
    } else if (id == 4.0) {
        // Cuarzo: facetas, brillo de borde y destellos
        float facet = (f.x + f.y < 1.0) == (hc > 0.5) ? 1.08 : 0.9;
        lit *= facet;
        lit += lc * edge * (0.15 + facing) * lightAmt * 0.9;
        vec2 sp = vec2(h12(cell + 7.1), h12(cell + 3.3)) * 0.6 + 0.2;
        float d = length(f - sp);
        float star = pow(max(0.0, sin(t * 2.2 + hc * 50.0)), 24.0) * smoothstep(0.22, 0.0, d);
        lit += vec3(1.0) * star * (0.35 + lightAmt);
        lit += vec3(0.75, 0.65, 1.0) * 0.05;
    } else if (id == 5.0 || id == 11.0) {
        // Hielo y hielo seco: escarcha, vetas claras y reflejo de la luz
        float streak = smoothstep(0.92, 1.0, sin((wp.x - wp.y) * 0.22 + dot(ld, vec2(1.0)) * 1.5));
        lit += lc * streak * (0.06 + 0.45 * lightAmt);
        lit += lc * edge * (0.1 + facing) * lightAmt * 0.7;
        lit = mix(lit, lit * vec3(0.9, 1.0, 1.12), 0.5);
        if (id == 11.0) {
            // Hielo seco: vapor frío que se mueve sobre la superficie
            float fog = 0.5 + 0.5 * sin(wp.x * 0.09 + t * 1.3) * sin(wp.y * 0.11 - t * 0.9);
            lit += vec3(0.75, 0.85, 0.95) * fog * 0.07;
        }
    } else if (id == 7.0) {
        // Obsidiana: vidrio volcánico muy brillante
        lit += base * bevel * lightAmt * 0.5;
        lit += vec3(0.85, 0.75, 1.0) * pow(facing, 3.0) * edge * lightAmt * 1.3;
        float sheen = smoothstep(0.95, 1.0, sin((wp.x + wp.y * 0.5) * 0.12 + dot(ld, vec2(1.0, 0.5)) * 2.0));
        lit += vec3(0.7, 0.6, 0.95) * sheen * (0.04 + 0.4 * lightAmt);
    } else if (id == 8.0) {
        // Vidrio: algo transparente, reflejos en diagonal que corren con
        // la luz y borde brillante
        lit = mix(lit, DARK + lit * vec3(0.7, 0.85, 1.0), 0.25);
        float k = (wp.x + wp.y) * 0.25 + dot(ld, vec2(1.0)) * 2.0;
        float s1 = smoothstep(0.93, 1.0, sin(k));
        float s2 = smoothstep(0.97, 1.0, sin(k * 1.9 + 1.7));
        lit += lc * (s1 + 0.6 * s2) * (0.08 + 0.6 * lightAmt);
        lit += lc * edge * (0.2 + facing) * lightAmt;
    } else if (id == 9.0) {
        // Madera: vetas
        float grain = sin(wp.y * 1.1 + sin(wp.x * 0.12 + hc * 6.0) * 2.2);
        lit *= 0.9 + 0.12 * grain;
        lit *= 1.0 - 0.18 * step(0.94, h12(vec2(floor(wp.x / 3.0), cell.y)));
        lit += base * bevel * lightAmt * 0.6;
    } else if (id == 10.0) {
        // Hierro: metal cepillado con brillo especular fuerte
        float brush = h12(vec2(floor(wp.x / 6.0), floor(wp.y)));
        lit *= 0.9 + 0.2 * brush;
        lit += lc * pow(facing, 2.0) * (edge + 0.2) * lightAmt * 1.2;
        float band = smoothstep(0.9, 1.0, sin(dot(wp, ld) * 0.08 + t * 0.4));
        lit += lc * band * lightAmt * 0.18;
    }
    return lit;
}

vec4 sampleScene(vec2 uv) {
    if (uNearest > 0.5) {
        vec2 px = (floor(uv * uSceneTexel.zw) + 0.5) * uSceneTexel.xy;
        return texture(uScene, px);
    }

    vec4 c = texture(uScene, uv);
    if (uSharp <= 0.001) return c;

    // Nitidez adaptativa por contraste (AMD CAS / RCAS de FSR 1):
    // afila más donde hay poco contraste y casi nada en los bordes
    // duros, así no aparecen halos.
    vec2 t = uSceneTexel.xy;
    vec4 n = texture(uScene, uv + vec2(0.0, -t.y));
    vec4 s = texture(uScene, uv + vec2(0.0, t.y));
    vec4 e = texture(uScene, uv + vec2(t.x, 0.0));
    vec4 w = texture(uScene, uv + vec2(-t.x, 0.0));

    vec3 mn = min(c.rgb, min(min(n.rgb, s.rgb), min(e.rgb, w.rgb)));
    vec3 mx = max(c.rgb, max(max(n.rgb, s.rgb), max(e.rgb, w.rgb)));
    vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
    vec3 wgt = amp * (-1.0 / mix(8.0, 5.0, uSharp));
    vec3 rgb = (c.rgb + (n.rgb + s.rgb + e.rgb + w.rgb) * wgt) / (1.0 + 4.0 * wgt);
    return vec4(clamp(rgb, 0.0, 1.0), c.a);
}

void main() {
    vec2 uv = vUV + uOffset;

    vec4 scene = sampleScene(uv);
    vec3 base = scene.rgb + BG * (1.0 - scene.a);

    vec4 L = texture(uLight, uv);
    float mask = 1.0 - exp(-4.0 * L.a);
    float dark = uDarkness * (1.0 - mask);

    vec3 lit = base * (1.0 - dark) + DARK * dark;
    lit += L.rgb * uGlow;

    if (uMatFx > 0.5 && scene.a > 0.5) lit = materialFx(lit, base, uv, L, mask);

    if (uAO > 0.0 || uFog > 0.0) {
        float self = texture(uOcc, uv).a;

        if (uAO > 0.0) {
            vec2 r = uOccTexel * 2.5;
            float a = 0.0;
            a += texture(uOcc, uv + vec2( r.x, 0.0)).a;
            a += texture(uOcc, uv + vec2(-r.x, 0.0)).a;
            a += texture(uOcc, uv + vec2(0.0,  r.y)).a;
            a += texture(uOcc, uv + vec2(0.0, -r.y)).a;
            a += texture(uOcc, uv + r * vec2( 0.7,  0.7)).a;
            a += texture(uOcc, uv + r * vec2(-0.7,  0.7)).a;
            a += texture(uOcc, uv + r * vec2( 0.7, -0.7)).a;
            a += texture(uOcc, uv + r * vec2(-0.7, -0.7)).a;
            a *= 0.125;
            // Aire junto a la pared: sombra de contacto suave.
            // Roca: más oscura cuanto más adentro (se lee el volumen).
            float occl = self > 0.5 ? smoothstep(0.55, 1.0, a) * 0.55 : a * 0.35;
            lit *= 1.0 - uAO * occl;
        }

        // Haces de luz en el aire (polvo iluminado)
        lit += L.rgb * uFog * (1.0 - self);
    }

    finalColor = vec4(lit, 1.0);
}
`;

// ESCALADO TEMPORAL (estilo FSR 2/3, sin IA)
// Cada frame la escena se dibuja corrida una fracción de texel (jitter,
// secuencia de Halton). Este shader junta esa muestra con la imagen
// acumulada de los frames anteriores (historial, a resolución de
// pantalla), corrida lo que se movió la cámara. Con 4-8 frames se
// reconstruye el detalle de resolución completa.
// Para que no quede "fantasma" en lo que se mueve solo (líquidos,
// criaturas), el historial se recorta a los colores que hay alrededor
// en el frame actual (neighborhood clamping, como FSR 2 y TAA).
const TEMPORAL_FRAGMENT = `
in vec2 vUV;
out vec4 finalColor;

uniform sampler2D uCurrent;
uniform sampler2D uHistory;
uniform vec4 uCurTexel;    // 1/ancho, 1/alto, ancho, alto (sceneRT)
uniform vec2 uJitterUV;    // corrimiento de este frame (UV)
uniform vec2 uMotionUV;    // lo que se movió la cámara desde el frame anterior (UV)
uniform float uReset;      // 1 = no hay historial válido

void main() {
    // Dónde cae este píxel de pantalla dentro de la escena corrida
    vec2 uvCur = vUV + uJitterUV;
    vec2 texPos = uvCur * uCurTexel.zw - 0.5;
    vec2 base = floor(texPos + 0.5);
    vec2 offs = texPos - base;                 // distancia al centro del texel
    vec2 cuv = (base + 0.5) * uCurTexel.xy;

    vec4 c = texture(uCurrent, cuv);
    vec4 mn = c;
    vec4 mx = c;
    for (int y = -1; y <= 1; y++) {
        for (int x = -1; x <= 1; x++) {
            if (x == 0 && y == 0) continue;
            vec4 s = texture(uCurrent, cuv + vec2(float(x), float(y)) * uCurTexel.xy);
            mn = min(mn, s);
            mx = max(mx, s);
        }
    }

    vec2 uvHist = vUV - uMotionUV;
    bool outside = uvHist.x < 0.0 || uvHist.y < 0.0 || uvHist.x > 1.0 || uvHist.y > 1.0;
    if (uReset > 0.5 || outside) {
        finalColor = texture(uCurrent, uvCur);
        return;
    }

    vec4 h = clamp(texture(uHistory, uvHist), mn, mx);

    // Cuánto pesa la muestra nueva: más si el centro del texel cae justo
    // sobre este píxel de pantalla
    float w = exp(-dot(offs, offs) * 5.5);
    float alpha = mix(0.06, 0.55, w);
    finalColor = mix(h, c, alpha);
}
`;

// Secuencia de Halton (base 2 y 3): corrimientos bien repartidos
function halton(index, base) {
    let f = 1;
    let r = 0;
    while (index > 0) {
        f /= base;
        r += f * (index % base);
        index = Math.floor(index / base);
    }
    return r;
}

const JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5]);

// ---------------------------------------------------------------------

function quadGeometry() {
    return new Geometry({
        attributes: {
            aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
            aUV: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' }
        },
        indexBuffer: new Uint16Array([0, 1, 2, 0, 2, 3])
    });
}

export class RenderPipeline {
    constructor(app, { worldLayer, occluders, materials = null }) {
        this.app = app;
        this.renderer = app.renderer;
        this.worldLayer = worldLayer;
        this.occluders = occluders;
        this.materials = materials;

        this.sceneRT = RenderTexture.create({ width: 16, height: 16, scaleMode: 'linear' });
        this.occRT = RenderTexture.create({ width: 16, height: 16, scaleMode: 'linear' });
        this.lightRT = RenderTexture.create({ width: 16, height: 16, scaleMode: 'linear' });
        // Mapa de materiales del terreno en pantalla (shader de materiales)
        this.matRT = RenderTexture.create({ width: 16, height: 16, scaleMode: 'nearest' });

        this.worldMatrix = new Matrix();

        // Última posición del mundo en un frame "real" (para FG)
        this.realX = 0;
        this.realY = 0;
        this.generated = false;
        this.frame = 0;

        this.buildLights();
        this.buildComposite();
        this.buildTemporal();

        // La pantalla solo muestra el resultado compuesto; worldLayer se
        // dibuja a mano en sceneRT
        app.stage.addChild(this.output);

        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    // -----------------------------------------------------------------
    // CONSTRUCCIÓN
    // -----------------------------------------------------------------

    buildLights() {
        const n = MAX_LIGHTS * 4;
        this.lPos = new Float32Array(n * 2);
        this.lCenter = new Float32Array(n * 2);
        this.lParams = new Float32Array(n * 2);
        this.lColor = new Float32Array(n * 3);

        const index = new Uint16Array(MAX_LIGHTS * 6);
        for (let i = 0; i < MAX_LIGHTS; i++) {
            const v = i * 4;
            index.set([v, v + 1, v + 2, v, v + 2, v + 3], i * 6);
        }

        this.lightGeometry = new Geometry({
            attributes: {
                aPosition: { buffer: this.lPos, format: 'float32x2' },
                aCenter: { buffer: this.lCenter, format: 'float32x2' },
                aParams: { buffer: this.lParams, format: 'float32x2' },
                aColor: { buffer: this.lColor, format: 'float32x3' }
            },
            indexBuffer: index
        });

        this.lightUniforms = {
            uScreen: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
            uSteps: { value: 0, type: 'f32' },
            uPen: { value: 14, type: 'f32' },
            uDensity: { value: 0.28, type: 'f32' }
        };

        this.lightShader = Shader.from({
            gl: { vertex: LIGHT_VERTEX, fragment: LIGHT_FRAGMENT, name: 'cave-lights' },
            resources: {
                uOcc: this.occRT.source,
                lightUniforms: this.lightUniforms
            }
        });

        // Valores vivos de los uniforms (los que lee la GPU)
        this.lu = this.lightShader.resources.lightUniforms.uniforms;

        this.lightMesh = new Mesh({ geometry: this.lightGeometry, shader: this.lightShader });
        this.lightMesh.blendMode = 'add';
        this.lightLayer = new Container();
        this.lightLayer.addChild(this.lightMesh);
    }

    buildComposite() {
        this.compositeUniforms = {
            uSceneTexel: { value: new Float32Array([1, 1, 1, 1]), type: 'vec4<f32>' },
            uOccTexel: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
            uOffset: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
            uSharp: { value: 0.5, type: 'f32' },
            uNearest: { value: 0, type: 'f32' },
            uDarkness: { value: 0.82, type: 'f32' },
            uGlow: { value: 0.16, type: 'f32' },
            uFog: { value: 0, type: 'f32' },
            uAO: { value: 0, type: 'f32' },
            uWorld: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' },
            uScreenPx: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
            uMatView: { value: new Float32Array([0, 0, 1, 0]), type: 'vec4<f32>' },
            uMatSize: { value: new Float32Array([1, 1]), type: 'vec2<f32>' },
            uMatFx: { value: 0, type: 'f32' }
        };

        this.compositeShader = Shader.from({
            gl: { vertex: QUAD_VERTEX, fragment: COMPOSITE_FRAGMENT, name: 'cave-composite' },
            resources: {
                uScene: this.sceneRT.source,
                uLight: this.lightRT.source,
                uOcc: this.occRT.source,
                uMat: this.matRT.source,
                compositeUniforms: this.compositeUniforms
            }
        });

        this.cu = this.compositeShader.resources.compositeUniforms.uniforms;

        this.output = new Mesh({ geometry: quadGeometry(), shader: this.compositeShader });
        this.output.eventMode = 'none';
    }

    buildTemporal() {
        // Dos historiales que se alternan: se lee uno y se escribe el otro
        this.history = [
            RenderTexture.create({ width: 16, height: 16, scaleMode: 'linear' }),
            RenderTexture.create({ width: 16, height: 16, scaleMode: 'linear' })
        ];
        this.historyIndex = 0;
        this.historyValid = false;
        this.jitterIndex = 0;
        this.jitterX = 0;
        this.jitterY = 0;
        this.lastResolveX = 0;
        this.lastResolveY = 0;

        this.temporalShader = Shader.from({
            gl: { vertex: QUAD_VERTEX, fragment: TEMPORAL_FRAGMENT, name: 'cave-temporal' },
            resources: {
                uCurrent: this.sceneRT.source,
                uHistory: this.history[0].source,
                temporalUniforms: {
                    uCurTexel: { value: new Float32Array([1, 1, 1, 1]), type: 'vec4<f32>' },
                    uJitterUV: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
                    uMotionUV: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
                    uReset: { value: 1, type: 'f32' }
                }
            }
        });
        this.tu = this.temporalShader.resources.temporalUniforms.uniforms;

        this.temporalMesh = new Mesh({ geometry: quadGeometry(), shader: this.temporalShader });
        this.temporalLayer = new Container();
        this.temporalLayer.addChild(this.temporalMesh);
    }

    // El escalado temporal solo sirve si se dibuja a menos resolución
    get temporal() {
        return settings.upscaler === 'temporal' && settings.renderScale < 0.999;
    }

    // -----------------------------------------------------------------
    // TAMAÑOS
    // -----------------------------------------------------------------

    get outputResolution() {
        return Math.max(0.5, Math.min(window.devicePixelRatio || 1, settings.dprCap));
    }

    get sceneResolution() {
        return this.outputResolution * settings.renderScale;
    }

    resize() {
        const w = window.innerWidth;
        const h = window.innerHeight;
        this.width = w;
        this.height = h;

        const out = this.outputResolution;
        this.renderer.resize(w, h, out);

        const sceneRes = this.sceneResolution;
        this.sceneRT.resize(w, h, sceneRes);
        this.sceneRT.source.scaleMode = settings.upscaler === 'nearest' ? 'nearest' : 'linear';

        const lightRes = Math.max(0.15, Math.min(1, settings.lightRes)) * Math.min(out, 1);
        this.occRT.resize(w, h, lightRes);
        this.lightRT.resize(w, h, lightRes);
        // Mitad de resolución alcanza: se lee una vez por celda (en su
        // centro) y una celda mide >= 2 texels hasta con zoom 0.5
        // Con MAT_MARGIN px de más por lado: así no hay que rehacerlo en
        // cada frame, solo cuando la cámara se corre más que eso
        const mw = w + 2 * MAT_MARGIN;
        const mh = h + 2 * MAT_MARGIN;
        this.matRT.resize(mw, mh, Math.max(0.5, out * 0.5));
        this.cu.uScreenPx.set([w, h]);
        this.cu.uMatSize.set([mw, mh]);
        this.matValid = false;

        // Cuadrado de salida del tamaño de la pantalla
        const pos = this.output.geometry.getBuffer('aPosition');
        pos.data.set([0, 0, w, 0, w, h, 0, h]);
        pos.update();

        const cu = this.cu;
        const sw = this.sceneRT.source.pixelWidth;
        const sh = this.sceneRT.source.pixelHeight;
        cu.uSceneTexel.set([1 / sw, 1 / sh, sw, sh]);
        cu.uOccTexel.set([1 / this.occRT.source.pixelWidth, 1 / this.occRT.source.pixelHeight]);
        this.lu.uScreen.set([w, h]);

        // Escalado temporal: historiales a resolución de pantalla
        for (const rt of this.history) rt.resize(w, h, out);
        const tpos = this.temporalMesh.geometry.getBuffer('aPosition');
        tpos.data.set([0, 0, w, 0, w, h, 0, h]);
        tpos.update();
        this.tu.uCurTexel.set([1 / sw, 1 / sh, sw, sh]);
        this.historyValid = false;

        // Los tamaños cambiaron: recalcular el texel de la escena mostrada
        this.shownScene = null;
        this.applySettings();
    }

    // Valores que dependen de la configuración (se llama al cambiarla)
    applySettings() {
        const cu = this.cu;
        const nearest = settings.upscaler === 'nearest';
        cu.uNearest = nearest ? 1 : 0;
        cu.uSharp = nearest ? 0 : settings.sharpness;
        cu.uFog = settings.rtx ? 0.06 : 0;
        cu.uAO = settings.rtx ? 1 : 0;
        cu.uMatFx = this.materials && settings.materialFx !== false ? 1 : 0;
        // Brillo (menú): 0 = muy oscuro (0.86), 0.5 = normal (0.71), 1 = claro (0.56)
        cu.uDarkness = 0.86 - 0.3 * (settings.brightness ?? 0.5);
        this.lu.uSteps = settings.rtx ? RTX_STEPS[settings.rtxQuality] ?? 18 : 0;
        this.sceneRT.source.scaleMode = nearest ? 'nearest' : 'linear';
        this.historyValid = false;
        this.useScene(this.temporal ? this.history[this.historyIndex] : this.sceneRT);
    }

    // Qué textura muestra la composición como "escena": sceneRT directo,
    // o el historial del escalado temporal (ya a resolución de pantalla)
    useScene(rt) {
        if (this.shownScene === rt) return;
        this.shownScene = rt;
        this.compositeShader.resources.uScene = rt.source;
        const pw = rt.source.pixelWidth;
        const ph = rt.source.pixelHeight;
        this.cu.uSceneTexel.set([1 / pw, 1 / ph, pw, ph]);
    }

    // ¿Este frame se genera (re-proyección) en vez de dibujarse?
    beginFrame() {
        this.frame++;
        this.generated = settings.frameGen && this.frame % 2 === 0;
        return this.generated;
    }

    // -----------------------------------------------------------------
    // RENDER DE CADA FRAME (antes de que Pixi dibuje la pantalla)
    // -----------------------------------------------------------------

    // Medir una etapa del render en el benchmark (si está conectado)
    measure(name, fn) {
        if (this.bench) this.bench.measure(name, fn);
        else fn();
    }

    // lights: [{ x, y, radius, color, intensity }] en coordenadas del MUNDO
    // extra: luces que no cuentan para el límite del menú (antorchas)
    render(lights, extra = 0) {
        const wl = this.worldLayer;
        const cu = this.cu;
        // Zoom de la cámara: el mundo se dibuja escalado
        const z = wl.scale.x;

        if (this.generated) {
            // Re-proyección: correr la última imagen lo que se movió el mundo
            cu.uOffset[0] = -(wl.x - this.realX) / this.width;
            cu.uOffset[1] = -(wl.y - this.realY) / this.height;
            return;
        }

        cu.uOffset[0] = 0;
        cu.uOffset[1] = 0;
        this.realX = wl.x;
        this.realY = wl.y;

        // Cambió el zoom: el historial del escalado temporal ya no coincide
        if (z !== this.lastZoom) {
            this.lastZoom = z;
            this.historyValid = false;
        }

        const r = this.renderer;
        const temporal = this.temporal;
        const m = this.worldMatrix;

        // 1. Escena a resolución interna (con jitter si hay escalado temporal)
        let jx = 0;
        let jy = 0;
        if (temporal) {
            const texel = 1 / this.sceneResolution; // tamaño de un texel en px de pantalla
            const j = JITTER[this.jitterIndex++ % JITTER.length];
            jx = j[0] * texel;
            jy = j[1] * texel;
        }
        m.identity().scale(z, z).translate(wl.x + jx, wl.y + jy);
        // Líquidos pixel art: animación y pixelado pegado al mundo
        updateLiquidFrame(performance.now() / 1000, wl.x + jx, wl.y + jy, z);
        this.measure('Render: escena', () => {
            r.render({ container: wl, target: this.sceneRT, clear: true, clearColor: [0, 0, 0, 0], transform: m });
        });

        if (temporal) this.measure('Render: FSR temporal', () => this.resolveTemporal(jx, jy));
        else this.useScene(this.sceneRT);

        // 2. Oclusión: solo el terreno (sin jitter)
        this.measure('Render: oclusion', () => {
            m.identity().scale(z, z).translate(wl.x, wl.y);
            r.render({ container: this.occluders, target: this.occRT, clear: true, clearColor: [0, 0, 0, 0], transform: m });
        });

        // 2b. Mapa de materiales. OPTIMIZACIÓN: se dibuja con margen y se
        //     reutiliza mientras la cámara no se corra más de medio margen,
        //     no cambie el zoom y no cambie el terreno (materialVersion).
        //     Antes era una pasada más en CADA frame (~0,13 ms de CPU).
        if (cu.uMatFx > 0.5) {
            const ver = this.materialVersion?.() ?? 0;
            const mv = cu.uMatView;
            const half = MAT_MARGIN / 2;
            if (!this.matValid || ver !== this.matVersion || z !== mv[2] ||
                Math.abs(wl.x + MAT_MARGIN - mv[0]) > half || Math.abs(wl.y + MAT_MARGIN - mv[1]) > half) {
                this.matValid = true;
                this.matVersion = ver;
                mv[0] = wl.x + MAT_MARGIN;
                mv[1] = wl.y + MAT_MARGIN;
                mv[2] = z;
                this.measure('Render: materiales', () => {
                    m.identity().scale(z, z).translate(mv[0], mv[1]);
                    r.render({ container: this.materials, target: this.matRT, clear: true, clearColor: [0, 0, 0, 0], transform: m });
                });
            }
        }
        cu.uWorld[0] = wl.x;
        cu.uWorld[1] = wl.y;
        cu.uWorld[2] = z;
        cu.uWorld[3] = (performance.now() / 1000) % 1000;

        // 3. Luces (los rayos de RTX se miden en px de pantalla: con
        //    zoom la roca "mide" más px, se ajusta para que se vea igual)
        this.measure('Render: luces', () => {
            this.lu.uPen = 14 * z;
            this.lu.uDensity = 0.28 / z;
            this.fillLights(lights, wl.x, wl.y, extra, z);
            r.render({ container: this.lightLayer, target: this.lightRT, clear: true, clearColor: [0, 0, 0, 0] });
        });
    }

    // Juntar el frame nuevo con el historial (escalado temporal)
    resolveTemporal(jx, jy) {
        const wl = this.worldLayer;
        const read = this.history[this.historyIndex];
        const write = this.history[1 - this.historyIndex];
        const tu = this.tu;

        // El contenido de sceneRT está corrido +jitter: para leer lo que
        // corresponde a cada píxel de pantalla hay que sumar ese corrimiento
        tu.uJitterUV[0] = jx / this.width;
        tu.uJitterUV[1] = jy / this.height;
        tu.uMotionUV[0] = (wl.x - this.lastResolveX) / this.width;
        tu.uMotionUV[1] = (wl.y - this.lastResolveY) / this.height;
        tu.uReset = this.historyValid ? 0 : 1;
        this.temporalShader.resources.uHistory = read.source;

        this.renderer.render({ container: this.temporalLayer, target: write, clear: true, clearColor: [0, 0, 0, 0] });

        this.historyIndex = 1 - this.historyIndex;
        this.historyValid = true;
        this.lastResolveX = wl.x;
        this.lastResolveY = wl.y;
        this.useScene(write);
    }

    fillLights(lights, ox, oy, extra = 0, zoom = 1) {
        const w = this.width;
        const h = this.height;
        const max = Math.min(MAX_LIGHTS, settings.maxLights + 1 + extra);
        const P = this.lPos;
        const C = this.lCenter;
        const A = this.lParams;
        const K = this.lColor;
        let n = 0;

        for (let k = 0; k < lights.length && n < max; k++) {
            const l = lights[k];
            const x = l.x * zoom + ox;
            const y = l.y * zoom + oy;
            const rad = l.radius * zoom;
            if (x < -rad || y < -rad || x > w + rad || y > h + rad) continue;

            const v = n * 4;
            const x0 = x - rad;
            const y0 = y - rad;
            const x1 = x + rad;
            const y1 = y + rad;
            P.set([x0, y0, x1, y0, x1, y1, x0, y1], v * 2);

            const cr = ((l.color >> 16) & 255) / 255;
            const cg = ((l.color >> 8) & 255) / 255;
            const cb = (l.color & 255) / 255;
            const power = Math.min(1, Math.max(0, l.intensity));

            for (let j = 0; j < 4; j++) {
                const i2 = (v + j) * 2;
                C[i2] = x; C[i2 + 1] = y;
                A[i2] = rad; A[i2 + 1] = power;
                const i3 = (v + j) * 3;
                K[i3] = cr; K[i3 + 1] = cg; K[i3 + 2] = cb;
            }
            n++;
        }

        // Cuadrados sobrantes: área cero (no dibujan nada)
        P.fill(0, n * 8);
        A.fill(0, n * 8);

        const g = this.lightGeometry;
        g.getBuffer('aPosition').update();
        g.getBuffer('aCenter').update();
        g.getBuffer('aParams').update();
        g.getBuffer('aColor').update();
        this.lightCount = n;
    }
}
