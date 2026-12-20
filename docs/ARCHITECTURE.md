# Cave Explorer — Software Architecture

## 1. Introduction

Cave Explorer is a 2D physics sandbox that combines procedural cave exploration, particle simulation, material interactions, thermal simulation, combat, and dynamic lighting.

Rather than imposing a mandatory victory condition, the game encourages exploration, experimentation, and survival.

The project uses a modular architecture designed to separate simulation, rendering, application state, configuration, audio, and user interfaces.

This separation supports maintainability, extensibility, and independent subsystem optimization while preserving the existing game engine.

## 2. Technology Stack

| Technology | Responsibility |
|---|---|
| JavaScript | Game logic, software architecture, and gameplay systems |
| PixiJS | 2D rendering |
| LiquidFun | Particle physics simulation |
| WebAssembly | Physics engine execution |
| WebGL | GPU-accelerated graphics |
| HTML5 | User interface structure |
| CSS3 | Visual presentation and responsive layouts |
| Web Audio API | Gameplay audio and sound mixing |
| HTML Media API | Menu music, sound effects, and video |
| Vite | Development environment and production builds |
| localStorage | Persistent user preferences |
| Git | Version control |
| FFmpeg | Multimedia asset processing |
| MediaRecorder API | Gameplay recording |
| Canvas API | Screenshot generation and multimedia capture |

## 3. High-Level Architecture

```mermaid
flowchart TD
    A["main.js - Composition Root"] --> B[Application State]
    A --> C[Main Menu Controller]
    A --> D[Settings System]
    A --> E[Internationalization]
    A --> F[Menu Audio]
    A --> G[Menu Background]
    A --> H[Loading View]
    A --> T[Tutorial View]

    C --> V[Main Menu View]
    C -->|Play Callback| I[Lazy Game Runtime]

    H -. Observes .-> LP[Loading Progress]
    I --> LP

    I --> J[Physics]
    I --> K[Terrain]
    I --> L[Simulation]
    I --> M[Rendering]
    I --> N[Gameplay]
    I --> O[Game Audio]
    I --> P[Gameplay UI]

    D --> Q[Settings View and Controller]
    D --> R[localStorage]

    P --> S[HUD]
    P --> U[Hotbar]
    P --> W[Inventory]
    P --> X[Pause Menu]

    U --> TC[Tool Controller]
    W --> TC
    TC --> N

    X --> Q
```

The application distinguishes two primary execution contexts:

### Main Menu Context

- Application navigation.
- User preferences.
- Internationalization.
- Multimedia presentation.
- Menu music and sound effects.
- Game startup orchestration.

### Gameplay Context

- Physics simulation.
- Procedural terrain generation.
- Material interactions.
- Thermal simulation.
- Rendering.
- Player interaction.
- Enemy behavior.
- Gameplay audio.
- Performance diagnostics.

Loading and onboarding provide transitional contexts between the main menu and gameplay.

The complete gameplay runtime is initialized only when the player starts a session.

The architecture diagram represents logical responsibilities and relationships rather than an exhaustive JavaScript import graph.

## 4. Module Organization

```text
src/
├── main.js
├── gameRuntime.js
├── core/
│   ├── appState.js
│   ├── settings.js
│   └── loading/
│       └── LoadingProgress.js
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
│   ├── menu/
│   ├── settings/
│   ├── loading/
│   ├── tutorial/
│   └── ...
├── styles/
├── debug/
└── assets/
```

This structure represents the main architectural modules rather than the complete repository tree.

### Module Responsibilities

| Module | Responsibility |
|---|---|
| core | Application state, preferences, camera, and loading instrumentation |
| terrain | Procedural terrain generation and chunk management |
| physics | Physics world initialization |
| fluids | Particle simulation and representation |
| simulation | Thermal simulation, phase transitions, and material reactions |
| elements | Material definitions and physical properties |
| player | Player behavior and state |
| game | Weapons, enemies, effects, and entities |
| render | Rendering pipeline, lighting, and graphical effects |
| tools | Tool definitions and state management |
| audio | Music, ambience, and sound effects |
| i18n | Internationalization services and dictionaries |
| ui | Interface components, views, and controllers |
| styles | Modular visual presentation |
| debug | Benchmarking and diagnostic tools |
| assets | Graphical, audio, and multimedia resources |

## 5. Application Initialization

### 5.1 Composition Root

**File:** `src/main.js`

The application entry point acts as a composition root responsible for initializing and connecting the main application services.

Responsibilities:

- Initialize persistent preferences.
- Initialize internationalization.
- Initialize DOM translation.
- Configure the main menu.
- Initialize shared settings.
- Configure menu audio.
- Initialize multimedia backgrounds.
- Configure cinematic mode.
- Initialize the loading interface.
- Initialize the tutorial interface.
- Coordinate the transition to gameplay.

