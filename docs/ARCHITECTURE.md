# Arquitectura de Cave Explorer

## 1. Introducción

Cave Explorer es un videojuego 2D de exploración de cuevas procedurales que combina generación dinámica de terreno, simulación física de partículas, interacciones entre materiales, simulación térmica, combate e iluminación dinámica.

El proyecto utiliza una arquitectura modular orientada a separar la simulación, la representación gráfica, la configuración, el audio y la interfaz de usuario.

Esta separación busca facilitar el mantenimiento, la incorporación de funcionalidades y la optimización independiente de los diferentes subsistemas.

## 2. Tecnologías utilizadas

| Tecnología | Responsabilidad |
|---|---|
| JavaScript | Lógica, arquitectura y sistemas del videojuego |
| PixiJS | Representación gráfica 2D |
| LiquidFun | Simulación física de partículas |
| WebAssembly | Ejecución de la simulación física |
| WebGL | Procesamiento gráfico mediante GPU |
| HTML5 | Estructura de la interfaz |
| CSS3 | Presentación visual y diseño adaptable |
| Web Audio API | Audio del videojuego |
| Vite | Entorno de desarrollo y compilación |
| LocalStorage | Persistencia de preferencias |
| Git | Control de versiones |
| FFmpeg | Procesamiento de recursos multimedia |

## 3. Arquitectura general

```mermaid
flowchart TD
    A[Application Entry Point] --> B[Application State]
    A --> C[Main Menu Controller]
    A --> D[Settings System]
    A --> E[Internationalization]
    A --> F[Menu Audio]
    A --> G[Menu Background]

    C --> H[Main Menu View]
    C --> I[Lazy Game Runtime]

    I --> J[Physics]
    I --> K[Terrain]
    I --> L[Simulation]
    I --> M[Rendering]
    I --> N[Gameplay]
    I --> O[Game Audio]
    I --> P[Gameplay UI]

    D --> Q[Settings View]
    D --> R[LocalStorage]

    P --> S[HUD]
    P --> T[Hotbar]
    P --> U[Tool Panel]
    P --> V[Pause Menu]

    V --> D
```

La aplicación distingue dos contextos principales:

- Menú principal: navegación, configuración, internacionalización y presentación multimedia.
- Gameplay: inicialización del motor, simulación, renderizado e interacción del jugador.

El motor se inicializa únicamente cuando el usuario decide comenzar una partida.

## 4. Organización de módulos

```text
src/
├── main.js
├── gameRuntime.js
├── core/
├── terrain/
├── physics/
├── fluids/
├── simulation/
├── elements/
├── player/
├── game/
├── render/
├── tools/
├── audio/
├── i18n/
├── ui/
├── styles/
├── debug/
└── assets/
```

### Responsabilidades

| Módulo | Responsabilidad |
|---|---|
| core | Configuración, estados y cámara |
| terrain | Generación y administración del terreno procedural |
| physics | Inicialización del mundo físico |
| fluids | Simulación y representación de partículas |
| simulation | Temperatura, cambios de fase y reacciones |
| elements | Definiciones y propiedades de materiales |
| player | Comportamiento y estado del jugador |
| game | Armas, enemigos, efectos y entidades |
| render | Pipeline gráfico e iluminación |
| tools | Definición de herramientas y habilidades |
| audio | Música, ambiente y efectos sonoros |
| i18n | Internacionalización |
| ui | Componentes y controladores de interfaz |
| styles | Presentación visual |
| debug | Benchmark y herramientas de diagnóstico |
| assets | Recursos gráficos y multimedia |

## 5. Inicialización de la aplicación

La aplicación utiliza dos puntos de entrada diferenciados.

### main.js

Responsable de inicializar:

- Preferencias persistentes.
- Sistema de internacionalización.
- Traducción del DOM.
- Menú principal.
- Configuración compartida.
- Audio del menú.
- Fondo multimedia.
- Modo cinematográfico.

### gameRuntime.js

Responsable de inicializar:

- PixiJS.
- LiquidFun.
- Terreno procedural.
- Simulación de elementos.
- Jugador.
- Cámara.
- Entidades.
- Pipeline de renderizado.
- Interfaz del gameplay.
- Bucle de actualización.
- Benchmark.

