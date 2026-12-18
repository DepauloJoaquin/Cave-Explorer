// =====================================================================
// ANIMACIONES DE EFECTOS (pixelfx)
// =====================================================================
// Los efectos (explosión, chispas, ácido, curación, teletransporte...)
// salen de la librería pixelfx y se exportan como sprite sheets
// recortados con `node tools/export-vfx.mjs` (src/assets/vfx/).
//
//   vfx.spawn('explosion', x, y, { scale, rotation, follow })
//
// Además de la animación, cada efecto puede dar una luz (lighting) y
// un "hit-stop": congelar el juego unos milisegundos al golpear, que es
// lo que hace que un impacto se sienta con peso.
//
// OPTIMIZACIÓN: los sprites se reciclan (no se crean ni destruyen en
// cada efecto) y hay un máximo de efectos a la vez.
// =====================================================================

import { Container, Sprite, Texture, Rectangle, Assets } from 'pixi.js';
import manifest from '../assets/vfx/vfx.json';

const urls = import.meta.glob('../assets/vfx/*.png', {
    eager: true,
    query: '?url',
    import: 'default'
});

const ANIMS = {};

export async function loadVfx() {
    await Promise.all(Object.entries(manifest).map(async ([name, m]) => {
        const url = urls[`../assets/vfx/${m.file}`];
        if (!url) return;
        const base = await Assets.load(url);
        base.source.scaleMode = 'nearest';

        const textures = [];
        for (let i = 0; i < m.frames; i++) {
            const x = (i % m.cols) * m.frameW;
            const y = Math.floor(i / m.cols) * m.frameH;
            textures.push(new Texture({ source: base.source, frame: new Rectangle(x, y, m.frameW, m.frameH) }));
        }

        ANIMS[name] = {
            ...m,
            textures,
            anchorX: m.pivotX / m.frameW,
            anchorY: m.pivotY / m.frameH,
            duration: m.frames / m.fps
        };
    }));
}

export function getAnim(name) {
    return ANIMS[name] ?? null;
}

// Luz que da cada efecto (se apaga a lo largo de `time` segundos)
const LIGHTS = {
    explosion: { color: 0xff8a2a, radius: 200, intensity: 1, time: 0.7 },
    spark: { color: 0xffb050, radius: 55, intensity: 0.7, time: 0.15 },
    impact: { color: 0xffc06a, radius: 60, intensity: 0.6, time: 0.18 },
    muzzle: { color: 0xffc23d, radius: 70, intensity: 0.75, time: 0.1 },
    acid: { color: 0x9dff2a, radius: 70, intensity: 0.55, time: 0.9 },
    poof: { color: 0xa8e04a, radius: 70, intensity: 0.45, time: 0.4 },
    heal: { color: 0x7ee88a, radius: 120, intensity: 0.9, time: 1.4 },
    warp: { color: 0x8ae8ff, radius: 170, intensity: 1, time: 2.2 }
};

const MAX_ACTIVE = 48;

class VfxManager {
    constructor() {
        this.layer = new Container();
        this.active = [];
        this.pool = [];
        this.enabled = true;
        this.freeze = 0;          // hit-stop pendiente (segundos)
        this.hitStopEnabled = true;
    }

    // Efecto nuevo. opts: scale, rotation, flip, speed, tint, follow(fx)
    spawn(name, x, y, opts = {}) {
        if (!this.enabled) return null;
        const anim = ANIMS[name];
        if (!anim) return null;

        // Demasiados a la vez: se recicla el más viejo
        if (this.active.length >= MAX_ACTIVE) this.remove(0);

        const sprite = this.pool.pop() ?? new Sprite();
        sprite.texture = anim.textures[0];
        sprite.anchor.set(anim.anchorX, anim.anchorY);
        sprite.position.set(Math.round(x), Math.round(y));
        sprite.rotation = opts.rotation ?? 0;
        const s = opts.scale ?? 1;
        sprite.scale.set(opts.flip ? -s : s, s);
        sprite.tint = opts.tint ?? 0xffffff;
        sprite.alpha = opts.alpha ?? 1;
        sprite.visible = true;
        this.layer.addChild(sprite);

        const def = LIGHTS[name];
        const fx = {
            name,
            anim,
            sprite,
            t: 0,
            speed: opts.speed ?? 1,
            follow: opts.follow ?? null,
            light: def && opts.light !== false
                ? { x, y, color: def.color, radius: def.radius * Math.max(0.6, s), intensity: def.intensity, base: def.intensity, time: def.time }
                : null
        };
        this.active.push(fx);
        return fx;
    }

    remove(index) {
        const fx = this.active[index];
        this.active.splice(index, 1);
        this.layer.removeChild(fx.sprite);
        this.pool.push(fx.sprite);
    }

    // Congelar el juego `seconds` (si está activado en el menú)
    hitStop(seconds) {
        if (!this.hitStopEnabled) return;
        this.freeze = Math.min(0.15, Math.max(this.freeze, seconds));
    }

    update(dt) {
        for (let k = this.active.length - 1; k >= 0; k--) {
            const fx = this.active[k];
            const anim = fx.anim;
            fx.t += dt * fx.speed;

            let frame = Math.floor(fx.t * anim.fps);
            if (anim.loop) {
                frame %= anim.frames;
            } else if (frame >= anim.frames) {
                this.remove(k);
                continue;
            }

            fx.sprite.texture = anim.textures[frame];
            if (fx.follow) fx.follow(fx);

            if (fx.light) {
                fx.light.x = fx.sprite.x;
                fx.light.y = fx.sprite.y - 12 * Math.abs(fx.sprite.scale.y);
                const f = 1 - fx.t / fx.light.time;
                fx.light.intensity = f > 0 ? fx.light.base * Math.sqrt(f) : 0;
            }
        }
    }

    collectLights(out) {
        for (const fx of this.active) {
            if (fx.light && fx.light.intensity > 0.02) out.push(fx.light);
        }
        return out;
    }

    reset() {
        while (this.active.length) this.remove(this.active.length - 1);
        this.freeze = 0;
    }
}

export const vfx = new VfxManager();