The composition root does not directly execute the physics simulation or gameplay update loop.

### 5.2 Gameplay Runtime

**File:** `src/gameRuntime.js`

The gameplay runtime initializes:

- PixiJS application.
- LiquidFun physics world.
- Procedural terrain.
- Particle simulation.
- Thermal simulation.
- Player systems.
- Camera systems.
- Entities and enemies.
- Rendering pipeline.
- Gameplay audio.
- Gameplay interface.
- Update loop.
- Benchmarking systems.

### 5.3 Lazy Loading

The gameplay runtime is initialized through a dynamic JavaScript import.

```javascript
await import('./gameRuntime.js');
```

This strategy prevents the complete simulation from running while the player navigates the main menu.

Benefits:

- Deferred engine initialization.
- Reduced unnecessary processing in the main menu.
- Separation between application navigation and gameplay execution.
- Independent presentation and simulation contexts.

Lazy loading defers initialization costs but does not necessarily reduce the total amount of resources downloaded.

### 5.4 Startup Sequence

```mermaid
sequenceDiagram
    actor Player
    participant Menu as MainMenuController
    participant App as Application
    participant Loading as LoadingView
    participant Runtime as GameRuntime
    participant Guide as TutorialView

    Player->>Menu: Select Play
    Menu->>App: Enter LOADING
    App->>Loading: Show loading screen
    App->>App: Pause menu video
    App->>App: Fade out menu audio
    App->>Runtime: Dynamic import

    Runtime-->>Loading: Report initialization milestones
    Runtime-->>App: Initialization completed

    App->>Runtime: Attempt audio activation
    App->>Loading: Hide loading screen

    opt Tutorial enabled
        App->>Guide: Enter TUTORIAL
        Guide->>Player: Display onboarding guide
        Player->>Guide: Continue
        Guide-->>App: Save tutorial preference
    end

    App-->>Menu: Startup completed
    Menu->>App: Enter PLAYING
```

Initialization errors are handled through the application state system.

The application attempts to restore the menu presentation when startup fails.

Complete rollback of partially initialized engine resources remains a future improvement.

## 6. Application State Machine

**File:** `src/core/appState.js`

The application uses a finite state machine to coordinate navigation, gameplay execution, and interface interaction.

### Available States

| State | Responsibility |
|---|---|
| BOOT | Initial application setup |
| MAIN_MENU | Main menu navigation |
| LOADING | Gameplay runtime initialization |
| TUTORIAL | Initial onboarding guide |
| PLAYING | Active gameplay |
| PAUSED | Pause menu and configuration |
| INVENTORY | Inventory interaction |
| ERROR | Application failure handling |

### State Transitions

```mermaid
stateDiagram-v2
    [*] --> BOOT

    BOOT --> MAIN_MENU
    BOOT --> ERROR

    MAIN_MENU --> LOADING

    LOADING --> TUTORIAL
    LOADING --> PLAYING
    LOADING --> MAIN_MENU
    LOADING --> ERROR

    TUTORIAL --> PLAYING
    TUTORIAL --> ERROR

    PLAYING --> PAUSED
    PAUSED --> PLAYING

    PLAYING --> INVENTORY
    INVENTORY --> PLAYING

    PLAYING --> MAIN_MENU
    PAUSED --> MAIN_MENU
    INVENTORY --> MAIN_MENU

    PLAYING --> ERROR
    INVENTORY --> ERROR

    ERROR --> MAIN_MENU
```

The state machine validates permitted transitions and notifies subscribers through the Observer pattern.

### Public API

```javascript
getAppState()
isAppState(state)
canTransitionTo(state)
setAppState(state)
onAppStateChange(listener)
```

### Responsibilities

- Validate application transitions.
- Notify interested components.
- Coordinate interface visibility.
- Restrict gameplay input.
- Coordinate simulation suspension and resumption.
- Prevent conflicting navigation contexts.

Components can react to application state changes without maintaining direct references to each other.

Returning to the main menu from an active gameplay session currently uses a controlled page reload.

State transitions alone do not provide complete engine teardown.

## 7. Shared Settings System

### Module Structure

```text
src/core/
└── settings.js

src/ui/settings/
├── settingsSchema.js
├── SettingsView.js
├── SettingsController.js
├── SettingsControlFactory.js
├── LocalizedTextRegistry.js
└── LanguageSettingsView.js
```

### Component Responsibilities

