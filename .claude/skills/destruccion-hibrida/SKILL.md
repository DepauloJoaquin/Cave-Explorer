---
name: destruccion-hibrida
description: Sistema híbrido de destrucción de entornos en tiempo real (Fase 1 shader procedural Perlin+Voronoi con RenderTexture pooling; Fase 2 colapso modular pre-fracturado con grafo de integridad estructural BFS). Usar siempre que se pida implementar, diseñar, depurar u optimizar paredes/muros destructibles, agujeros de bala, impactos, daño de entorno, RenderTextures de daño, shaders de desgaste o perforación, prefabs pre-fracturados, fragmentos con física, derrumbes en cascada o penetración de proyectiles a través de huecos.
---

# Sistema Híbrido de Destrucción en Tiempo Real (Shader Procedural + Modular Pre-fracturado)

## 1. Visión General de la Arquitectura
Sistema de destrucción de entornos en dos fases diseñado para maximizar el realismo visual en tiroteos y el rendimiento (FPS), evitando el cálculo constante de físicas en la CPU y el desbordamiento de memoria VRAM.

* **Fase 1 (Daño Progresivo / Micro-destrucción):** Deformación visual, desgaste y apertura de agujeros localizados en la GPU mediante un Shader procedural basado en **Perlin Noise**, **Voronoi** y una **RenderTexture** dinámica.
* **Fase 2 (Colapso Estructural / Macro-destrucción):** Sustitución de la malla base por un prefab **Modular Pre-fracturado** con físicas activas en la CPU cuando el daño acumulado supera el umbral crítico.

---

## 2. Fase 1: Pipeline de Deformación y Perforación en GPU

### A. Gestión de Memoria (RenderTexture Pooling)
* **Regla estricta:** Nunca asignar una `RenderTexture` única por cada pared del nivel.
* **Implementación:** Crear un gestor central (`DamageTexturePool`) con un número fijo de texturas dinámicas (ej. `20` a `32` texturas de `256x256` o `512x512` píxeles en formato de un solo canal `R8` o `RHalf`).
* **Ciclo de vida:**
  1. Todas las paredes intactas usan un material estático genérico sin `RenderTexture`.
  2. Al recibir el primer impacto, la pared solicita una textura libre del Pool inicializada en gris neutro (`0.5`).
  3. Si el Pool se llena, se recicla la textura de la pared dañada más lejana al jugador o más antigua (pasándola a Fase 2 o reseteándola).

### B. Lógica del Shader (Perlin + Voronoi)
El shader lee el valor del píxel (`damageValue`) de la `RenderTexture` en las coordenadas UV del impacto y aplica dos capas matemáticas:
1. **Hundimiento y Desgaste (Perlin Noise):**
   * Cada instancia de pared recibe una semilla (`_NoiseSeed`) aleatoria en sus coordenadas UV/WorldPos para evitar patrones repetitivos.
   * Valores entre `0.5` (intacto) y `0.15` oscurecen el albedo, aumentan la rugosidad (*Roughness*) y aplican *Parallax Occlusion Mapping (POM)* o *Vertex Displacement* hacia adentro, simulando cráteres de bala y material astillado.
2. **Perforación y Grietas (Voronoi):**
   * Se evalúa una función de ruido celular (Voronoi) modulada por el `damageValue`.
   * Cuando `damageValue <= 0.1` (umbral de ruptura), el shader ejecuta un `clip()` / `discard` (o *Alpha Cutout*) siguiendo los bordes de las celdas de Voronoi. Esto crea agujeros irregulares y orgánicos a través de los cuales se ve el otro lado, evitando bordes circulares artificiales.

### C. Sincronización de Colisiones (Balas vs. Jugador)
* **Para jugadores:** El `Collider` sólido de la pared permanece intacto durante toda la Fase 1 (los agujeros son solo mirillas/troneras). No se recalculan mallas de colisión en tiempo real.
* **Para proyectiles (Raycast):** Cuando un disparo impacta el `Collider` de la pared:
  1. Se obtiene la coordenada UV del impacto (`RaycastHit.textureCoord`).
  2. Se lee el valor del píxel en la textura de daño (manteniendo un espejo ligero en CPU o usando *AsyncGPUReadback*).
  3. **Si `pixelValue <= 0.1`:** El proyectil ignora el impacto, atraviesa el hueco y lanza un nuevo Raycast desde el punto de salida con daño reducido.
  4. **Si `pixelValue > 0.1`:** Se pinta un gradiente oscuro en la `RenderTexture` en esa UV y se instancia una ráfaga de **Mesh Particles** (escombros 3D ligeros con gravedad y colisión simple contra el suelo) proyectadas hacia afuera según la normal del impacto.

