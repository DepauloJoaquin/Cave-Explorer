# Rediseño UI/UX de Cave Explorer

## 1. Información general

**Proyecto:** Cave Explorer

**Rama de desarrollo:** feature/ui-ux-redesign

**Área:** Arquitectura de aplicación, interfaz de usuario y experiencia de usuario.

## 2. Objetivo

Transformar la presentación original del videojuego en una experiencia más profesional, accesible y consistente.

El trabajo comprende tanto el rediseño visual como la reorganización de sistemas relacionados con la inicialización, navegación, configuración, internacionalización y presentación multimedia.

## 3. Situación inicial

La versión original iniciaba directamente el motor y el gameplay.

La interfaz permitía interactuar con la simulación, modificar parámetros y utilizar herramientas de depuración, pero no existía una separación completa entre la presentación inicial y el contexto de partida.

Se identificaron oportunidades de mejora:

- Incorporación de un menú principal.
- Separación de la inicialización del motor.
- Reutilización de configuraciones.
- Internacionalización.
- Independencia del audio del menú.
- Consistencia visual.
- Persistencia de preferencias.
- Navegación entre contextos.
- Accesibilidad.
- Modularización de componentes.

## 4. Soluciones implementadas

| Área | Implementación |
|---|---|
| Navegación | Menú principal independiente |
| Arquitectura | Máquina de estados |
| Inicialización | Lazy Loading |
| Configuración | Sistema declarativo compartido |
| Internacionalización | Español e inglés |
| Audio | Sistema independiente para el menú |
| Multimedia | Fondo animado y estático |
| Accesibilidad | Movimiento reducido y navegación por teclado |
| Gameplay UI | Rediseño del HUD |
| Interacción | Rediseño de hotbar y herramientas |
| Pausa | Configuración y confirmación de salida |
| Presentación | Modo cinematográfico básico |

## 5. Identidad visual

La interfaz adopta una estética industrial y minimalista, orientada a la exploración de ambientes subterráneos.

### Paleta cromática

| Uso | Color |
|---|---|
| Fondo principal | #080d15 |
| Superficies | #14222c |
| Acento | #9ad8d1 |
| Texto principal | #edf1ed |
| Texto secundario | #91a5af |
| Bordes | #304751 |
| Advertencia | #e5bd68 |
| Daño y peligro | #ed7777 |

### Criterios visuales

- Jerarquía clara de información.
- Reducción de ruido visual.
- Consistencia entre pantallas.
- Contraste de textos y controles.
- Estados de interacción reconocibles.
- Diseño adaptable.
- Transiciones moderadas.
- Conservación de colores representativos de materiales.

## 6. Menú principal

Se incorporó una pantalla inicial con navegación independiente.

Opciones:

- Jugar.
- Configuración.
- Controles.
- Créditos.
- Selección de idioma.

La presentación incluye música ambiental y un fondo multimedia basado en gameplay.

### Arquitectura

```text
src/ui/menu/
├── MainMenuView.js
├── MainMenuController.js
└── menuScreen.js
```

La vista administra elementos visuales y eventos de interacción.

El controlador coordina navegación, preferencias y estados de aplicación.

## 7. Separación del menú y el motor

La implementación original del motor fue trasladada a gameRuntime.js.

El nuevo main.js se utiliza como punto de composición de los sistemas iniciales.

```mermaid
flowchart LR
    A[Inicio] --> B[Menú principal]
    B --> C[Configuración]
    C --> B
    B --> D[Jugar]
    D --> E[Carga del motor]
    E --> F[Gameplay]
    F --> G[Pausa]
    G --> F
    G --> H[Confirmar salida]
    H --> I[Recarga controlada]
    I --> B
```

Beneficios esperados:

- Evitar ejecutar la simulación antes de comenzar una partida.
- Reducir dependencias entre menú y motor.
- Separar responsabilidades de inicialización.
- Facilitar futuras extensiones.

## 8. Configuración compartida

Se refactorizó el sistema de configuración original para permitir su reutilización en diferentes contextos.

Anteriormente, la construcción de controles estaba asociada al menú de pausa.

La nueva implementación utiliza esquemas declarativos, una fábrica de controles, una vista y un controlador.

### Comparación