| Component | Responsibility |
|---|---|
| Settings | Defaults, preferences, graphics presets, persistence, and notifications |
| SettingsSchema | Declarative configuration definitions |
| SettingsView | Construction and updates of the settings interface |
| SettingsController | Coordination of user interactions and preferences |
| SettingsControlFactory | Creation of reusable interface controls |
| LocalizedTextRegistry | Registration of dynamically translated text |
| LanguageSettingsView | Language selection interface |

### Configuration Flow

```mermaid
flowchart LR
    A[User Interaction] --> B[Settings Control]
    B --> C[updateSettings]
    C --> D[Settings State]

    D --> E[localStorage]
    D --> F[Observers]

    F --> G[Settings View]
    F --> H[Game Runtime]
    F --> I[Menu Audio]
    F --> J[Background Controller]
```

### Available Configuration Categories

- General.
- Graphics.
- Camera.
- Particles.
- Audio.
- Effects.
- Controls.
- Language.

The main menu and pause menu reuse the same settings infrastructure.

### Persistent Preferences

The settings system stores user preferences through localStorage.

Persistent preferences include:

- Graphics settings.
- Audio volumes.
- Audio activation options.
- Background presentation mode.
- Selected language.
- Tutorial visibility.
- Other supported application preferences.

The tutorial visibility preference is represented by:

```javascript
showTutorial: true
```

The settings system is not responsible for persistent world progression or save-game management.

## 8. Internationalization

### Module Structure

```text
src/i18n/
├── i18n.js
├── domTranslator.js
├── toolLocalization.js
└── locales/
    ├── es.js
    ├── en.js
    ├── settings/
    ├── enemies/
    ├── onboarding/
    └── ...
```

The internationalization system supports dynamic switching between Spanish and English without requiring a page reload.

### Features

- Independent translation dictionaries.
- Nested translation keys.
- Parameter interpolation.
- Fallback language support.
- Persistent language selection.
- Language change observers.
- DOM text and attribute translation.
- Dynamic component updates.
- Separation between internal identifiers and displayed text.

### Architecture

```mermaid
flowchart TD
    A[Language Preference] --> B[I18n Service]

    C[Spanish Dictionary] --> B
    D[English Dictionary] --> B

    B --> E[DOM Translator]
    B --> F[Settings View]
    B --> G[Pause Menu]
    B --> H[HUD Translator]
    B --> I[Hotbar]
    B --> J[Inventory]
    B --> K[Loading View]
    B --> L[Tutorial View]
    B --> M[Enemy Status Messages]
```

### Localized Systems

The localization infrastructure covers:

- Main menu.
- Settings.
- Pause menu.
- Gameplay HUD.
- Tools and abilities.
- Inventory.
- Enemy status effects.
- Enemy interaction messages.
- Loading screen.
- Tutorial.
- Credits.

Internal identifiers remain independent of their translated representation.

Enemy status messages are translated when generated rather than repeatedly resolving their translation during every simulation frame.

Complete localization coverage remains subject to final validation.

## 9. Audio Architecture

The audio architecture is divided into two independent execution contexts.

### 9.1 Gameplay Audio

**File:** `src/audio/sound.js`

The gameplay sound system manages:

- Dynamic exploration music.
- Combat music.
- Environmental audio.
- Gameplay sound effects.
- Spatial audio.
- Distance-based attenuation.
- Stereo positioning.
- Reverberation.
- Audio mixing.
- Voice limits.
- Sound cooldowns.
- Background audio preferences.

The gameplay audio system uses the Web Audio API.

### Audio Buses

```mermaid
flowchart TD
    A[Gameplay Effects] --> E[SFX Bus]
    B[Environmental Audio] --> F[Ambient Bus]
    C[Interface Audio] --> G[UI Bus]
    D[Dynamic Music] --> H[Music Bus]

    E --> I[Master Bus]
    F --> I
    G --> I
    H --> J[Music Filter]
    J --> I

    I --> K[Compressor]
    K --> L[Audio Output]
```

Separate audio buses allow independent volume control and context-specific behavior during gameplay and pause states.

### Audio Performance Optimizations

- Maximum simultaneous voice limits.
- Sound prioritization.
- Per-sound cooldowns.
- Incremental audio buffer processing.
- Asynchronous decoding of large audio resources.
- Background audio suspension.
- Audio node disconnection after playback.
- Reuse of decoded audio buffers.

### 9.2 Main Menu Audio

```text
src/audio/menu/
├── MenuMusicPlayer.js
├── MenuSfxPlayer.js
└── MenuAudioController.js
```

| Component | Responsibility |
|---|---|
| MenuMusicPlayer | Music playback, volume, fades, and lifecycle |
| MenuSfxPlayer | Interface sound effects and voice management |
| MenuAudioController | Audio preferences, events, and context transitions |

