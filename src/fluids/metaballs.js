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
const THRESHOLD_FRAG = blurFragment(true);

// Cuánto se difuminan los bordes de los líquidos (0.35 = 35%)
export const LIQUID_SOFTNESS = 0.35;

function makePass({ horizontal, spacing, threshold = 0, edge = 0.05, softness = 0 }) {
    const filter = Filter.from({
        gl: {
            vertex: vertexShader,
            fragment: threshold > 0 ? THRESHOLD_FRAG : BLUR_FRAG
        },
        resources: {
            passUniforms: {
                uDir: { value: horizontal ? [1, 0] : [0, 1], type: 'vec2<f32>' },
                uSpacing: { value: spacing, type: 'f32' },
                uThreshold: { value: threshold, type: 'f32' },
                uEdge: { value: edge, type: 'f32' },
                uSoftness: { value: softness, type: 'f32' }
            }
        },
        // Misma resolución que la escena (setFilterResolution la ajusta
        // según la calidad elegida en el menú)
        resolution: 'inherit'
    });

    // Margen para que el desenfoque no se corte en los bordes
    filter.padding = Math.ceil(spacing * 7) + 2;
    ALL_PASSES.push({ filter, spacing });
    return filter;
}

// Todas las pasadas creadas (líquidos y gases), para cambiar su calidad
const ALL_PASSES = [];

// Resolución de los filtros relativa a los píxeles del juego (1 = un
// texel por píxel). Bajarla a 0.5 hace 4 veces menos trabajo por pasada:
// es lo que más se nota en gráficos integrados. La separación entre
// muestras se escala igual, así el líquido se ve del mismo tamaño.
export function setFilterResolution(resolution) {
    for (const { filter, spacing } of ALL_PASSES) {
        filter.resolution = resolution;
        filter.resources.passUniforms.uniforms.uSpacing = spacing * resolution;
    }
}

// Desenfoque suave en dos pasadas (para los gases)
export function createSoftBlur(spacing = 2.2) {
    return [
        makePass({ horizontal: true, spacing }),
        makePass({ horizontal: false, spacing })
    ];
}

// Recibe una lista (o un objeto) de Graphics y les pone los filtros
function setupMetaballs(fluidGraphics) {
    for (const graphics of Object.values(fluidGraphics)) {
        // spacing: cuánto se "pegan" las gotas entre sí.
        // threshold: más alto = gotas más chicas y separadas.
        graphics.filters = [
            makePass({ horizontal: true, spacing: 1.7 }),
            makePass({ horizontal: false, spacing: 1.7, threshold: 0.42, edge: 0.06, softness: LIQUID_SOFTNESS })
        ];
    }
}

export { setupMetaballs };
