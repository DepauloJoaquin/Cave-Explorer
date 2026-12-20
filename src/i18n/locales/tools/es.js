export default {

    // ==================================================
    // INTERFACE
    // ==================================================

    ui: {

        title: 'Herramientas',

        collapse: 'Mostrar u ocultar (Tab)',

        brush: 'Pincel',

        probe: 'Bajo el cursor',

        air: 'Aire',

        view: 'Vista',

        empty: 'Vacía',

        key: 'tecla',

        assign: 'para guardar',

        hotbarHint:
            '1–0: habilidad · Shift + número: guardar habilidad',

        toolHint:
            'Click derecho: disparar · Q/E: cambiar · ' +
            'Rueda: caudal · Tab: inventario',

        cinematicOn:
            'Modo cinematográfico activado',

        cinematicOff:
            'Modo cinematográfico desactivado',

        cells: 'Grilla de celdas',

        chunks: 'Chunks',

        meshing: 'Greedy meshing',


        // INVENTORY

        inventoryTitle: 'Inventario',

        inventoryCategories: 'Categorías de habilidades',

        inventoryClose: 'Cerrar inventario (Tab / Esc)',

        inventorySlots: 'Acceso rápido',

        inventoryHint:
            'Seleccioná una habilidad y elegí una ranura para equiparla.',

        inventoryOpen: 'Abrir inventario (Tab)',

        inventoryButton: 'Inventario'
    },


    // ==================================================
    // GROUPS
    // ==================================================

    groups: {

        tools: 'Herramientas',

        liquid: 'Líquidos',

        powder: 'Polvos',

        gas: 'Gases',

        solid: 'Sólidos'
    },


    // ==================================================
    // GENERAL TOOLS
    // ==================================================

    general: {

        heat: {

            name: 'Calor',

            shortName: 'Calor',

            description:
                'Sube la temperatura (+900 °C/s) ' +
                'de todo lo que esté bajo el pincel.'
        },

        cold: {

            name: 'Frío',

            shortName: 'Frío',

            description:
                'Baja la temperatura (-400 °C/s, mínimo -273 °C).'
        },

        erase: {

            name: 'Borrar',

            shortName: 'Borrar',

            description:
                'Elimina partículas y terreno bajo el pincel.'
        },

        explosion: {

            name: 'Explosión',

            shortName: 'Explosión',

            description:
                'Una explosión por click: rompe terreno, empuja y calienta.'
        },

        shotgun: {

            name: 'Escopeta',

            shortName: 'Escopeta',

            description:
                'Perdigones en abanico que rompen roca. ' +
                'Pincel chico: concentrados; pincel grande: dispersos.'
        },

        ar15: {

            name: 'AR-15',

            shortName: 'AR-15',

            description:
                'Fusil automático de plasma que rompe roca. ' +
                'El tamaño del pincel determina la potencia.'
        }
    },


    // ==================================================
    // ELEMENT DESCRIPTION TEMPLATES
    // ==================================================

    descriptions: {

        place: 'Coloca {name} ({temp} °C).',

        spawn: 'Genera {name} a {temp} °C.'
    },


    // ==================================================
    // ELEMENTS
    // ==================================================

    elements: {

        // SOLIDS

        rock: {

            name: 'Roca caliza',

            shortName: 'Caliza'
        },

        deep_rock: {

            name: 'Granito',

            shortName: 'Granito'
        },

        ore: {

            name: 'Veta de hierro',

            shortName: 'Veta'
        },

        crystal: {

            name: 'Cuarzo',

            shortName: 'Cuarzo'
        },

        ice: {

            name: 'Hielo',

            shortName: 'Hielo'
        },

        basalt: {

            name: 'Basalto',

            shortName: 'Basalto'
        },

        obsidian: {

            name: 'Obsidiana',

            shortName: 'Obsid.'
        },

        glass: {

            name: 'Vidrio',

            shortName: 'Vidrio'
        },

        wood: {

            name: 'Madera',

            shortName: 'Madera'
        },

        iron: {

            name: 'Hierro',

            shortName: 'Hierro'
        },

        dry_ice: {

            name: 'Hielo seco',

            shortName: 'H. seco'
        },


        // LIQUIDS

        water: {

            name: 'Agua',

            shortName: 'Agua'
        },

        brine: {

            name: 'Agua salada',

            shortName: 'Salada'
        },

        lava: {

            name: 'Lava',

            shortName: 'Lava'
        },

        acid: {

            name: 'Ácido clorhídrico',

            shortName: 'Ácido'
        },

        oil: {

            name: 'Petróleo',

            shortName: 'Petróleo'
        },

        molten_iron: {

            name: 'Hierro fundido',

            shortName: 'Hierro f.'
        },

        molten_glass: {

            name: 'Vidrio fundido',

            shortName: 'Vidrio f.'
        },


        // POWDERS

        sand: {

            name: 'Arena',

            shortName: 'Arena'
        },

        ash: {

            name: 'Ceniza',

            shortName: 'Ceniza'
        },

        salt: {

            name: 'Sal',

            shortName: 'Sal'
        },


        // GASES

        steam: {

            name: 'Vapor',

            shortName: 'Vapor'
        },

        smoke: {

            name: 'Humo',

            shortName: 'Humo'
        },

        fire: {

            name: 'Fuego',

            shortName: 'Fuego'
        },

        co2: {

            name: 'Dióxido de carbono',

            shortName: 'CO₂'
        },

        hydrogen: {

            name: 'Hidrógeno',

            shortName: 'Hidróg.'
        },

        acid_gas: {

            name: 'Gas ácido (HCl)',

            shortName: 'Gas ácido'
        }
    }
};