### Menu Audio Features

- Independent music and sound effect volumes.
- Looping menu music.
- Fade-in and fade-out transitions.
- Interface interaction sounds.
- Maximum voice limits.
- Sound cooldowns.
- Global mute support.
- Background playback preferences.

### 9.3 Audio Activation

The application attempts to start menu music automatically when browser policies permit it.

Music preloading reduces potential playback latency.

When automatic playback is blocked, the audio system can retry after valid user interaction.

Gameplay audio also attempts initialization after the runtime finishes loading.

Browser autoplay restrictions prevent guaranteeing sound playback without user interaction across all environments.

The existing audio architecture remains responsible for playback and audio context management.

## 10. Multimedia Background System

### Module Structure

```text
src/ui/menu/background/
├── BackgroundStrategy.js
├── StaticBackground.js
├── VideoBackground.js
└── MenuBackgroundController.js
```

The multimedia background system uses the Strategy pattern to support interchangeable presentation implementations.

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

### Available Strategies

- Static image.
- Animated video.

### Configuration Modes

- Automatic.
- Animated.
- Static.

Automatic mode considers reduced-motion preferences.

The animated background uses gameplay footage encoded in WebM format, with a WebP image available as a static alternative.

### Optimization Considerations

- Independent execution from the physics simulation.
- Video suspension when starting gameplay.
- Static presentation fallback.
- Reduced-motion support.
- Multimedia compression.
- Background resource lifecycle management.

The menu background provides visual presentation without requiring the complete gameplay runtime to execute.

## 11. Procedural Terrain Generation

The terrain system organizes the procedural world into chunks.

### Relevant Modules

```text
src/terrain/config.js
src/terrain/noise.js
src/terrain/worldGenerator.js
src/terrain/poolGeometry.js
src/terrain/chunk.js
src/terrain/terrainManager.js
src/terrain/terrainPhysics.js
```

### Responsibilities

- Deterministic seed-based generation.
- Material distribution.
- Chunk management.
- Region loading and unloading.
- Terrain modification.
- Texture updates.
- Collision geometry generation.
- Deposit generation.
- Procedural cave generation.

### Chunk-Based Organization

The world is divided into manageable regions.

This organization allows the engine to process relevant areas without keeping the complete procedural world active simultaneously.

Benefits include:

- Localized terrain updates.
- Reduced unnecessary processing.
- Independent region management.
- Integration with thermal simulation.
- Integration with collision generation.
- Improved scalability of procedural environments.

## 12. Physics and Simulation

The physics system uses LiquidFun through WebAssembly.

Physics updates use a fixed timestep of 1/60 seconds, independently of the rendering frequency.

Thermal simulation and material reactions are coordinated at a lower target update frequency than the physics simulation.

### Simulation Flow

```mermaid
flowchart TD
    A[Frame] --> B[Time Accumulator]
    B --> C[Fixed Physics Steps]

    C --> D[Terrain Collisions]
    D --> E[Gas Forces]
    E --> F[LiquidFun Physics]
    F --> G[Thermal Simulation and Reactions]
    G --> H[Scene Update]
    H --> I[Rendering]
```

The diagram represents a simplified simulation flow.

### 12.1 Spatial Hashing

Spatial Hashing is used to reduce unnecessary comparisons during particle interaction detection.

Instead of comparing every particle against every other particle, spatial information is organized into cells.

Interaction queries are restricted to relevant neighboring regions.

```mermaid
flowchart TD
    A[Active Particles] --> B[Spatial Hash Grid]
    B --> C[Neighbor Queries]
    C --> D[Candidate Interactions]
    D --> E[Interaction Validation]
    E --> F[Material Reactions]
```

The optimization reduces the number of candidate interaction checks compared with a brute-force approach.

Its effectiveness depends on particle distribution, cell size, local density, and the number of actual interactions.

### 12.2 Chunk-Based Thermal Simulation

Thermal processing is organized using spatial chunks.

The objective is to restrict thermal calculations to relevant regions instead of processing the entire procedural environment uniformly.

Responsibilities include:

- Temperature propagation.
- Thermal interactions between materials.
- Phase transitions.
- Localized thermal processing.
- Integration with procedural terrain.
- Integration with particle simulation.

This approach complements the chunk-based organization of the procedural world.

### 12.3 Additional Simulation Optimizations

- Particle streaming.
- Maximum physics steps per frame.
- Visual particle interpolation.
- Dynamic physics iteration regulation.
- Localized collision updates.
- Culling of non-visible regions.
- Separation between physics and rendering frequencies.
- Spatial Hashing.
- Chunk-based thermal processing.

These techniques aim to reduce unnecessary processing and improve frame-time stability.

