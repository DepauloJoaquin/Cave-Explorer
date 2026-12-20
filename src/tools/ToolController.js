import {
    TOOLS,
    TOOL_GROUPS
} from './tools.js';


export const ToolChangeType = Object.freeze({

    SELECTION: 'selection',

    RADIUS: 'radius'
});


const MIN_RADIUS = 8;

const MAX_RADIUS = 96;

const DEFAULT_RADIUS = 24;


export class ToolController {

    constructor() {

        this._active = TOOLS.find(
            tool => tool.id === 'element:water'
        ) ?? TOOLS[0] ?? null;

        this._radius = DEFAULT_RADIUS;

        this._listeners = new Set();
    }


    // ==================================================
    // GETTERS
    // ==================================================

    get active() {

        return this._active;
    }


    get radius() {

        return this._radius;
    }


    get tools() {

        return TOOLS;
    }


    get groups() {

        return TOOL_GROUPS;
    }


    // ==================================================
    // TOOL QUERIES
    // ==================================================

    getToolById(id) {

        return TOOLS.find(
            tool => tool.id === id
        ) ?? null;
    }


    getToolsByGroup(groupId) {

        return TOOLS.filter(
            tool => tool.group === groupId
        );
    }


    getOrderedTools() {

        return TOOL_GROUPS.flatMap(
            group => this.getToolsByGroup(group.id)
        );
    }


    // ==================================================
    // SELECTION
    // ==================================================

    select(tool) {

        if (!tool) return false;

        const registeredTool =
            this.getToolById(tool.id);

        if (!registeredTool) return false;

        const previous = this._active;

        this._active = registeredTool;

        this.notify({

            type: ToolChangeType.SELECTION,

            current: this._active,

            previous
        });

        return true;
    }


    selectById(id) {

        return this.select(
            this.getToolById(id)
        );
    }


    cycle(step) {

        if (!Number.isInteger(step)) {

            return null;
        }

        const tools = this.getOrderedTools();

        if (!tools.length) return null;

        const index = tools.findIndex(

            tool => tool.id === this._active?.id
        );

        const nextIndex =

            ((index + step) % tools.length

            + tools.length) % tools.length;

        const next = tools[nextIndex];

        this.select(next);

        return next;
    }


    // ==================================================
    // BRUSH RADIUS
    // ==================================================

    setRadius(value) {

        if (!Number.isFinite(value)) {

            return false;
        }

        const next = Math.max(

            MIN_RADIUS,

            Math.min(MAX_RADIUS, value)
        );

        if (next === this._radius) {

            return false;
        }

        const previous = this._radius;

        this._radius = next;

        this.notify({

            type: ToolChangeType.RADIUS,

            current: this._radius,

            previous
        });

        return true;
    }


    changeRadius(delta) {

        return this.setRadius(

            this._radius + delta
        );
    }


    // ==================================================
    // OBSERVER
    // ==================================================

    subscribe(listener) {

        if (typeof listener !== 'function') {

            throw new TypeError(
                'ToolController listener must be a function.'
            );
        }

        this._listeners.add(listener);

        return () => {

            this._listeners.delete(listener);
        };
    }


    notify(event) {

        for (const listener of this._listeners) {

            listener(event);
        }
    }


    // ==================================================
    // LIFECYCLE
    // ==================================================

    destroy() {

        this._listeners.clear();
    }
}