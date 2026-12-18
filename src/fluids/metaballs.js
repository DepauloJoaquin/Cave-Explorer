// =====================================================================
// ★ NÚCLEO LIQUIDFUN · EFECTO METABALLS (que las partículas se vean líquido)
// =====================================================================
// Las partículas se dibujan como círculos sueltos. Para que parezcan
// un líquido continuo se aplican dos filtros (shaders) al Graphics de
// cada líquido:
//   1. Desenfoque horizontal (gaussiano).
//   2. Desenfoque vertical + umbral sobre la transparencia: donde la
//      mancha es suficientemente opaca se pinta sólido; donde no,
//      transparente. Resultado: bordes nítidos y gotas que se unen y se
//      separan como un fluido real.
//
// POR QUÉ NO SE USA EL BlurFilter DE PIXI:
//   En PixiJS v8 la última pasada del BlurFilter se dibuja con mezcla
//   (blend) sobre una textura temporal reciclada del pool. Encadenado
//   antes del umbral, eso dejaba restos de frames anteriores: las gotas
//   que se separaban se veían como nubes borrosas en vez de gotas.
//   Estos dos filtros propios escriben siempre el píxel completo, así
//   que no arrastran nada del frame anterior.
// =====================================================================

import { Filter } from 'pixi.js';

// Vertex shader estándar para filtros de PixiJS v8 (solo ubica el
// rectángulo del filtro en pantalla; no hay que tocarlo)
const vertexShader = `
in vec2 aPosition;
out vec2 vTextureCoord;

uniform highp vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void)
{
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;

    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;

    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void)
{
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void)
{
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
}
`;

// Desenfoque gaussiano en UNA dirección (uDir), 13 muestras.
// Si THRESHOLD está definido, además aplica el umbral de metaballs.
function blurFragment(threshold) {
    return `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
// highp: tiene que tener la misma precisión que en el vertex shader
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;

uniform vec2 uDir;        // (1,0) horizontal, (0,1) vertical
uniform float uSpacing;   // separación entre muestras (en píxeles)
uniform float uThreshold; // opacidad mínima para que "haya líquido"
uniform float uEdge;      // ancho del borde suave del umbral
uniform float uSoftness;  // cuánto halo difuminado se deja (0-1)

void main(void) {
    vec4 sum = vec4(0.0);
    float total = 0.0;

    for (int i = -6; i <= 6; i++) {
        float f = float(i);
        // Gaussiana con sigma = 2.6 muestras
        float w = exp(-(f * f) / 13.5);
        vec2 uv = vTextureCoord + uDir * (f * uSpacing) * uInputSize.zw;
        uv = clamp(uv, uInputClamp.xy, uInputClamp.zw);
        sum += texture(uTexture, uv) * w;
        total += w;
    }

    sum /= total;
${threshold ? `
    // Umbral: 0 por debajo, 1 por encima, con un borde de ±uEdge
    float hard = smoothstep(uThreshold - uEdge, uThreshold + uEdge, sum.a);

    // Difuminado: se mezcla un poco del halo desenfocado alrededor de
    // las gotas (uSoftness = 0 bordes duros, 1 todo desenfocado). El
    // centro de las gotas sigue sólido.
    float soft = smoothstep(0.02, uThreshold + uEdge, sum.a);
    float alpha = mix(hard, soft, uSoftness);

    // Recuperar el color (PixiJS usa alfa premultiplicado)
    vec3 color = sum.a > 0.001 ? sum.rgb / sum.a : vec3(0.0);

    finalColor = vec4(color * alpha, alpha);
` : `
    finalColor = sum;
`}
}
`;
}

const BLUR_FRAG = blurFragment(false);

