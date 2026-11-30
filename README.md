# Cave Explorer — Etapa 1

Prototipo de cuevas procedurales 2D con **JavaScript + HTML + CSS + PixiJS 8**.

## Ejecutar

Requisitos: Node.js 20.19+ o 22.12+.

```bash
npm install
npm run dev
```

Abrir la dirección que indique Vite (normalmente `http://localhost:5173`). No abrir `index.html` directamente: usa imports de npm.

## Controles

- **WASD / flechas:** recorrer el mundo con la cámara.
- **Arrastrar el mouse:** desplazar la cámara.
- **F:** solicitar pantalla completa del navegador (también puedes usar F11).
- **Cambiar seed:** abre `http://localhost:5173/?seed=1234`.

El canvas **ocupa toda la ventana** y se adapta cuando cambias el tamaño.

## Combate: arma, criaturas y sonido

- **Click izquierdo:** cortador de roca. Sale una llama de la punta del arma y dispara bolas de plasma que rompen el terreno donde chocan (con esquirlas y polvo). También lastima un poco a las criaturas.
- **Click derecho:** el arma del astronauta dispara hacia el cursor lo que esté elegido en el panel. **Q / E** cambian de elemento; la **rueda** cambia el caudal.
- **Barra de habilidades (teclas 1 a 0):** 1 Lava, 2 Agua, 3 Granada, 4 Ácido, 5 Frío, 6 Calor, 7 Petróleo, 8 Sal, 9 Hielo, 0 Desintegrar. **Shift + número** guarda en esa tecla lo que esté elegido en el panel (se recuerda en el navegador).
  - Líquidos, polvos y gases salen como un chorro de partículas reales de LiquidFun (reaccionan con todo).
  - Sólidos: proyectil que forma un bloque del material donde choca.
  - Explosión: granada. Calor / Frío: rayos. Borrar: rayo desintegrador.
- **Criaturas** (`src/game/enemies.js`): aparecen sin parar (máximo 5 a la vez), te buscan con A* (`src/game/pathfinding.js`), escupen ácido y muerden. Reaccionan a cada elemento: el agua las moja y empuja, la lava y el fuego las queman, el ácido las corroe, el petróleo las vuelve lentas (y arden el doble), la arena las ciega, la sal les arde, el CO2 las atonta, el hidrógeno las hace flotar y el frío las congela.
- Los líquidos calientes, el fuego y el ácido también te lastiman. Si tu vida llega a 0 **se reinicia la simulación** (terreno, piletas y criaturas).
- **Botiquines** (`src/game/medkits.js`): repartidos por el mapa (uno por región de 3x3 chunks, siempre en el mismo lugar para cada seed). El grande cura 75% y el chico 35%. Con la vida llena no se agarran.
- **Sonido** sintetizado con WebAudio (`src/audio/sound.js`, sin archivos). **N** lo silencia.
- Sprites: `src/assets/sprites/` (recortados de las hojas de `src/assets/raw/` con `tools/recortar-sprites.ps1`).

## Gráficos, rendimiento y menú (Escape)

**Escape** pausa el juego y abre la configuración (se guarda en el navegador):

- **Presets** Bajo / Medio / Alto / Ultra. La primera vez se elige solo según la placa de video: con gráficos **integrados** (Intel UHD/Iris, Radeon Vega de APU) arranca en **Bajo**.
- **Escalado:** el mundo se dibuja a 100 / 77 / 67 / 50 / 33 % de la resolución. **FSR temporal** (estilo FSR 2/3: jitter de Halton + historial re-proyectado con la cámara + recorte por vecindario) reconstruye la resolución completa juntando frames; **FSR 1** escala y afila (CAS/RCAS); también hay "pixel perfecto". FSR 4.1 y DLSS aparecen deshabilitados: usan IA dentro del driver con SDK nativos (DX12/Vulkan) que los navegadores no exponen.
- **Frame generation (FG):** dibuja 1 de cada 2 frames; el otro se genera re-proyectando el anterior con el movimiento de la cámara.
- **RTX (trazado de rayos 2D):** cada luz traza rayos contra la roca (sombras suaves), oclusión ambiental y haces de luz en el aire. Calidad de rayos y resolución de luces ajustables.
- Calidad de líquidos (resolución de los filtros metaballs), desenfoque de gases, cantidad de luces, límite de FPS, densidad de píxeles, contador de FPS.
- **Sonido:** volumen general, efectos y ambiente. **Efectos:** animaciones, hit-stop, temblor de pantalla, viñeta de daño.