| Antes | Después |
|---|---|
| Configuración asociada a la pausa | Configuración reutilizable |
| Construcción manual de controles | Generación mediante esquemas |
| Textos integrados en componentes | Referencias de traducción |
| Responsabilidades concentradas | Separación entre módulos |
| Mayor dificultad de extensión | Incorporación declarativa de controles |

## 9. Internacionalización

Se implementó soporte para español e inglés.

El jugador puede cambiar el idioma sin recargar la página.

El idioma seleccionado se conserva mediante preferencias persistentes.

Los sistemas de menú, pausa, configuración y HUD reaccionan automáticamente al cambio de idioma.

También se incorporó una infraestructura de traducción compartida para herramientas y habilidades.

La traducción de la totalidad del catálogo de elementos continúa pendiente.

## 10. Audio del menú

Se incorporaron reproductores independientes para música y efectos sonoros.

### Preferencias nuevas

```javascript
menuMusicEnabled: true,
menuMusicVolume: 0.5,
menuSfxEnabled: true,
menuSfxVolume: 0.5
```

Funcionalidades:

- Música ambiental en bucle.
- Transiciones de volumen.
- Sonidos de navegación.
- Control independiente de volumen.
- Silencio global.
- Administración de voces.
- Respeto de reproducción en segundo plano.

Se reutilizan recursos sonoros existentes de la interfaz.

La música provisional seleccionada es Mesosphere (Original Mix), cuya licencia debe verificarse antes de una distribución pública.

## 11. Fondo multimedia

El menú principal admite fondos animados y estáticos.

La arquitectura utiliza Strategy para intercambiar implementaciones.

```javascript
menuBackgroundMode: 'auto'
```

Opciones disponibles:

- Automático.
- Animado.
- Estático.

El modo automático considera las preferencias de movimiento reducido del sistema.

El fondo animado utiliza un video WebM sin audio y dispone de una imagen WebP como respaldo.

### Optimización

- Reproducción independiente de la simulación.
- Suspensión al ocultar la pestaña.
- Liberación del recurso de video al cargar una partida.
- Alternativa estática.
- Procesamiento de recursos mediante FFmpeg.

El video actual es provisional y será reemplazado por una grabación definitiva.

## 12. Menú de pausa

El menú de pausa fue actualizado para utilizar el nuevo sistema de configuración.

Funcionalidades:

- Continuar.
- Reiniciar partida.
- Modificar preferencias.
- Regresar al menú principal.
- Confirmar o cancelar el abandono de la partida.

La confirmación de salida evita perder accidentalmente el progreso.

El regreso al menú conserva las preferencias persistentes y utiliza una recarga controlada para descartar el entorno anterior.

## 13. Rediseño del HUD

Se creó una hoja de estilos específica:

```text
src/styles/gameHud.css
```

Componentes actualizados:

- Barra de vida.
- Estadísticas.
- Coordenadas.
- Indicadores de rendimiento.
- Controles de sonido.
- Indicador de arma.
- Pantalla de muerte.
- Barra de habilidades.
- Panel de herramientas.

Se preservaron las conexiones originales con el motor para evitar modificaciones innecesarias de la simulación.

## 14. Hotbar

La nueva barra de habilidades conserva diez ranuras configurables.

Características:

- Selección mediante teclas 1 a 0.
- Asignación mediante Shift + número.
- Persistencia de habilidades.
- Indicador de herramienta activa.
- Colores representativos.
- Traducción dinámica.
- Estados visuales de selección.
- Atributos de accesibilidad.
- Delegación de eventos.
- Restricción de atajos durante la pausa.
- Limpieza de eventos.

## 15. Panel de herramientas

El panel conserva su generación dinámica mediante TOOLS y TOOL_GROUPS.

Mejoras:

- Presentación visual consistente.
- Jerarquía de grupos.
- Identificación de herramienta activa.
- Información localizada.
- Sensor de temperatura.
- Controles de depuración.
- Selección y navegación por teclado.
- Actualización de texto cuando cambia su contenido.
- Delegación de eventos.
- Limpieza de suscripciones.

## 16. Modo cinematográfico

Se incorporó un controlador independiente que permite ocultar la interfaz mediante F8.

Aplicaciones:

- Grabación de gameplay.
- Capturas de pantalla.
- Material promocional.
- Presentación del proyecto.

El modo actual oculta los componentes HTML del gameplay y el cursor del navegador.

