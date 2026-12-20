## 22. Inventory System

The original tool panel was replaced with a category-based inventory system.

### Features

- Opening and closing the inventory by pressing Tab.
- Alternative closing method using Escape.
- Categorization of tools and materials.
- Detailed information about each ability.
- Custom pixel art icons.
- Ability assignment using Shift + number.
- Brush size configuration.
- Equipped ability indicators.
- Synchronization with the hotbar.
- Simulation suspension while the inventory is open.
- Persistence of equipped abilities.

### Architecture

The system uses InventoryController and InventoryView to separate interaction logic from visual representation.

## 23. Centralized Tool Management

ToolController was introduced as the single source of truth for tool state.

Its responsibilities include:

- Tool selection.
- Ability navigation.
- Brush size management.
- Catalog access.
- Change notifications through the Observer pattern.

This implementation allows the inventory, hotbar, and gameplay systems to remain synchronized without duplicating selection state.

## 24. Input Management and Navigation

KeyboardPolicy was introduced to centralize the conditions under which keyboard events are processed.

The system considers:

- Current application state.
- Key repetition.
- Modifier keys.
- Editable input elements.
- Cinematic mode.

The state machine supports the following contexts:

- BOOT
- MAIN_MENU
- LOADING
- TUTORIAL
- PLAYING
- PAUSED
- INVENTORY
- ERROR

The objective is to prevent conflicts between player controls and the different user interfaces.

## 25. Loading Screen

A dedicated loading screen was introduced to display the game's initialization stages.

### Features

- Progress indicators associated with actual initialization milestones.
- Localized messages.
- Gameplay tips.
- Performance measurement using performance.now().
- Per-stage timing logs.
- Menu video suspension during initialization.

Progress percentages represent initialization milestones rather than an accurate estimate of the remaining time.

### Initial Performance Measurement

| Stage | Time |
|---|---:|
| Preparation | 468 ms |
| Engine and dependencies | 1410 ms |
| Graphics initialization | 64 ms |
| Sprites and effects | 318 ms |
| World preparation | 2 ms |
| Graphics pipeline | 2 ms |
| Gameplay systems | 186 ms |
| **Total measured time** | **2450 ms** |

Importing the engine and its dependencies accounts for approximately 57.6% of the recorded initialization time.

These measurements were obtained in the development environment and should be compared against the production build.

## 26. Welcome Tutorial

An introductory guide was implemented to present the game's main mechanics.

It includes:

- Movement and propulsion.
- Combat.
- Material experimentation.
- Inventory.
- Ability selection and assignment.
- Brush configuration.

The guide uses the TUTORIAL state and the existing settings system.

Players can disable its automatic appearance through the "Don't show again" option.

This preference is preserved across sessions using localStorage.

## 27. Game Identity

Cave Explorer is presented as a 2D physics sandbox focused on procedural exploration and experimentation.

The game does not enforce a mandatory victory condition. Its core experience consists of exploring caves, discovering physical and thermal interactions between materials, and surviving encounters with creatures.

This design decision prioritizes freedom of experimentation and showcases the technical systems developed throughout the project.

## 28. Enemy Status Effect Internationalization

Hardcoded Spanish text associated with enemy effects and status conditions was removed.

Translations were centralized into independent Spanish and English dictionaries.

Text resolution occurs when floating messages are generated, avoiding unnecessary translation operations on every frame.

The implementation preserves the original simulation rules, artificial intelligence, damage mechanics, status effect durations, and audiovisual effects.

## 29. Audio Playback Improvements

Automatic playback attempts, music preloading, and page-wide detection of valid user interactions were introduced.

Gameplay audio attempts to initialize once the engine has finished loading.

The following features are preserved:

- Volume fades.
- Audio preferences.
- Dynamic music.
- Voice management.
- Separate audio buses.

Automatic playback remains subject to browser security policies.

## 30. Multimedia Capture Tools

Utility scripts were developed to generate promotional material using native browser APIs.

Technologies used:

- Canvas captureStream().
- MediaRecorder.
- requestVideoFrameCallback().
- Canvas 2D.

These tools enable the export of WebM recordings and WebP screenshots without introducing additional game dependencies.

Direct canvas capture excludes HTML-based HUD components.

To address black screenshots associated with the WebGL framebuffer, an alternative approach based on extracting frames from the video stream was implemented.

## 31. Authorship and Contributions

**Developer:** S1LenTT

Main contributions:

- Modular software architecture.
- Spatial Hashing optimization.
- Chunk-based thermal optimization.
- Benchmarking and performance analysis.
- UI/UX redesign.
- Internationalization.
- Application state management.
- Inventory and tool systems.
- Lazy engine initialization.
- Declarative configuration.
- Welcome tutorial.
- Multimedia presentation.

The redesign was developed on top of the existing simulation systems, aiming to preserve previous functionality and optimizations.