Performance improvements should be evaluated through controlled benchmark comparisons.

## 13. Rendering Pipeline

The rendering pipeline coordinates scene representation and graphical effects.

### Responsibilities

- Terrain rendering.
- Particle rendering.
- Liquid metaballs.
- Sprites and animations.
- Dynamic lighting.
- Shadows.
- 2D ray tracing.
- Material effects.
- Internal resolution scaling.
- Final frame composition.

### Conceptual Pipeline

```mermaid
flowchart TD
    A[Simulation State] --> B[Scene Representation]

    B --> C[Terrain]
    B --> D[Particles]
    B --> E[Entities]
    B --> F[Visual Effects]

    C --> G[Rendering Pipeline]
    D --> G
    E --> G
    F --> G

    G --> H[Lighting and Shadows]
    H --> I[Final Frame]
```

Graphics quality can be modified through the shared settings system.

The rendering and simulation systems remain separate areas of responsibility, although they exchange scene information during gameplay updates.

The graphical rendering and lighting systems were developed collaboratively, with the rendering and ray-tracing work primarily contributed by the project teammate.

## 14. Gameplay User Interface

The gameplay interface provides interaction and visualization layers over the existing simulation.

The UI architecture aims to separate interface behavior from gameplay logic while preserving the existing engine systems.

### 14.1 Heads-Up Display

The HUD presents relevant gameplay information.

Components include:

- Health indicator.
- Player coordinates.
- Enemy statistics.
- Kill counter.
- Active weapon information.
- Performance indicators.
- Audio controls.
- Ability hotbar.
- Inventory access.
- Death screen.

The HUD uses modular CSS and localized text updates.

### 14.2 Hotbar

The hotbar manages ten configurable ability slots.

Features:

- Ability selection using keys 1 through 0.
- Ability assignment using Shift + number.
- Persistent ability configuration.
- Active ability indicators.
- Material-specific colors.
- Localized descriptions.
- Synchronization with the inventory.
- Context-aware keyboard handling.
- Event delegation.

The hotbar does not independently own the active tool state.

It interacts with the centralized tool management system.

### 14.3 Inventory System

The inventory replaces the previous tool-panel interaction as the primary interface for browsing materials and abilities.

Main components:

- InventoryController.
- InventoryView.
- ToolController.

#### InventoryController

Responsible for:

- Opening and closing the inventory.
- Coordinating inventory navigation.
- Handling inventory-specific input.
- Coordinating tool selection.
- Synchronizing with the application state.

#### InventoryView

Responsible for:

- Presenting available tools and materials.
- Organizing inventory categories.
- Displaying localized information.
- Representing selected and equipped abilities.
- Presenting visual interaction states.

#### Interaction

| Input | Action |
|---|---|
| Tab | Open or close inventory |
| Escape | Close inventory |
| Shift + number | Assign an ability to a hotbar slot |

The application enters the INVENTORY state while the inventory is active.

Gameplay simulation is suspended to prevent enemies, material interactions, and player controls from interfering with inventory navigation.

### Inventory Architecture

```mermaid
flowchart TD
    A[Player Input] --> B[InventoryController]

    B --> C[Application State]
    B --> D[ToolController]
    B --> E[InventoryView]

    D --> F[Tool Catalog]
    D --> G[Active Tool State]

    G --> E
    G --> H[Hotbar]
    G --> I[Gameplay Runtime]
```

The inventory and hotbar share centralized tool information rather than maintaining independent active selections.

### 14.4 Centralized Tool Management

ToolController centralizes tool interaction and active tool state.

Responsibilities include:

- Tool selection.
- Ability navigation.
- Brush size management.
- Tool catalog access.
- Notification of relevant state changes.

This implementation follows the Single Source of Truth principle.

```mermaid
flowchart LR
    A[Inventory] --> D[ToolController]
    B[Hotbar] --> D
    C[Keyboard Input] --> D

    D --> E[Active Tool State]
    D --> F[Brush Configuration]

    E --> G[Gameplay]
    E --> H[Inventory View]
    E --> I[Hotbar View]
```

Centralized tool management reduces duplicated state and inconsistent interface behavior.

### 14.5 Contextual Input Management

KeyboardPolicy and application-state checks coordinate when gameplay shortcuts should be processed.

Relevant considerations include:

- Current application state.
- Repeated keyboard events.
- Keyboard modifiers.
- Editable interface elements.
- Inventory visibility.
- Pause menu visibility.
- Cinematic mode.