### Lazy Loading

La inicialización del gameplay se realiza mediante una importación dinámica.

```javascript
await import('./gameRuntime.js');
```

Esta estrategia evita inicializar la simulación completa durante la navegación por el menú principal.

## 6. Máquina de estados

Archivo:

```text
src/core/appState.js
```

Estados:

- BOOT
- MAIN_MENU
- LOADING
- PLAYING
- PAUSED
- ERROR

```mermaid
stateDiagram-v2
    [*] --> BOOT

    BOOT --> MAIN_MENU
    BOOT --> ERROR

    MAIN_MENU --> LOADING

    LOADING --> PLAYING
    LOADING --> MAIN_MENU
    LOADING --> ERROR

    PLAYING --> PAUSED
    PLAYING --> MAIN_MENU
    PLAYING --> ERROR

    PAUSED --> PLAYING
    PAUSED --> MAIN_MENU

    ERROR --> MAIN_MENU
```

La máquina valida las transiciones permitidas y notifica los cambios mediante el patrón Observer.

API pública:

```javascript
getAppState()
isAppState(state)
canTransitionTo(state)
setAppState(state)
onAppStateChange(listener)
```

Los componentes pueden reaccionar a cambios del estado sin mantener dependencias directas entre ellos.

Actualmente, el regreso efectivo desde una partida al menú principal utiliza una recarga controlada de la aplicación.

## 7. Sistema de configuración

### Estructura

```text
src/core/
└── settings.js

src/ui/settings/
├── settingsSchema.js
├── SettingsView.js
├── SettingsController.js
├── SettingsControlFactory.js
└── LocalizedTextRegistry.js
```

### Settings

Administra los valores predeterminados, preferencias actuales, presets gráficos, persistencia y notificaciones de cambios.

### SettingsSchema

Define declarativamente las categorías, grupos, controles, opciones y referencias de traducción.

### SettingsView

Construye y actualiza la representación visual de las configuraciones.

### SettingsController

Coordina las acciones de configuración y sincroniza la vista con el estado de las preferencias.

### SettingsControlFactory

Centraliza la creación de selectores, interruptores y sliders.

### LocalizedTextRegistry

Registra elementos visuales que deben actualizarse cuando cambia el idioma.

### Flujo de actualización

```mermaid
flowchart LR
    A[Interacción del usuario] --> B[Control]
    B --> C[updateSettings]
    C --> D[Settings]
    D --> E[LocalStorage]
    D --> F[Observers]
    F --> G[Settings View]
    F --> H[Game Runtime]
    F --> I[Menu Audio]
    F --> J[Background Controller]
```

### Categorías disponibles

- General.
- Gráficos.
- Cámara.
- Partículas.
- Sonido.
- Efectos.
- Controles.

El menú principal y el menú de pausa utilizan la misma infraestructura de configuración.

## 8. Internacionalización

```text
src/i18n/
├── i18n.js
├── domTranslator.js
├── toolLocalization.js
└── locales/
    ├── es.js
    ├── en.js
    └── settings/
        ├── es.js
        └── en.js
```

El sistema permite cambiar dinámicamente entre español e inglés.

Características:

- Diccionarios independientes.
- Resolución de claves anidadas.
- Interpolación de parámetros.
- Idioma alternativo de respaldo.
- Persistencia del idioma.
- Observadores de cambio.
- Traducción de texto y atributos del DOM.
- Actualización dinámica de componentes.
- Traducciones independientes de la lógica de simulación.

```mermaid
flowchart TD
    A[Language Preference] --> B[I18n]
    C[Spanish Dictionary] --> B
    D[English Dictionary] --> B

    B --> E[DOM Translator]
    B --> F[Settings View]
    B --> G[Pause Menu]
    B --> H[HUD Translator]
    B --> I[Hotbar]
    B --> J[Tool Panel]
```

Los identificadores internos de herramientas y materiales permanecen independientes de su representación textual.

La traducción del catálogo completo de elementos y descripciones continúa en desarrollo.

