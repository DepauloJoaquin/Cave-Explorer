export const AppState = Object.freeze({

    BOOT: 'boot',
    MAIN_MENU: 'main_menu',
    LOADING: 'loading',
    TUTORIAL: 'tutorial',
    PLAYING: 'playing',
    PAUSED: 'paused',
    INVENTORY: 'inventory',
    ERROR: 'error'
});


const allowedTransitions = {

    [AppState.BOOT]: new Set([
        AppState.MAIN_MENU,
        AppState.ERROR
    ]),

    [AppState.MAIN_MENU]: new Set([
        AppState.LOADING
    ]),

    [AppState.LOADING]: new Set([
        AppState.TUTORIAL,
        AppState.PLAYING,
        AppState.MAIN_MENU,
        AppState.ERROR
    ]),

    [AppState.TUTORIAL]: new Set([
        AppState.PLAYING,
        AppState.ERROR
    ]),

    [AppState.PLAYING]: new Set([
        AppState.PAUSED,
        AppState.INVENTORY,
        AppState.MAIN_MENU,
        AppState.ERROR
    ]),

    [AppState.PAUSED]: new Set([
        AppState.PLAYING,
        AppState.MAIN_MENU
    ]),

    [AppState.INVENTORY]: new Set([
        AppState.PLAYING,
        AppState.MAIN_MENU,
        AppState.ERROR
    ]),

    [AppState.ERROR]: new Set([
        AppState.MAIN_MENU
    ])
};


let currentState = AppState.BOOT;


const listeners = new Set();


// ==================================================
// STATE QUERIES
// ==================================================

export function getAppState() {

    return currentState;
}


export function isAppState(state) {

    return currentState === state;
}


export function canTransitionTo(nextState) {

    return allowedTransitions[currentState]?.has(
        nextState
    ) ?? false;
}


// ==================================================
// STATE TRANSITIONS
// ==================================================

export function setAppState(nextState) {

    if (currentState === nextState) return false;

    if (!canTransitionTo(nextState)) {

        console.warn(
            `Invalid transition: ${currentState} -> ${nextState}`
        );

        return false;
    }

    const previousState = currentState;

    currentState = nextState;

    notifyListeners(
        currentState,
        previousState
    );

    return true;
}


// ==================================================
// OBSERVER
// ==================================================

export function onAppStateChange(listener) {

    listeners.add(listener);

    return () => listeners.delete(listener);
}


function notifyListeners(current, previous) {

    for (const listener of listeners) {

        listener(current, previous);
    }
}