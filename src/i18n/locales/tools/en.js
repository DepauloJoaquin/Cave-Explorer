export default {

    // ==================================================
    // INTERFACE
    // ==================================================

    ui: {

        title: 'Tools',

        collapse: 'Show or hide (Tab)',

        brush: 'Brush',

        probe: 'Under cursor',

        air: 'Air',

        view: 'View',

        empty: 'Empty',

        key: 'key',

        assign: 'to assign',

        hotbarHint:
            '1–0: ability · Shift + number: assign ability',

        toolHint:
            'Right click: fire · Q/E: switch · ' +
            'Wheel: flow · Tab: inventory',

        cinematicOn:
            'Cinematic mode enabled',

        cinematicOff:
            'Cinematic mode disabled',

        cells: 'Cell grid',

        chunks: 'Chunks',

        meshing: 'Greedy meshing',


        // INVENTORY

        inventoryTitle: 'Inventory',

        inventoryCategories: 'Ability categories',

        inventoryClose: 'Close inventory (Tab / Esc)',

        inventorySlots: 'Quick access',

        inventoryHint:
            'Select an ability and choose a slot to equip it.',

        inventoryOpen: 'Open inventory (Tab)',

        inventoryButton: 'Inventory'
    },


    // ==================================================
    // GROUPS
    // ==================================================

    groups: {

        tools: 'Tools',

        liquid: 'Liquids',

        powder: 'Powders',

        gas: 'Gases',

        solid: 'Solids'
    },


    // ==================================================
    // GENERAL TOOLS
    // ==================================================

    general: {

        heat: {

            name: 'Heat',

            shortName: 'Heat',

            description:
                'Raises the temperature (+900 °C/s) ' +
                'of everything under the brush.'
        },

        cold: {

            name: 'Freeze',

            shortName: 'Freeze',

            description:
                'Lowers the temperature (-400 °C/s, minimum -273 °C).'
        },

        erase: {

            name: 'Erase',

            shortName: 'Erase',

            description:
                'Removes particles and terrain under the brush.'
        },

        explosion: {

            name: 'Explosion',

            shortName: 'Blast',

            description:
                'One explosion per click: breaks terrain, ' +
                'pushes objects and generates heat.'
        },

        shotgun: {

            name: 'Shotgun',

            shortName: 'Shotgun',

            description:
                'Fires a spread of pellets that break rock. ' +
                'A smaller brush produces a narrower spread.'
        },

        ar15: {

            name: 'AR-15',

            shortName: 'AR-15',

            description:
                'Automatic plasma rifle that breaks rock. ' +
                'Brush size determines projectile power.'
        }
    },


    // ==================================================
    // ELEMENT DESCRIPTION TEMPLATES
    // ==================================================

    descriptions: {

        place: 'Places {name} ({temp} °C).',

        spawn: 'Generates {name} at {temp} °C.'
    },


    // ==================================================
    // ELEMENTS
    // ==================================================

    elements: {

        // SOLIDS

        rock: {

            name: 'Limestone',

            shortName: 'Limestone'
        },

        deep_rock: {

            name: 'Granite',

            shortName: 'Granite'
        },

        ore: {

            name: 'Iron ore',

            shortName: 'Ore'
        },

        crystal: {

            name: 'Quartz',

            shortName: 'Quartz'
        },

        ice: {

            name: 'Ice',

            shortName: 'Ice'
        },

        basalt: {

            name: 'Basalt',

            shortName: 'Basalt'
        },

        obsidian: {

            name: 'Obsidian',

            shortName: 'Obsid.'
        },

        glass: {

            name: 'Glass',

            shortName: 'Glass'
        },

        wood: {

            name: 'Wood',

            shortName: 'Wood'
        },

        iron: {

            name: 'Iron',

            shortName: 'Iron'
        },

        dry_ice: {

            name: 'Dry ice',

            shortName: 'Dry ice'
        },


        // LIQUIDS

        water: {

            name: 'Water',

            shortName: 'Water'
        },

        brine: {

            name: 'Salt water',

            shortName: 'Brine'
        },

        lava: {

            name: 'Lava',

            shortName: 'Lava'
        },

        acid: {

            name: 'Hydrochloric acid',

            shortName: 'Acid'
        },

        oil: {

            name: 'Oil',

            shortName: 'Oil'
        },

        molten_iron: {

            name: 'Molten iron',

            shortName: 'M. iron'
        },

        molten_glass: {

            name: 'Molten glass',

            shortName: 'M. glass'
        },


        // POWDERS

        sand: {

            name: 'Sand',

            shortName: 'Sand'
        },

        ash: {

            name: 'Ash',

            shortName: 'Ash'
        },

        salt: {

            name: 'Salt',

            shortName: 'Salt'
        },


        // GASES

        steam: {

            name: 'Steam',

            shortName: 'Steam'
        },

        smoke: {

            name: 'Smoke',

            shortName: 'Smoke'
        },

        fire: {

            name: 'Fire',

            shortName: 'Fire'
        },

        co2: {

            name: 'Carbon dioxide',

            shortName: 'CO₂'
        },

        hydrogen: {

            name: 'Hydrogen',

            shortName: 'Hydrogen'
        },

        acid_gas: {

            name: 'Acid gas (HCl)',

            shortName: 'Acid gas'
        }
    }
};