```mermaid
flowchart TD
    A[Input Event] --> B[Contextual Input Policy]

    B --> C{Application Context}

    C -->|PLAYING| D[Gameplay Input]
    C -->|INVENTORY| E[Inventory Navigation]
    C -->|PAUSED| F[Pause Navigation]
    C -->|TUTORIAL| G[Tutorial Interaction]
    C -->|LOADING| H[Restricted Gameplay Input]

    D --> I[ToolController]
    E --> I
```

The diagram represents logical input routing.

It does not imply that every browser event is processed through a single centralized dispatcher.

This approach aims to prevent conflicts between gameplay controls and interface navigation.

### 14.6 Pause Menu

The pause menu provides an independent navigation context during gameplay.

Available options:

- Resume.
- Restart.
- Settings.
- Controls.
- Main Menu.

The interface supports navigation between subscreens and confirmation dialogs for destructive actions.

The shared settings system is reused rather than duplicated.

Returning to the main menu uses a controlled page reload to discard the previous gameplay runtime.

### 14.7 Cinematic Mode

CinematicModeController provides a dedicated presentation mode accessible through F8.

Its primary purpose is to hide the HTML gameplay interface for:

- Gameplay recording.
- Screenshot generation.
- Promotional material.
- Project demonstrations.

Complete coverage of graphical overlays rendered directly through PixiJS remains subject to further validation.

Direct canvas capture excludes HTML interface elements by design.

## 15. Loading and Onboarding

The loading and onboarding systems coordinate the transition between the main menu and active gameplay.

### Module Structure

```text
src/core/loading/
└── LoadingProgress.js

src/ui/loading/
└── LoadingView.js

src/ui/tutorial/
└── TutorialView.js

src/styles/
├── loadingScreen.css
└── tutorial.css
```

### 15.1 LoadingProgress

LoadingProgress provides centralized initialization instrumentation.

Responsibilities:

- Track initialization milestones.
- Measure elapsed time.
- Notify subscribers.
- Store stage timing information.
- Generate startup performance reports.

The system uses performance.now() to measure elapsed time.

### 15.2 LoadingView

LoadingView provides visual feedback during initialization.

Features:

- Localized loading messages.
- Progress indicator.
- Percentage display.
- Gameplay tips.
- Independent presentation lifecycle.
- Reduced-motion considerations.

The loading screen is displayed before importing the gameplay runtime.

This provides immediate feedback while initialization is in progress.

### Loading Progress Architecture

```mermaid
flowchart LR
    A[Application Startup] --> B[LoadingProgress]
    C[Game Runtime] --> B

    B --> D[LoadingView]
    B --> E[Performance Report]
```

Progress percentages represent predefined initialization milestones rather than actual download completion.

Multiple synchronous initialization stages may occur before the browser renders another frame.

Therefore, the progress indicator is not an exact prediction of remaining initialization time.

### 15.3 TutorialView

TutorialView provides a localized introductory guide before active gameplay begins.

Covered topics:

- Player movement.
- Propulsion.
- Combat.
- Material experimentation.
- Inventory navigation.
- Ability selection.
- Hotbar assignment.
- Brush size configuration.

The application enters the TUTORIAL state while the introductory dialog is active.

The tutorial uses native dialog behavior to isolate interaction from underlying interface elements.

### Persistent Tutorial Preference

The tutorial provides a "Do not show again" option.

This preference is stored through the shared settings system.

```javascript
updateSettings({
    showTutorial: false
});
```

### Tutorial Flow

```mermaid
flowchart TD
    A[Runtime Initialization Completed] --> B{Tutorial Enabled?}

    B -->|Yes| C[TUTORIAL]
    B -->|No| F[PLAYING]

    C --> D[Display Onboarding Guide]
    D --> E[Save Tutorial Preference]
    E --> F
```

Reopening the tutorial from the Controls menu remains a planned usability improvement.

## 16. Benchmarking and Performance Diagnostics

### Relevant Modules

```text
src/debug/benchmark.js
src/debug/gridOverlay.js
src/core/loading/LoadingProgress.js
```

The project includes dedicated instrumentation for runtime performance analysis and startup measurements.

### 16.1 Runtime Benchmark

The runtime benchmark provides information about the behavior of different game subsystems.

Available metrics include:

- Current FPS.
- Average FPS.
- Average frame time.
- P95 frame time.
- Subsystem processing times.
- Particle count.
- Chunk count.
- Physics workload.
- Thermal cell count.
- Entity count.
- Active lights.
- Internal rendering resolution.

The benchmark supports:

- Bottleneck identification.
- Comparison between optimization strategies.
- Performance regression detection.
- Graphics configuration evaluation.
- Simulation workload analysis.

### 16.2 Debugging Tools

The application provides diagnostic interfaces for development and performance analysis.

Available shortcuts include:

| Shortcut | Function |
|---|---|
| F8 | Cinematic mode |
| F9 | Debug panel |
| F10 | Benchmark |
| G | Cell grid visualization |
| C | Chunk visualization |
| M | Greedy Meshing toggle |

Diagnostic tools provide visibility into internal engine behavior without requiring permanent debug information in the standard gameplay interface.

### 16.3 Startup Performance

Startup instrumentation measures initialization separately from runtime frame performance.

A recorded local development-mode startup produced the following results:

| Initialization Stage | Duration |
|---|---:|
| Preparation | 468 ms |
| Engine and dependencies | 1410 ms |
| Graphics initialization | 64 ms |
| Asset loading | 318 ms |
| World setup | 2 ms |
| Rendering pipeline setup | 2 ms |
| Gameplay systems | 186 ms |
| **Total measured duration** | **2450 ms** |

### Startup Time Distribution

```mermaid
pie showData
    title Startup Time by Stage (ms)
    "Engine and dependencies" : 1410
    "Preparation" : 468
    "Asset loading" : 318
    "Gameplay systems" : 186
    "Graphics initialization" : 64
    "World setup" : 2
    "Rendering pipeline setup" : 2
```

Engine and dependency initialization represents approximately 57.6% of the recorded startup duration.

This identifies runtime import and dependency initialization as the largest measured startup stage in this sample.

### Measurement Limitations

The recorded results correspond to a single local Vite development-mode execution.

Stage durations represent elapsed intervals between initialization milestones rather than isolated CPU execution times.

The measurement does not include:

- Complete time to the first playable frame.
- Tutorial reading time.
- Repeated cold-cache comparisons.
- Repeated warm-cache comparisons.
- Production build performance comparisons.

The results establish an initial performance baseline.

They do not independently demonstrate a performance improvement over previous versions.

Further measurements should be collected using the production build.

## 17. Design Patterns and Architectural Principles

The architecture incorporates design patterns and principles to address specific software responsibilities.

### 17.1 Design Patterns

| Pattern or Technique | Application |
|---|---|
| Observer | Application state, settings, language, tool state, and loading progress |
| Strategy | Static and animated multimedia backgrounds |
| Factory | Settings control creation |
| State Machine | Application states and navigation |
| View/Controller | Menu, settings, and inventory architecture |
| Dependency Injection | Constructor dependencies and callbacks |
| Event Delegation | Interface event handling |
| Lazy Loading | Deferred gameplay initialization |
| Declarative Configuration | Settings schemas |
| Single Source of Truth | Shared preferences and tool state |
| Composition Root | Application service initialization |
| Contextual Input Policy | Context-aware keyboard interaction |
| Instrumentation | Startup and runtime performance analysis |

### 17.2 Observer Pattern

Observers allow components to react to state changes without introducing unnecessary direct dependencies.

Applications include:

- Application state changes.
- Preference updates.
- Language changes.
- Loading progress.
- Tool selection changes.

```mermaid
flowchart TD
    A[Shared State] --> B[Notification]

    B --> C[Observer A]
    B --> D[Observer B]
    B --> E[Observer C]
```

### 17.3 Strategy Pattern

The background system uses interchangeable implementations to support static and animated presentation modes.

This allows presentation behavior to change without modifying the entire main menu.

### 17.4 Factory Pattern

The settings control factory centralizes the creation of reusable interface controls.

The declarative configuration schema describes the required controls, while the factory handles their construction.

### 17.5 Dependency Injection

Components receive dependencies through constructors and callbacks when appropriate.

This reduces the need for components to construct or locate unrelated services internally.

### 17.6 Single Responsibility Principle

Components are organized around distinct intended responsibilities.

Examples:

- LoadingProgress measures initialization.
- LoadingView presents loading information.
- TutorialView manages onboarding presentation.
- SettingsController coordinates preference interactions.
- MenuMusicPlayer manages music playback.

### 17.7 Open/Closed Principle

Declarative settings schemas and interchangeable background strategies support localized extensions without requiring extensive modification of unrelated modules.

### 17.8 Separation of Concerns

The architecture distinguishes:

- Simulation.
- Rendering.
- Application navigation.
- Configuration.
- Audio.
- Input management.
- Interface presentation.
- Performance instrumentation.

### 17.9 Low Coupling

Observers, callbacks, and injected dependencies reduce unnecessary direct relationships between components.

### 17.10 High Cohesion

Related responsibilities are grouped into specialized modules.

The architecture applies these principles where they solve concrete problems.

They represent architectural goals rather than a claim of complete SOLID compliance throughout the existing codebase.

## 18. Application Lifecycle and Technical Debt

The gameplay runtime currently retains several shared objects and resources at module level.