// =====================================================================
// LÍQUIDOS ESTILO PIXEL ART
// =====================================================================
// Segunda pasada de los líquidos: desenfoque vertical + umbral (como
// antes) y además:
//   1. PIXELADO alineado al MUNDO: cada bloque de uPixel px muestra un
//      solo color, y los bloques no "nadan" cuando se mueve la cámara.
//   2. PROFUNDIDAD en 3 tonos fijos (borde claro -> fondo oscuro), con
//      dithering Bayer 4x4 entre tonos: nada de degradés suaves.
//   3. SUPERFICIE: la fila de arriba que toca el aire se pinta clara
//      (espuma / brillo), la segunda un poco.
//   4. TEXTURA ANIMADA propia de cada líquido, en coordenadas del mundo:
//        agua      líneas de cáusticas que se mueven
//        lava      costra oscura que se desplaza, con vetas brillantes
//        ácido     burbujas que suben y manchas que laten
//        petróleo  brillo tornasolado (arcoíris de aceite)
//   5. Paleta acotada: cada canal se redondea a 12 niveles.
// El color base sale de las partículas (la lava cambia con la
// temperatura), así que el estilo funciona para cualquier color.
// =====================================================================

const LIQUID_FRAG = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform highp vec4 uInputSize;
uniform highp vec4 uInputClamp;
uniform highp vec4 uOutputFrame;

uniform float uSpacing;     // separación entre muestras del blur (px)
uniform float uThreshold;   // opacidad mínima para que "haya líquido"
uniform float uPixel;       // tamaño del pixel art (px)
uniform highp vec2 uCamera; // posición del mundo en pantalla (worldLayer)
uniform float uTime;
uniform float uStyle;       // 0 agua, 1 fundido, 2 ácido, 3 petróleo
uniform float uCrust;       // cuánta costra tiene un fundido (0-1)
uniform float uOpacity;

// Matriz de Bayer 4x4 (dithering ordenado) en forma aritmética: PixiJS
// compila los filtros como GLSL ES 1.0, que no acepta tablas constantes
float bayer2(vec2 a) {
    a = floor(a);
    return fract(a.x * 0.5 + a.y * a.y * 0.75);
}

float bayer(vec2 c) {
    return bayer2(c * 0.5) * 0.25 + bayer2(c);
}