## 9. Sistema de audio

El audio se divide en dos contextos.

### Audio del gameplay

```text
src/audio/sound.js
```

Responsable de música dinámica, efectos, sonidos ambientales, posicionamiento y mezcla del gameplay.

### Audio del menú

```text
src/audio/menu/
├── MenuMusicPlayer.js
├── MenuSfxPlayer.js
└── MenuAudioController.js
```

**MenuMusicPlayer:** reproducción, volumen, transiciones y ciclo de vida de la música.

**MenuSfxPlayer:** reproducción de efectos sonoros de interfaz y administración de voces simultáneas.

**MenuAudioController:** coordinación de preferencias, eventos, reproducción y transiciones entre contextos.

Esta separación permite administrar independientemente el audio del menú y la partida.

## 10. Sistema de fondos multimedia

```text
src/ui/menu/background/
├── BackgroundStrategy.js
├── StaticBackground.js
├── VideoBackground.js
└── MenuBackgroundController.js
```

Se utiliza el patrón Strategy para intercambiar diferentes implementaciones de fondo.

```mermaid
classDiagram
    class BackgroundStrategy {
        +mount(container)
        +show()
        +hide()
        +destroy()
    }

    class StaticBackground

    class VideoBackground

    class MenuBackgroundController {
        +init()
        +activate()
        +deactivate()
        +refresh()
        +destroy()
    }

    BackgroundStrategy <|-- StaticBackground
    BackgroundStrategy <|-- VideoBackground

    MenuBackgroundController --> BackgroundStrategy
```

Estrategias disponibles:

- Imagen estática.
- Video animado.

Modos de configuración:

- Automático.
- Animado.
- Estático.

El controlador observa las preferencias, los estados de aplicación y la configuración de movimiento reducido del sistema.

El video se libera al comenzar la carga del gameplay.

## 11. Generación procedural de terreno

El sistema de terreno organiza el mundo mediante chunks.

Archivos relevantes:

```text
src/terrain/config.js
src/terrain/noise.js
src/terrain/worldGenerator.js
src/terrain/poolGeometry.js
src/terrain/chunk.js
src/terrain/terrainManager.js
src/terrain/terrainPhysics.js
```

Responsabilidades:

- Generación determinista mediante semillas.
- Distribución de materiales.
- Administración de chunks.
- Carga y descarga de regiones.
- Modificación del terreno.
- Actualización de texturas.
- Generación de geometría de colisión.
- Generación de depósitos y cavidades.

Esta organización permite trabajar sobre regiones relevantes del mundo en lugar de mantener toda la extensión procedural activa simultáneamente.

## 12. Física y simulación

La física utiliza LiquidFun mediante WebAssembly.

El sistema ejecuta pasos físicos fijos de 1/60 segundos, independientemente de la frecuencia de renderizado.

La simulación térmica y las reacciones se coordinan a una frecuencia objetivo inferior a la física.

```mermaid
flowchart TD
    A[Frame] --> B[Acumulador de tiempo]
    B --> C[Pasos físicos fijos]
    C --> D[Colisiones del terreno]
    D --> E[Fuerzas de gases]
    E --> F[LiquidFun]
    F --> G[Temperatura y reacciones]
    G --> H[Actualización de escena]
    H --> I[Renderizado]
```

### Optimizaciones implementadas

- Spatial Hashing para reducir comparaciones en la detección de interacciones.
- Procesamiento térmico organizado por chunks.
- Streaming de partículas.
- Limitación de pasos físicos por frame.
- Interpolación visual de partículas.
- Regulación dinámica de iteraciones físicas.
- Actualización localizada de colisiones.
- Culling de regiones no visibles.
- Separación entre frecuencia física y frecuencia de renderizado.

Estas optimizaciones buscan disminuir el trabajo innecesario y mejorar la estabilidad del tiempo de frame.

## 13. Pipeline de renderizado

El pipeline gráfico administra la representación de la escena y sus efectos.

Incluye:

- Renderizado del terreno.
- Representación de partículas.
- Metaballs para líquidos.
- Sprites y animaciones.
- Iluminación dinámica.
- Sombras y trazado de rayos 2D.
- Efectos de materiales.
- Escalado de resolución.
- Generación de fotogramas.

