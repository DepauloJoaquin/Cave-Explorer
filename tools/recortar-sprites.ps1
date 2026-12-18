# =====================================================================
# Recorta las hojas de sprites de src/assets/raw/ en PNG individuales
# (src/assets/sprites/), sacando el fondo gris y reduciéndolos a su
# tamaño de pixel art. Usa SpriteTool.cs (C#, sin dependencias).
#
#   powershell -ExecutionPolicy Bypass -File tools\recortar-sprites.ps1
#
# Para cambiar un sprite: reemplazar la hoja en src/assets/raw/ y, si
# cambió la posición de los cuadros, ajustar los rectángulos de abajo
# (x, y, ancho, alto en píxeles de la hoja original). Con
#   [SpriteTool]::Analyze("hoja.jpg", 26, 14, 2000)
# se listan los rectángulos que detecta automáticamente.
# =====================================================================

$root = Split-Path $PSScriptRoot -Parent
Add-Type -Path "$PSScriptRoot\SpriteTool.cs" -ReferencedAssemblies System.Drawing

$raw = "$root\src\assets\raw"
$out = "$root\src\assets\sprites"
New-Item -ItemType Directory -Force $out | Out-Null

$jobs = @(
  @('arma.jpg','weapon',      92,112,367,234, (1/14)),
  @('arma.jpg','weapon_fire', 467,496,385,183,(1/14)),
  @('enemigo.jpg','enemy_front', 367,71,268,250,(1/8)),
  @('enemigo.jpg','enemy_back',  717,71,270,250,(1/8)),
  @('enemigo.jpg','enemy_side_a',1075,71,217,250,(1/8)),
  @('enemigo.jpg','enemy_side_b',1392,71,245,250,(1/8)),
  @('enemigo.jpg','enemy_front2',271,408,275,250,(1/8)),
  @('enemigo.jpg','enemy_walk1', 672,408,303,254,(1/8)),
  @('enemigo.jpg','enemy_walk2', 1058,412,284,246,(1/8)),
  @('enemigo.jpg','enemy_walk3', 1437,412,304,242,(1/8)),
  @('enemigo.jpg','enemy_atk1',  67,783,294,249,(1/8)),
  @('enemigo.jpg','enemy_atk2',  409,779,320,258,(1/8)),
  @('enemigo.jpg','enemy_atk3',  747,783,334,249,(1/8)),
  @('enemigo.jpg','enemy_atk4',  1101,783,310,249,(1/8)),
  @('enemigo.jpg','enemy_die1',  1417,879,249,158,(1/8)),
  @('enemigo.jpg','enemy_die2',  1703,890,256,149,(1/8)),
  @('personaje.jpg','player_front',491,56,163,272,(1/8)),
  @('personaje.jpg','player_back', 788,56,163,272,(1/8)),
  @('personaje.jpg','player_side_a',1109,56,140,272,(1/8)),
  @('personaje.jpg','player_side_b',1416,56,141,272,(1/8)),
  @('personaje.jpg','player_walk_front',384,380,169,285,(1/8)),
  @('personaje.jpg','player_walk_back',760,381,168,284,(1/8)),
  @('personaje.jpg','player_walk1',1131,381,162,284,(1/8)),
  @('personaje.jpg','player_walk2',1501,381,158,284,(1/8)),
  @('medkit.jpg','medkit_big',     733,503,255,184,(1/8)),
  @('medkit.jpg','medkit_small',   1152,532,138,114,(1/8)),
  @('medkit.jpg','medkit_small_glow',1518,530,138,116,(1/8),60),
  @('medkit.jpg','medkit_flash',   416,803,260,226,(1/8)),
  @('medkit.jpg','medkit_bubbles', 773,803,251,217,(1/8)),
  @('medkit.jpg','medkit_splash_green',1115,878,212,144,(1/8)),
  @('medkit.jpg','medkit_splash_blue', 1424,870,202,144,(1/8)),
  @('medkit.jpg','medkit_icon',    1733,857,159,155,(1/8)),
  # Escarabajo de ácido (miran a la derecha; el juego los da vuelta)
  @('escarabajo_acido.jpg','beetle_front', 293,70,299,255,(1/8)),
  @('escarabajo_acido.jpg','beetle_back',  716,70,242,250,(1/8)),
  @('escarabajo_acido.jpg','beetle_side',  1088,71,270,249,(1/8)),
  @('escarabajo_acido.jpg','beetle_walk1', 1092,412,258,250,(1/8)),
  @('escarabajo_acido.jpg','beetle_walk2', 1475,412,275,250,(1/8)),
  @('escarabajo_acido.jpg','beetle_walk3', 417,792,263,241,(1/8)),
  @('escarabajo_acido.jpg','beetle_atk1',  762,767,319,269,(1/8)),
  @('escarabajo_acido.jpg','beetle_atk2',  1158,767,292,266,(1/8)),
  @('escarabajo_acido.jpg','beetle_spit',  1440,860,160,130,(1/8)),
  @('escarabajo_acido.jpg','beetle_die',   1648,854,293,182,(1/8)),
  # Levitador celeste (de frente; flota)
  @('levitador_celeste.jpg','lev_idle1', 84,87,157,234,(1/7)),
  @('levitador_celeste.jpg','lev_idle2', 325,87,162,234,(1/7)),
  @('levitador_celeste.jpg','lev_idle3', 567,87,158,234,(1/7)),
  @('levitador_celeste.jpg','lev_idle4', 817,87,150,233,(1/7)),
  @('levitador_celeste.jpg','lev_idle5', 1052,87,144,233,(1/7)),
  @('levitador_celeste.jpg','lev_move1', 88,432,149,248,(1/7)),
  @('levitador_celeste.jpg','lev_move2', 321,433,170,255,(1/7)),
  @('levitador_celeste.jpg','lev_move3', 579,433,135,255,(1/7)),
  @('levitador_celeste.jpg','lev_move4', 816,433,147,239,(1/7)),
  @('levitador_celeste.jpg','lev_move5', 1059,433,133,230,(1/7)),
  @('levitador_celeste.jpg','lev_move6', 1291,433,138,247,(1/7)),
  @('levitador_celeste.jpg','lev_move7', 1532,433,135,230,(1/7)),
  @('levitador_celeste.jpg','lev_move8', 1766,433,134,231,(1/7)),
  @('levitador_celeste.jpg','lev_dash',  783,801,183,213,(1/7)),
  @('levitador_celeste.jpg','lev_atk1',  1325,883,163,175,(1/7)),
  @('levitador_celeste.jpg','lev_atk2',  1054,883,235,175,(1/7)),
  @('levitador_celeste.jpg','lev_die1',  1529,870,176,188,(1/7)),
  @('levitador_celeste.jpg','lev_die2',  1741,904,192,154,(1/7))
)

foreach ($j in $jobs) {
  # 8º valor opcional: tolerancia del fondo (más alta = saca más halo)
  $tol = if ($j.Count -gt 7) { $j[7] } else { 26 }
  [SpriteTool]::Export("$raw\$($j[0])", $j[2], $j[3], $j[4], $j[5], $j[6], "$out\$($j[1]).png", $tol)
  Write-Host "ok  $($j[1]).png"
}