La mira interna de PixiJS y las capas de diagnóstico requieren una integración adicional.

## 17. Modularización introducida

```text
src/
├── main.js
├── gameRuntime.js
├── core/
│   ├── appState.js
│   └── settings.js
├── audio/
│   └── menu/
│       ├── MenuMusicPlayer.js
│       ├── MenuSfxPlayer.js
│       └── MenuAudioController.js
├── i18n/
│   ├── i18n.js
│   ├── domTranslator.js
│   ├── toolLocalization.js
│   └── locales/
│       ├── es.js
│       ├── en.js
│       └── settings/
│           ├── es.js
│           └── en.js
├── styles/
│   ├── mainMenu.css
│   ├── settings.css
│   ├── pauseConfirmation.css
│   └── gameHud.css
└── ui/
    ├── pauseMenu.js
    ├── hotbar.js
    ├── toolPanel.js
    ├── hudTranslator.js
    ├── CinematicModeController.js
    ├── menu/
    │   ├── MainMenuView.js
    │   ├── MainMenuController.js
    │   ├── menuScreen.js
    │   └── background/
    │       ├── BackgroundStrategy.js
    │       ├── StaticBackground.js
    │       ├── VideoBackground.js
    │       └── MenuBackgroundController.js
    └── settings/
        ├── settingsSchema.js
        ├── SettingsView.js
        ├── SettingsController.js
        ├── SettingsControlFactory.js
        └── LocalizedTextRegistry.js
```

La estructura representa los módulos incorporados o modificados durante el rediseño y no el árbol completo del proyecto.

## 18. Decisiones arquitectónicas

| Decisión | Justificación |
|---|---|
| Observer | Sincronizar estados sin acoplar componentes directamente |
| Strategy | Intercambiar implementaciones de fondo |
| Factory | Centralizar creación de controles |
| Lazy Loading | Posponer inicialización del motor |
| View/Controller | Separar representación y coordinación |
| LocalStorage | Conservar preferencias |
| Event Delegation | Centralizar eventos de interfaz |
| AbortController | Facilitar limpieza de listeners |
| CSS modular | Separar estilos por responsabilidad |
| Esquemas declarativos | Facilitar incorporación de preferencias |

## 19. Comparación general

| Aspecto | Versión inicial | Versión rediseñada |
|---|---|---|
| Inicio | Gameplay directo | Menú principal |
| Motor | Inicialización inmediata | Inicialización bajo demanda |
| Navegación | Asociada al gameplay | Máquina de estados |
| Configuración | Menú de pausa | Sistema compartido |
| Idioma | Principalmente español | Español e inglés |
| Música del menú | Sin contexto independiente | Reproductor independiente |
| Fondo | Sin presentación inicial | Video o imagen |
| HUD | Interfaz original | Identidad visual unificada |
| Herramientas | Interfaz original | Componentes rediseñados |
| Salida de partida | Sin navegación integrada | Confirmación y recarga |
| Capturas | Interfaz visible | Modo cinematográfico básico |
| Arquitectura UI | Responsabilidades menos separadas | Módulos especializados |

## 20. Validación

Las implementaciones fueron probadas incrementalmente durante el desarrollo local.

El funcionamiento general del menú, configuración, fondo multimedia, regreso al menú y última actualización del HUD fue confirmado.

Estas comprobaciones no sustituyen una suite completa de pruebas automatizadas.

Queda pendiente una evaluación integral de rendimiento, memoria y estabilidad.

## 21. Próximas etapas

- Completar traducciones de herramientas y materiales.
- Centralizar traducciones temporales.
- Completar ocultación de elementos gráficos en modo cinematográfico.
- Grabar gameplay definitivo.
- Sustituir recursos multimedia provisionales.
- Revisar licencias.
- Eliminar archivos duplicados.
- Realizar pruebas prolongadas.
- Incorporar capturas y GIFs a la documentación.
- Integrar la rama con main después de su validación.

## 22. Conclusión

El rediseño incorpora una nueva capa de arquitectura de aplicación sobre los sistemas de simulación existentes.

El resultado busca mejorar simultáneamente la experiencia del jugador y la organización técnica del proyecto.

La implementación demuestra la aplicación de patrones de diseño, separación de responsabilidades, internacionalización, configuración declarativa y administración de recursos multimedia dentro de un videojuego basado en tecnologías web.