JavaScript dynamic imports are cached by the browser's module system.

Consequently, importing the gameplay runtime again does not guarantee complete engine reinitialization.

### 18.1 Controlled Page Reload

The current return-to-menu implementation uses a controlled page reload.

Benefits:

- Discard the previous runtime context.
- Avoid duplicate update loops.
- Avoid retaining previous gameplay entities.
- Reinitialize application services.
- Preserve persistent preferences.

This approach prioritizes compatibility with the existing engine.

It does not represent a complete explicit runtime lifecycle.

### 18.2 Future Runtime Lifecycle

A future runtime architecture could introduce explicit lifecycle operations such as:

```javascript
runtime.initialize();
runtime.start();
runtime.pause();
runtime.resume();
runtime.destroy();
```

These operations represent a proposed design rather than an implemented public API.

A complete lifecycle implementation would need to manage:

- Gameplay update loops.
- Timers.
- MessageChannel resources.
- Global event listeners.
- Observer subscriptions.
- PixiJS resources.
- LiquidFun resources.
- Audio contexts.
- Audio nodes.
- Entities.
- Managers.
- Particle resources.
- Terrain and simulation data.

### 18.3 Known Limitations

Current limitations include:

- Browser-dependent audio autoplay.
- Controlled page reload for complete runtime reset.
- Tutorial reentry from Controls not yet implemented.
- Remaining localization validation.
- Incomplete validation of cinematic overlay coverage.
- Startup measurements that do not include the first playable frame.
- Limited automated integration and regression testing.

The current implementation prioritizes incremental improvements and compatibility over a high-risk engine lifecycle rewrite before release.

## 19. Development Contributions

Cave Explorer is a collaborative game development project.

The architecture described in this document represents the combined project rather than the work of a single developer.

### S1LenTT — Game Developer and Software Architecture

Main contributions:

#### Software Architecture

- Modular application architecture.
- Application state management.
- Separation between main menu and gameplay runtime.
- Deferred engine initialization.
- Shared settings infrastructure.
- Persistent user preferences.
- Observer-based communication.

#### Performance Engineering

- Spatial Hashing optimization.
- Reduction of unnecessary particle interaction checks.
- Chunk-based thermal simulation optimization.
- Benchmarking and performance analysis.
- Subsystem performance diagnostics.
- Startup instrumentation.

#### User Interface and User Experience

- Main menu architecture.
- UI/UX redesign.
- Shared settings interface.
- Pause menu navigation.
- Inventory system.
- Hotbar interaction.
- Centralized tool management.
- Contextual keyboard handling.
- Internationalization.
- Loading screen.
- Introductory tutorial.
- Multimedia presentation.
- Menu audio integration.

### Collaborative Contributions

The project teammate contributed to the graphical and rendering systems, including dynamic lighting and 2D ray tracing.

The existing simulation, gameplay, and rendering systems provide the foundation on which the application architecture and interface redesign were developed.

Individual contributions are identified to distinguish software architecture and optimization work from graphical development responsibilities.

## 20. Release Validation and Future Work

### 20.1 Release Validation

Before public distribution:

- Verify music and asset distribution licenses.
- Complete developer credits.
- Validate both supported languages.
- Verify audio behavior across supported browsers.
- Validate tutorial preference persistence.
- Test inventory navigation.
- Test pause and resume transitions.
- Test gameplay restart.
- Test return-to-menu behavior.
- Perform extended memory stability tests.
- Run repeatable performance benchmarks.
- Measure production startup performance.
- Validate the production build.
- Verify itch.io embedding behavior.
- Review obsolete or duplicated assets.

### 20.2 Future Improvements

Potential future improvements include:

- Reopen the tutorial from the Controls menu.
- Complete cinematic overlay integration.
- Introduce an explicit runtime lifecycle.
- Expand automated integration testing.
- Expand regression testing.
- Improve startup instrumentation with a first-playable-frame milestone.
- Evaluate further optimizations using controlled benchmark measurements.

Future architectural changes should be justified by measurable improvements or concrete maintenance requirements.

## 21. Conclusion

Cave Explorer combines procedural generation, particle physics, material interactions, thermal simulation, and advanced 2D rendering with a modular application architecture.

The evolution of the project aims to preserve existing simulation and rendering systems while improving:

- Software maintainability.
- Application navigation.
- Initialization management.
- User experience.
- Configuration reuse.
- Internationalization.
- Input coordination.
- Performance observability.
- Extensibility.

The architecture favors practical separation of responsibilities, measurable optimization, and incremental refactoring over unnecessary complexity.

The project demonstrates the application of software engineering principles, game development architecture, performance optimization, and browser-based technologies within an interactive physics sandbox.