Optimizaciones principales (`src/render/pipeline.js`): la iluminación pasó de un canvas 2D con gradientes por CPU a la GPU (todas las luces en un solo draw call, a baja resolución); las partículas usan `ParticleContainer` en lugar de un círculo de `Graphics` por partícula; los filtros de líquidos corren a la resolución interna y solo sobre la caja que ocupan las partículas (`filterArea`; no usar `boundsArea`: en PixiJS 8 corre la zona del filtro dos veces con la cámara y el líquido desaparece).

**Animaciones** (`src/game/vfx.js`): explosiones, chispas del cortador, salpicaduras de ácido, nubes de las criaturas, curación, teletransporte, polvo al aterrizar, fogonazo y llama del propulsor. Salen de la librería [pixelfx](https://github.com/patch-gg/pixelfx) y se regeneran con `node tools/export-vfx.mjs` (recorta cada sprite sheet al tamaño que ocupa el efecto).

## Elementos, temperatura y herramientas

- **Panel de herramientas** (arriba a la derecha): elegí un elemento o herramienta y disparalo con **click derecho** (rueda del mouse = caudal, `T` = ocultar panel).
- **Temperatura real** por partícula y por bloque, con conducción, calor latente y cambios de fase (agua ↔ hielo ↔ vapor, lava → basalto/obsidiana, rocas que se funden, etc.).
- **Reacciones por contacto** basadas en química real (ácido + caliza → CO2, ácido + hierro → hidrógeno, sal + hielo → agua salada, fuego + CO2 → se apaga, hidrógeno + fuego → explosión...).
- Lista completa de reacciones y cómo generarlas: [`REACCIONES.txt`](REACCIONES.txt).
- Para agregar elementos: `src/elements/elements.js`; reacciones: `src/elements/reactions.js`; herramientas: `src/tools/tools.js`. El panel se arma solo.
- Depuración: en la consola del navegador, `game.simulation.stats()` muestra cantidad y temperatura de cada elemento.

## Qué incluye esta etapa

- Generación determinista por coordenadas globales (sin cortes entre chunks).
- Terreno pixelado con piedra, piedra profunda, vetas y cristales.
- Galerías horizontales y chimeneas verticales continuas para explorar.
- Carga y descarga de chunks alrededor de la cámara.
- Cámara de exploración y marcador del origen.

## Pendiente (intencionalmente)

- Personaje, movimiento físico, colisiones y destrucción (etapa 2).
- LiquidFun, líquidos y piscinas (etapa 3).
- Iluminación y sombras (etapa 4).
- Guardado de modificaciones al terreno (etapa 5).

El terreno se regenera al descargar un chunk: todavía no se modifican materiales.

### Archivos importantes

- `src/terrain/config.js`: tamaños y materiales.
- `src/terrain/noise.js`: ruido y hash deterministas.
- `src/terrain/worldGenerator.js`: forma de cuevas y túneles.
- `src/terrain/chunk.js`: datos y textura de cada chunk.
- `src/terrain/terrainManager.js`: carga y descarga según cámara.
- `src/core/camera.js`: movimiento y controles.
- `src/main.js`: configuración PixiJS y ciclo principal.
- `src/elements/`: registro de elementos y reacciones.
- `src/simulation/simulation.js`: temperatura, cambios de fase y reacciones.
- `src/fluids/particles.js`: partículas de LiquidFun (líquidos, polvos y gases).
- `src/tools/tools.js` y `src/ui/toolPanel.js`: herramientas y su panel.
