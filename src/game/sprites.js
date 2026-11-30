// =====================================================================
// SPRITES
// =====================================================================
// Los PNG de src/assets/sprites/ se recortaron de las hojas originales
// (src/assets/raw/) sacando el fondo y reduciéndolos a su tamaño de
// pixel art (1 píxel del sprite = 1 píxel del juego). Se dibujan con
// filtro "nearest" para que se vean nítidos.
//
//   personaje: player_side_a (mira a la derecha), player_walk1/2, ...
//   enemigo:   enemy_walk1..3 (derecha), enemy_atk1..4, enemy_die1/2
//   arma:      weapon (apunta a la derecha), weapon_fire (fogonazo)
//
// El tanque del arma se recolorea con el color del elemento elegido
// (getWeaponTexture), así se ve qué está cargado.
// =====================================================================

import { Assets, Texture } from 'pixi.js';

const urls = import.meta.glob('../assets/sprites/*.png', {
    eager: true,
    query: '?url',
    import: 'default'
});

export const TEX = {};
const images = {};

export async function loadSprites() {
    const entries = Object.entries(urls);

    await Promise.all(entries.map(async ([path, url]) => {
        const name = path.split('/').pop().replace('.png', '');
        const texture = await Assets.load(url);
        texture.source.scaleMode = 'nearest';
        TEX[name] = texture;

        // Imagen original (ImageBitmap) para poder recolorearla
        images[name] = texture.source.resource;
    }));
}

// -------------------------------------
// ARMA CON EL TANQUE DEL COLOR DEL ELEMENTO
// -------------------------------------

const weaponCache = new Map();

function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;

    if (max !== min) {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h /= 6;
    }

    return [h, s, l];
}

export function getWeaponTexture(color) {
    const key = color >>> 0;
    if (weaponCache.has(key)) return weaponCache.get(key);

    const img = images.weapon;
    if (!img) return TEX.weapon;

    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);

    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;

    const tr = (color >> 16) & 255;
    const tg = (color >> 8) & 255;
    const tb = color & 255;

    // El tanque es la zona de arriba a la izquierda con verde brillante
    const tankMaxX = Math.round(img.width * 0.45);
    const tankMaxY = Math.round(img.height * 0.75);

    for (let y = 0; y < tankMaxY; y++) {
        for (let x = 0; x < tankMaxX; x++) {
            const i = (y * img.width + x) * 4;
            if (px[i + 3] === 0) continue;

            const [h, s, l] = rgbToHsl(px[i], px[i + 1], px[i + 2]);

            // verde/lima saturado y claro = líquido del tanque
            if (h > 0.15 && h < 0.45 && s > 0.45 && l > 0.3) {
                const shade = Math.min(1.35, l / 0.5);
                px[i] = Math.min(255, tr * shade);
                px[i + 1] = Math.min(255, tg * shade);
                px[i + 2] = Math.min(255, tb * shade);
            }
        }
    }

    ctx.putImageData(data, 0, 0);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = 'nearest';
    weaponCache.set(key, texture);
    return texture;
}