float hash(vec2 p) {
    p = mod(p, 2048.0);
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

// Desenfoque gaussiano vertical (13 muestras) en uv
vec4 blurV(vec2 uv) {
    vec4 sum = vec4(0.0);
    float total = 0.0;
    for (int i = -6; i <= 6; i++) {
        float f = float(i);
        float w = exp(-(f * f) / 13.5);
        vec2 p = clamp(uv + vec2(0.0, f * uSpacing) * uInputSize.zw, uInputClamp.xy, uInputClamp.zw);
        sum += texture(uTexture, p) * w;
        total += w;
    }
    return sum / total;
}

void main(void) {
    // Píxel de pantalla -> mundo -> bloque de pixel art
    highp vec2 screen = vTextureCoord * uInputSize.xy + uOutputFrame.xy;
    highp vec2 cell = floor((screen - uCamera) / uPixel);
    highp vec2 center = (cell + 0.5) * uPixel + uCamera - uOutputFrame.xy;
    vec2 uv = center * uInputSize.zw;

    vec4 sum = blurV(uv);
    if (sum.a < uThreshold) {
        finalColor = vec4(0.0);
        return;
    }

    vec3 base = sum.rgb / max(sum.a, 0.001);
    float dither = bayer(cell) - 0.5;
    float t = uTime;

    // Profundidad en 3 tonos con dithering entre ellos
    float depth = smoothstep(uThreshold, 0.97, sum.a) + dither * 0.22;
    float band = floor(clamp(depth, 0.0, 0.999) * 3.0) * 0.5;
    vec3 col = base * mix(1.12, 0.6, band);

    if (uStyle < 0.5) {
        // AGUA: cáusticas (donde dos ruidos se cruzan)
        float n1 = vnoise(cell * 0.3 + vec2(t * 0.7, t * 0.25));
        float n2 = vnoise(cell * 0.22 - vec2(t * 0.45, t * 0.55) + 17.0);
        float caustic = 1.0 - abs(n1 - n2) * 7.0;
        col += base * 0.4 * step(0.75, caustic + dither * 0.25);
    } else if (uStyle < 1.5) {
        // FUNDIDOS: costra oscura que se desplaza y vetas incandescentes
        float n = vnoise(cell * 0.2 + vec2(t * 0.12, -t * 0.06));
        float crust = step(n + dither * 0.06, 0.42) * uCrust;
        col = mix(col, base * 0.25 + vec3(0.05, 0.02, 0.01), crust);
        float vein = step(abs(n - 0.46), 0.03) * uCrust;
        col = mix(col, vec3(1.0, 0.92, 0.55), vein * 0.85);
        col *= 1.0 + 0.1 * sin(t * 3.0 + cell.x * 0.45 + cell.y * 0.3);
    } else if (uStyle < 2.5) {
        // ÁCIDO: burbujas que suben (cada columna a su ritmo)
        float rise = t * 5.0 + hash(vec2(cell.x, 3.0)) * 64.0;
        float bubble = step(0.975, hash(vec2(cell.x, floor(cell.y + rise))));
        col = mix(col, vec3(0.9, 1.0, 0.7), bubble * 0.85);
        float n = vnoise(cell * 0.28 + vec2(0.0, t * 0.9));
        col *= 0.9 + 0.2 * step(0.62, n + dither * 0.15);
    } else {
        // PETRÓLEO: brillo tornasolado
        float n = vnoise(cell * 0.16 + vec2(t * 0.2, t * 0.08));
        vec3 sheen = 0.5 + 0.5 * cos(6.2831 * (n * 1.6 + vec3(0.0, 0.33, 0.67)));
        col += sheen * 0.38 * step(0.58, n + dither * 0.12);
    }

    // Superficie: la fila que toca el aire, clara; la siguiente, un poco
    vec3 surface = mix(base * 1.35, vec3(1.0), 0.45);
    float up1 = blurV(uv - vec2(0.0, uPixel) * uInputSize.zw).a;
    if (up1 < uThreshold) {
        col = mix(col, surface, 0.7);
    } else {
        float up2 = blurV(uv - vec2(0.0, uPixel * 2.0) * uInputSize.zw).a;
        if (up2 < uThreshold) col = mix(col, surface, 0.28);
    }

    // Paleta acotada
    col = floor(clamp(col, 0.0, 1.0) * 12.0 + 0.5) / 12.0;
    finalColor = vec4(col * uOpacity, uOpacity);
}
`;

// Estilo de cada líquido (por la clave del elemento)
const LIQUID_STYLES = {
    water:        { style: 0, opacity: 0.9 },
    brine:        { style: 0, opacity: 0.9 },
    lava:         { style: 1, crust: 1 },
    molten_iron:  { style: 1, crust: 0.45 },
    molten_glass: { style: 1, crust: 0.2 },
    acid:         { style: 2 },
    oil:          { style: 3 }
};

// Tamaño del pixel art de los líquidos (la mitad de una celda de roca)
const LIQUID_PIXEL = 4;

// Pasadas creadas (líquidos y gases), para cambiar su calidad
const ALL_PASSES = [];
const LIQUID_PASSES = [];

function blurPass(horizontal, spacing) {
    const filter = Filter.from({
        gl: { vertex: vertexShader, fragment: BLUR_FRAG, preferredFragmentPrecision: 'highp' },
        resources: {
            passUniforms: {
                uDir: { value: horizontal ? [1, 0] : [0, 1], type: 'vec2<f32>' },
                uSpacing: { value: spacing, type: 'f32' },
                uThreshold: { value: 0, type: 'f32' },
                uEdge: { value: 0, type: 'f32' },
                uSoftness: { value: 0, type: 'f32' }
            }
        },
        resolution: 'inherit'
    });

    // Margen para que el desenfoque no se corte en los bordes
    filter.padding = Math.ceil(spacing * 7) + 2;
    filter.basePadding = filter.padding;
    filter.baseSpacing = spacing;
    filter.zoomUniforms = filter.resources.passUniforms.uniforms;
    ALL_PASSES.push(filter);
    return filter;
}

function liquidPass(key, spacing, threshold) {
    const s = LIQUID_STYLES[key] ?? { style: 0 };
    const filter = Filter.from({
        gl: { vertex: vertexShader, fragment: LIQUID_FRAG, preferredFragmentPrecision: 'highp' },
        resources: {
            liquidUniforms: {
                uSpacing: { value: spacing, type: 'f32' },
                uThreshold: { value: threshold, type: 'f32' },
                uPixel: { value: LIQUID_PIXEL, type: 'f32' },
                uCamera: { value: new Float32Array([0, 0]), type: 'vec2<f32>' },
                uTime: { value: 0, type: 'f32' },
                uStyle: { value: s.style, type: 'f32' },
                uCrust: { value: s.crust ?? 0, type: 'f32' },
                uOpacity: { value: s.opacity ?? 1, type: 'f32' }
            }
        },
        resolution: 'inherit'
    });

    // Blur + las dos filas de arriba que mira para la superficie
    filter.padding = Math.ceil(spacing * 7) + LIQUID_PIXEL * 2 + 2;
    filter.basePadding = filter.padding;
    filter.baseSpacing = spacing;
    filter.zoomUniforms = filter.resources.liquidUniforms.uniforms;
    ALL_PASSES.push(filter);
    LIQUID_PASSES.push(filter.resources.liquidUniforms.uniforms);
    return filter;
}

// Resolución de los filtros relativa a los píxeles del juego. Bajarla a
// 0.5 hace 4 veces menos trabajo por pasada (lo que más se nota en
// gráficos integrados). uSpacing está en px de pantalla (PixiJS da
// uInputSize en px, no en texels), así que el tamaño del líquido no cambia.
export function setFilterResolution(resolution) {
    for (const filter of ALL_PASSES) filter.resolution = resolution;
}

// Umbral de los metaballs (menú -> Partículas -> cohesión visual)
export function setLiquidThreshold(threshold) {
    for (const u of LIQUID_PASSES) u.uThreshold = threshold;
}

// ZOOM: los filtros trabajan en px de PANTALLA. Con la cámara acercada
// una partícula ocupa más px, así que la separación del desenfoque, el
// tamaño del pixel art y el margen se multiplican por el zoom (si no,
// con zoom 2 el líquido se vería como gotas sueltas).
let filterZoom = 1;

function applyZoom(zoom) {
    filterZoom = zoom;
    for (const filter of ALL_PASSES) {
        const base = filter.baseSpacing;
        const u = filter.zoomUniforms;
        u.uSpacing = base * zoom;
        if (u.uPixel !== undefined) u.uPixel = LIQUID_PIXEL * zoom;
        filter.padding = filter.basePadding * zoom;
    }
}

// Cada frame (render/pipeline.js): tiempo para animar y posición del
// mundo en pantalla, para que el pixelado y las texturas queden pegados
// al mundo y no a la cámara.
export function updateLiquidFrame(time, cameraX, cameraY, zoom = 1) {
    if (zoom !== filterZoom) applyZoom(zoom);
    for (const u of LIQUID_PASSES) {
        u.uTime = time;
        u.uCamera[0] = cameraX;
        u.uCamera[1] = cameraY;
    }
}

// Desenfoque suave en dos pasadas (para los gases)
export function createSoftBlur(spacing = 2.2) {
    return [blurPass(true, spacing), blurPass(false, spacing)];
}

// Recibe los contenedores de cada líquido (con .liquidKey) y les pone
// los filtros. spacing: cuánto se "pegan" las gotas; threshold: más
// alto = gotas más chicas y separadas.
function setupMetaballs(fluidLayers) {
    for (const layer of Object.values(fluidLayers)) {
        layer.filters = [
            blurPass(true, 1.7),
            liquidPass(layer.liquidKey, 1.7, 0.42)
        ];
    }
}

export { setupMetaballs };