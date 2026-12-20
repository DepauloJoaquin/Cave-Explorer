import {
    AppState,
    getAppState
} from '../appState.js';


// ==================================================
// KEYBOARD POLICY
// ==================================================

export function isEditableTarget(target) {

    if (!(target instanceof HTMLElement)) {

        return false;
    }

    return Boolean(

        target.closest(

            'input, textarea, select, ' +
            '[contenteditable]:not([contenteditable="false"])'
        )
    );
}


export function hasCommandModifier(event) {

    return event.ctrlKey

        || event.altKey

        || event.metaKey;
}


export function isCinematicMode() {

    return document.body.classList.contains(
        'cinematic-mode'
    );
}


export function canHandleKeyboard(
    event,
    {
        states = [AppState.PLAYING],
        allowRepeat = false,
        allowModifiers = false,
        allowEditable = false,
        allowCinematic = true
    } = {}
) {

    if (event.defaultPrevented) return false;

    if (!states.includes(getAppState())) {

        return false;
    }

    if (!allowRepeat && event.repeat) {

        return false;
    }

    if (!allowModifiers && hasCommandModifier(event)) {

        return false;
    }

    if (!allowEditable && isEditableTarget(event.target)) {

        return false;
    }

    if (!allowCinematic && isCinematicMode()) {

        return false;
    }

    return true;
}