La calidad gráfica puede modificarse mediante el sistema de preferencias.

## 14. Interfaz del gameplay

```text
src/ui/
├── pauseMenu.js
├── hotbar.js
├── toolPanel.js
├── hudTranslator.js
└── CinematicModeController.js
```

### HUD

Representa información de vida, coordenadas, criaturas, bajas, rendimiento y estado de la partida.

### Hotbar

Administra diez ranuras de habilidades configurables y persistentes.

### ToolPanel

Genera dinámicamente las herramientas disponibles a partir de su catálogo.

### HudTranslator

Actualiza los textos dinámicos del HUD cuando cambian sus valores o el idioma.

### PauseMenu

Controla la pausa, configuración, reinicio y regreso al menú principal.

### CinematicModeController

Permite ocultar la interfaz HTML mediante F8.

La ocultación de elementos gráficos dibujados directamente en PixiJS permanece pendiente.

## 15. Benchmark y diagnóstico

Archivos principales:

```text
src/debug/benchmark.js
src/debug/gridOverlay.js
```

El benchmark permite observar el comportamiento de diferentes subsistemas del videojuego.

Métricas disponibles incluyen:

- FPS.
- Tiempo de frame.
- Tiempo de procesamiento por subsistema.
- Cantidad de partículas.
- Cantidad de chunks.
- Carga física.
- Celdas térmicas.
- Entidades.
- Luces.
- Resolución interna.

El sistema facilita identificar cuellos de botella y evaluar el impacto de optimizaciones.

## 16. Patrones de diseño

| Patrón o técnica | Aplicación |
|---|---|
| Observer | Configuración, idioma y estados |
| Strategy | Fondos multimedia |
| Factory | Controles de configuración |
| State Machine | Estados de aplicación |
| View/Controller | Navegación y configuración |
| Dependency Injection | Constructores y callbacks |
| Event Delegation | Eventos de interfaz |
| Lazy Loading | Inicialización del gameplay |
| Declarative Configuration | Esquemas de preferencias |

Los patrones se incorporan para resolver responsabilidades concretas, evitando dependencias innecesarias.

## 17. Principios de arquitectura

### Single Responsibility Principle

Los componentes poseen responsabilidades diferenciadas.

### Open/Closed Principle

Los esquemas de configuración y estrategias de fondo permiten incorporar funcionalidades con modificaciones localizadas.

### Separation of Concerns

La simulación se mantiene diferenciada de la representación y la navegación.

### Low Coupling

Los observadores, callbacks e interfaces de comunicación reducen dependencias directas entre componentes.

### High Cohesion

Las funcionalidades relacionadas se organizan dentro de módulos específicos.

## 18. Ciclo de vida y deuda técnica

El motor del gameplay conserva actualmente varios recursos y objetos compartidos a nivel de módulo.

El regreso al menú utiliza una recarga completa de página para descartar el entorno de ejecución de la partida anterior.

Una futura refactorización deberá incorporar un ciclo de vida explícito del motor y gestionar:

- Bucle de actualización.
- Temporizadores.
- MessageChannel.
- Eventos globales.
- Suscripciones.
- Recursos de PixiJS.
- Recursos de LiquidFun.
- Audio.
- Entidades y managers.
- Recursos de simulación.

La implementación actual prioriza la estabilidad y compatibilidad con el motor existente.

## 19. Trabajo pendiente

- Completar internacionalización del catálogo de herramientas.
- Completar el modo cinematográfico.
- Incorporar recursos multimedia definitivos.
- Verificar licencias de distribución.
- Eliminar archivos duplicados.
- Revisar consumo de memoria y rendimiento.
- Completar pruebas de integración.
- Implementar eventualmente un ciclo de vida completo del motor.

## 20. Conclusión

Cave Explorer combina simulación física, generación procedural, procesamiento gráfico y una arquitectura modular de aplicación.

La evolución del proyecto busca preservar sus sistemas originales mientras mejora la mantenibilidad, extensibilidad, experiencia de usuario y organización de responsabilidades.