---

## 3. Fase 2: Colapso Modular y Pre-fractura

### A. Arquitectura Modular
* El escenario se construye con módulos estandarizados (ej. muros de `2x2m` o `4x4m`, columnas, marcos) que comparten en memoria un reducido set de mallas pre-fracturadas (generadas previamente mediante fracturación Voronoi 3D con caras internas mapeadas).

### B. Transición de Fase (Trigger de Ruptura)
* Cada módulo tiene un contador lógico simple en CPU (`currentHealth`, ej. `100.0f`).
* Las balas restan poco daño (`2` a `5` pts), permitiendo mucho desgaste visual en Fase 1. Los explosivos restan daño masivo (`80` a `100` pts).
* **Al llegar a `currentHealth <= 0`:**
  1. Se devuelve la `RenderTexture` al `DamageTexturePool`.
  2. Se desactiva/destruye la malla simple y su `Collider`.
  3. Se instancia el prefab pre-fracturado exactamente en la misma posición y rotación.
  4. Se aplica una fuerza explosiva (`AddExplosionForce`) desde el punto del último impacto a los fragmentos dentro del radio, dejando el paso libre para jugadores y vehículos.
  5. Los fragmentos caídos desactivan sus físicas (`isKinematic = true`) tras `3-5 segundos` en reposo o se eliminan gradualmente para liberar CPU.

### C. Integridad Estructural y Derrumbes (Grafo de Conectividad)
Para simular derrumbes realistas sin calcular físicas de ingeniería en tiempo real, el escenario funciona como un grafo de nodos interconectados:
* **Regla de Fase:** Un módulo en **Fase 1** (con agujeros de shader) se considera estructuralmente sólido. El cálculo de estabilidad **solo se ejecuta cuando un módulo pasa a Fase 2** (vida `<= 0`).
* **Inicialización (Start):**
  * Los módulos en contacto con el terreno base se marcan como anclas (`isAnchor = true`).
  * Cada módulo registra en una lista (`connectedNeighbors`) a sus módulos adyacentes (arriba, abajo, izquierda, derecha).
* **Algoritmo de Colapso (BFS / Flood Fill):**
  1. Cuando un módulo entra en Fase 2, se elimina de las listas `connectedNeighbors` de sus vecinos.
  2. Los vecinos superiores y laterales que perdieron conexión ejecutan una búsqueda en anchura (*Breadth-First Search*) para verificar si aún existe una ruta continua hasta algún nodo con `isAnchor == true`.
  3. **Sin ruta a cimientos:** Si un grupo de módulos queda aislado en el aire, todos reciben la orden de transicionar a **Fase 2 en cascada** (aplicando un pequeño retardo escalonado de `0.05s` a `0.15s` según la altura para simular un desplome natural por gravedad).
  4. **Con ruta alternativa:** Si el módulo sigue conectado a través de otro pilar o muro lateral, permanece en pie, pero su `currentHealth` máxima puede reducirse proporcionalmente a los soportes perdidos.

---

## 4. Directrices para la Generación de Código
Al implementar cualquier parte de este sistema, respeta siempre estas reglas:
1. **Desacoplamiento:** Separa claramente la lógica de cálculo de daño/salud (CPU), el gestor de texturas (`Pool`) y el código del `Shader`.
2. **Optimización:** Prohibido usar `MeshCollider` convexos/dinámicos recalculados en tiempo real durante la Fase 1. Prohibido usar `Texture2D.Apply()` síncrono en texturas de alta resolución cada frame.
3. **Claridad:** Indica explícitamente qué motor gráfico estás asumiendo (Unity, Unreal Engine o Godot) antes de escribir shaders o scripts de física. Si el proyecto ya usa un motor, detéctalo revisando el repositorio antes de preguntar.
