# Sonidos y música del juego

Todos los archivos se generaron con **Soundza** (soundza.com) y se procesaron con
`tools/process-audio.mjs`. Casi todos son generados por IA; el ambiente de la cueva
(`ambient_cave`) es "Cave Room Tone 3" del catálogo de Soundza. Licencia: uso libre,
también comercial, sin atribución obligatoria (se agradece un link a soundza.com si
publicás el juego). No redistribuir los archivos sueltos.

## Cómo funciona

- `src/assets/sfx/<nombre>.wav` → efecto `<nombre>` (`sound.play('nombre')`).
- Variantes: `step.wav`, `step-2.wav`, `step-3.wav`... se elige una al azar sin repetir.
- `src/assets/music/` → temas: `music_explore*.wav` (se alternan) y `music_combat.wav`.
- Si falta un archivo, suena la versión sintetizada de `src/audio/sound.js` (no se rompe nada).
- Mezcla (volumen, cooldown, voces, prioridad, bus) en `SOUND_META` / `LOOP_META` de `sound.js`.

## Agregar o cambiar un sonido

1. Descargar el `.wav` original con el nombre del sonido a una carpeta (p. ej. `raw/`).
2. `node tools/process-audio.mjs raw` → recorta silencios, pasa a mono, iguala volumen,
   arma los loops sin corte y escribe WAV 16 bits en `src/assets/sfx` y `src/assets/music`.
3. Opcional: `node tools/process-audio.mjs raw salida/` para probar sin tocar el juego.

## Lista

| Grupo | Sonidos |
|---|---|
| Armas (click izq.) | gun_shotgun, gun_pump, gun_ar15 (mp3 de la carpeta `sonds/`, recortados en `SOUND_META`) |
| Rotura por material | break_glass, break_crystal, break_ice (también hielo seco), break_wood, break_metal (hierro y veta), break_obsidian — ×2 cada uno, IA. La roca, el granito y el basalto usan `dig` |
| Escopeta | shotgun_blast (×3: dos grabaciones reales "20 Gauge Shotgun Shot" y "Shotgun Shot Tonal" + una IA), shotgun_pump (×2), shell_drop (×2), pellet_hit (×3) |
| Láser | cutter_shot (×3, pincel normal), laser_heavy (×2, pincel grande), cutter (loop; más grave con más potencia) |
| Arma | shoot_liquid, shoot_lava, shoot_acid, shoot_powder, shoot_gas, shoot_solid, shoot_grenade, cutter_shot, beam_zap (encendido de rayo), impact_solid, explosion (×2), dig (×2), select |
| Loops del arma/jugador | jetpack, cutter, beam_heat, beam_cold, beam_erase, stream (cambia de tono según líquido/polvo/gas) |
| Jugador | step (×4), land, player_hurt, low_health, player_death, respawn, pickup_big, pickup_small, game_over (cierre al morir, bus de música) |
| Criaturas | enemy_spawn, enemy_growl (×3), enemy_spit, spit_splat, enemy_hurt (×2), enemy_screech (al verte), enemy_death, enemy_bite |
| Reacciones | react_wet, react_burn, react_freeze, react_corrode, react_sticky, react_blind, react_float, react_hit |
| Mundo | sizzle, drip (×3), torch (loop), lava_near (loop) |
| Ambiente (capas) | ambient_cave (tono de cueva, loop 40 s), ambient_wind (viento de túnel real "Indoor Wind Howl", loop con ráfagas) |
| Ambiente (sucesos lejanos cada 7–18 s) | amb_pebbles, amb_rockfall, amb_creak, amb_trickle, amb_rumble, amb_creature (×2 c/u salvo trickle): paneados, filtrados por distancia y con eco |
| Interfaz | ui_hover, ui_click, ui_tab, ui_toggle_on/off, ui_slider, ui_select, ui_open, ui_close, ui_back, ui_zoom, ui_save (Shift+número), ui_panel (T, F10, pantalla completa) |
| Música | music_explore, music_explore-2 (alternan cada 2 vueltas), music_combat (entra cuando las criaturas te ven) |

## Opciones (menú de pausa → Sonido)

Volumen general, música, efectos, ambiente e interfaz · silenciar (N) · música de fondo ·
música dinámica de combate · estéreo posicional · eco de la cueva (reverberación) · sonar en segundo plano · tope de sonidos
simultáneos · botón "Probar sonido".
