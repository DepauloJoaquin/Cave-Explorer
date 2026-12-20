# Cave Explorer

A 2D cave-exploration and survival game prototype developed in JavaScript. Explore a procedurally generated underground world, excavate destructible terrain, fight creatures, and interact with a physics-driven environment.

Cave Explorer was developed as a collaborative university project. My work focused on **software architecture, spatial indexing, performance optimization, and profiling**.

## Project overview

- **Language:** JavaScript (ES modules), HTML, CSS
- **Rendering:** PixiJS 8 / WebGL
- **Physics:** LiquidFun / WebAssembly
- **Development tools:** Vite
- **Platform:** Web browser
- **Project type:** Team project

## Gameplay

- Explore seeded caves with chunk-based world streaming.
- Excavate terrain and use an elemental weapon system.
- Interact with liquids, gases, solids, and temperature-dependent material reactions.
- Encounter hostile creatures that navigate the environment using A* pathfinding.
- Survive environmental hazards, combat, and damage using health pickups.
- Adjust graphics, particle quality, and simulation settings.

## My contributions

**Joaquín Depaulo — Gameplay Programmer**

### Modular software architecture

Contributed to the organization of the codebase into ES modules with distinct responsibilities for terrain, physics, simulation, gameplay, rendering, user interfaces, and debugging. The entry point coordinates these subsystems, while individual modules encapsulate their own behavior and data.

This structure made it possible to analyze and optimize the simulation without replacing unrelated gameplay or rendering systems.

### Spatial hashing optimization

Worked on optimizing neighborhood queries in the particle simulation. Rather than checking every possible particle pair, the simulation groups particles in a spatial grid and searches nearby cells.

I identified redundant grid-coordinate calculations and introduced reusable typed arrays to store and reuse computed grid coordinates. This reduces repeated arithmetic inside the neighbor-query stage; the existing proximity checks and material interaction rules are preserved.

- **Source:** [simulation.js](src/simulation/simulation.js)
- **Techniques:** spatial hashing, cached coordinates, typed arrays, proximity queries.

### Chunk-indexed thermal processing

Identified a bottleneck where the thermal simulation iterated through all stored cell temperatures, including cells belonging to unloaded chunks. Those cells needed to retain their values for world consistency, but did not need to participate in active thermal updates.

Implemented an indexed temperature map that maintains a secondary index of cell keys by chunk. The thermal update now gathers keys only from currently loaded chunks while retaining temperature data from unloaded regions.

```mermaid
flowchart TD
    A["Stored cell temperatures"] --> B["Secondary index by chunk"]
    C["Currently loaded chunks"] --> D["Select active chunk buckets"]
    B --> D
    D --> E["Update active thermal cells"]
    B --> F["Retain temperatures for unloaded chunks"]
```

The change separates persistent world state from the active simulation workload. Functional testing documented that temperature records remain available after chunk unloading and resume updating when the region is loaded again.

- **Sources:** [terrainManager.js](src/terrain/terrainManager.js), [simulation.js](src/simulation/simulation.js)
- **Techniques:** secondary indexing, active-region processing, state persistence, reusable buffers.

### Benchmarking and performance analysis

Instrumented and profiled the simulation to investigate frame-time spikes and expensive subsystems. Collected benchmark data while the player was idle, exploring, and interacting with the world. Added thermal-cell and neighbor-query counters to distinguish useful work from unnecessary iteration.

Also evaluated a reusable thermal buffer using A/B measurements. The tests did not establish a consistent FPS improvement from buffer reuse alone, so no speedup is claimed for that change.

- **Sources:** [benchmark.js](src/debug/benchmark.js), [simulation.js](src/simulation/simulation.js)
- **Evidence:** [technical observations (Spanish)](src/Observaciones.md), [exported benchmark data](benchamarks/).

## Performance case study

Before chunk indexing, one sampled exploration scenario in the technical observations recorded 2,012 visited thermal cells, of which 2,010 belonged to unloaded regions. This revealed an opportunity to avoid unnecessary iteration without discarding persistent temperature data.

After implementing the chunk-based index, the following recorded runs were exported from the benchmark tool:

| Metric | Exploration | Exploration and interaction |
| --- | ---: | ---: |
| Average FPS | 58.92 | 50.00 |
| Average frame time | 16.97 ms | 20.00 ms |
| 95th-percentile frame time | 16.80 ms | 33.40 ms |
| Thermal terrain processing | 0.051 ms/frame | 0.589 ms/frame |
| LiquidFun processing | 3.07 ms/frame | 5.19 ms/frame |

**Benchmark exports:** [exploration](benchamarks/benchmark-cave-explorer_movimiento.json) · [exploration and interaction](benchamarks/benchmark-cave-explorer_mov_masinterac.json)

These measurements characterize the recorded scenarios, not a controlled before/after speedup. Workload and world-state differences limit direct performance comparisons. The investigation confirmed a reduction in unnecessary thermal-cell traversal and documented successful persistence testing.

## Running locally

Use Node.js 20.19+ or 22.12+ and npm.

```bash
npm install
npm run dev
```

Open the local address printed by Vite (typically `http://localhost:5173`). Do not open `index.html` directly.

To create and preview a production build:

```bash
npm run build
npm run preview
```

### Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move |
| Space | Hover / ascend |
| Left mouse button | Rock cutter |
| Right mouse button | Selected elemental tool |
| 1–0 | Hotbar |
| Escape | Pause and settings |
| F10 | Performance benchmark |

## Collaboration

Cave Explorer is a team project. The gameplay, enemy pathfinding, graphics, and audio described in the overview are shared project features rather than claims of individual authorship. My confirmed contributions were modular architecture, spatial hashing optimization, chunk-indexed thermal processing, and benchmark-driven performance analysis. The rendering pipeline and 2D ray-traced lighting were developed by my teammate.


## Technical Documentation

The following documents describe the project's architecture, modular systems and UI/UX redesign.

| Documentation | Description |
|---|---|
| [Software Architecture](docs/ARCHITECTURE.md) | Technical architecture, subsystems, design patterns and responsibilities. |
| [UI/UX Redesign](docs/UI_UX_REDESIGN.md) | Interface redesign, modularization, implementation decisions and development progress. |

The project combines procedural generation, particle physics, thermal simulation and real-time rendering with a modular application architecture.