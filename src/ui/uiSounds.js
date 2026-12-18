// =====================================================================
// SONIDOS DE LA INTERFAZ
// =====================================================================
// Un solo juego de "escuchas" para TODA la página (delegación de
// eventos): cualquier botón, pestaña, interruptor, lista o slider que
// exista ahora o se agregue después suena solo, sin tocar su código.
//
//   pasar el mouse      ui_hover        (una vez por elemento)
//   click en un botón   ui_click        (o el de data-sound="...")
//   pestaña             ui_tab
//   interruptor         ui_toggle_on / ui_toggle_off
//   lista (select)      ui_select
//   slider              ui_slider       (más agudo cuanto más alto)
//
// data-sound="none" en un botón lo deja mudo (lo usan los botones que
// ya hacen su propio sonido, como elegir un elemento -> 'select').
// Los sonidos de interfaz van por su propio bus: suenan en pausa.
// =====================================================================

import { sound } from '../audio/sound.js';

const HOVERABLE = 'button, select, input[type="range"], input[type="checkbox"], [role="tab"]';

let hovered = null;

export function setupUiSounds() {
    document.addEventListener('pointerover', (event) => {
        const el = event.target.closest?.(HOVERABLE);
        if (!el || el === hovered || el.disabled) return;
        hovered = el;
        if (el.dataset.sound === 'none' && el.dataset.hover !== 'on') return;
        sound.play('ui_hover', { pitch: 0.94 + Math.random() * 0.12 });
    });

    document.addEventListener('pointerout', (event) => {
        if (hovered && !hovered.contains(event.relatedTarget)) hovered = null;
    });

    // Fase de captura: suena antes de que el botón haga lo suyo (p. ej.
    // el botón de silenciar todavía puede sonar al apretarlo)
    document.addEventListener('click', (event) => {
        const el = event.target.closest?.('button');
        if (!el || el.disabled) return;
        const kind = el.dataset.sound;
        if (kind === 'none') return;
        if (el.getAttribute('role') === 'tab') sound.play('ui_tab');
        else sound.play(kind || 'ui_click', { pitch: 0.97 + Math.random() * 0.06 });
    }, true);

    document.addEventListener('change', (event) => {
        const t = event.target;
        if (t.type === 'checkbox') sound.play(t.checked ? 'ui_toggle_on' : 'ui_toggle_off');
        else if (t.tagName === 'SELECT') sound.play('ui_select');
    }, true);

    document.addEventListener('input', (event) => {
        const t = event.target;
        if (t.type !== 'range') return;
        const min = Number(t.min) || 0;
        const max = Number(t.max) || 1;
        const f = (Number(t.value) - min) / (max - min || 1);
        sound.play('ui_slider', { pitch: 0.7 + f * 0.8 });
    }, true);
}
