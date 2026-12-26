import * as THREE from "three";
import { PLACES, type Room } from "@/lib/rooms";

/**
 * Отражения в комнатах: в плитке, ламинате, дверях и мебели видны лампы, стены и окна той комнаты, где стоит человек.
 * Комната снимается во все стороны один раз, при входе, по одной стороне за кадр — рывка нет. Дальше это одно чтение
 * картинки на точку. Зал отражается по-своему (shaders.ts), двор не блестит.
 */
const SIZE = 192;
const FADE_MS = 260;
const uniforms = {
  roomCube: { value: null as THREE.CubeTexture | null },
  cubeAt: { value: new THREE.Vector3() },
  cubeMin: { value: new THREE.Vector3() },
  cubeMax: { value: new THREE.Vector3() },
  cubeOn: { value: 0 },
  /** идёт съёмка: лампы и экраны ярче белого, иначе в отражении они не отличаются от стен */
  shooting: { value: 0 },
};

/** Сколько отражает материал: прямо, под скользящим углом, и насколько размыто. Имена — ключи материалов в venue-rooms.ts и venue-corridor.ts */
const SHINE: Record<string, [number, number, number]> = {
  "r-tile30": [0.05, 0.5, 1.4],
  "r-tile33": [0.05, 0.5, 1.4],
  "r-tile60": [0.05, 0.55, 1.2],
  "r-wtile": [0.05, 0.4, 1.6],
  "r-metro": [0.05, 0.4, 1.8],
  "r-marble": [0.06, 0.62, 0.8],
  "r-veined": [0.06, 0.6, 0.9],
  "r-wc": [0.06, 0.6, 0.9],
  "r-laminate": [0.035, 0.42, 2.4],
  "r-boards": [0.03, 0.34, 2.8],
  "r-wood": [0.035, 0.36, 2.6],
  "r-mirror": [0.92, 0, 0],
  door: [0.045, 0.42, 2.2],
  seat: [0.02, 0.22, 3.4],
  oak: [0.03, 0.3, 2.4],
  metro: [0.04, 0.4, 1.8],
  plain: [0.035, 0.3, 2.8],
};

/** Дописать блеск: at — точка в мире. Поверхности других комнат этого снимка не отражают */
export function glossy(sh: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }, key: string, at: string) {
  const s = SHINE[key];
  Object.assign(sh.uniforms, { shooting: uniforms.shooting });
  if (s) Object.assign(sh.uniforms, uniforms);
  const f = (n: number) => n.toFixed(3);
  sh.fragmentShader = sh.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform float shooting;
${s ? "uniform samplerCube roomCube; uniform vec3 cubeAt; uniform vec3 cubeMin; uniform vec3 cubeMax; uniform float cubeOn;" : ""}`,
    )
    .replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
${
  s
    ? `if (cubeOn > 0.) {
  vec3 gN = normalize(cross(dFdx(${at}), dFdy(${at}))), gE = normalize(cameraPosition - ${at});
  if (dot(gN, gE) < 0.) gN = -gN;
  vec3 far = max(cubeMin - ${at}, ${at} - cubeMax);
  float own = cubeOn * (1. - smoothstep(.12, .3, max(far.x, max(far.y, far.z))));
  if (own > 0.) {
    vec3 gR = reflect(-gE, gN), safe = mix(vec3(1e-4), gR, step(1e-4, abs(gR)));
    vec3 hit = max((cubeMin - ${at}) / safe, (cubeMax - ${at}) / safe);
    float t = max(min(hit.x, min(hit.y, hit.z)), 0.);
    float graze = 1. - max(dot(gN, gE), 0.);
    float k = own * (${f(s[0])} + ${f(s[1])} * graze * graze * graze * graze);
    gl_FragColor.rgb = gl_FragColor.rgb * (1. - k * .6) + textureLod(roomCube, ${at} + gR * t - cubeAt, ${f(s[2])}).rgb * k;
  }
}`
    : ""
}
if (shooting > .5) gl_FragColor.rgb *= 1. + 5. * smoothstep(.86, .99, min(gl_FragColor.r, min(gl_FragColor.g, gl_FragColor.b)));`,
    );
}

export type Reflections = {
  /** at — где человек; only — показать на время съёмки одно помещение, вернёт, как всё вернуть. true — нужен ещё кадр */
  step(renderer: THREE.WebGLRenderer, scene: THREE.Scene, at: THREE.Vector3, ms: number, only: (r: Room) => (() => void) | null): boolean;
  /** свет переключили — снять заново */
  refresh(): void;
  dispose(): void;
};

export function createReflections(): Reflections {
  const make = () => new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter });
  let [front, back] = [make(), make()];
  const eyes = new THREE.CubeCamera(0.08, 40, back);
  let room: Room | null = null;
  let shown: Room | null = null;
  let face = 6;
  let stale = false;
  return {
    step(renderer, scene, at, ms, only) {
      const now = PLACES.find((r) => at.x > r.x0 && at.x < r.x1 && at.z > r.z0 && at.z < r.z1 && at.y > r.y - 0.2 && at.y < r.y + r.h) ?? room;
      if (now && (now.part === "yard" || now.part === "back")) return false;
      if (now && (now !== room || (stale && face > 5))) {
        [room, face, stale] = [now, 0, false];
        eyes.position.set((now.x0 + now.x1) / 2, now.y + Math.min(1.5, now.h * 0.55), (now.z0 + now.z1) / 2);
        eyes.updateMatrixWorld(true);
      }
      if (room && face < 6) {
        const back2front = only(room);
        if (!back2front) return false; // модель ещё не пришла
        if (eyes.coordinateSystem !== renderer.coordinateSystem) {
          eyes.coordinateSystem = renderer.coordinateSystem;
          eyes.updateCoordinateSystem();
          eyes.updateMatrixWorld(true);
        }
        const was = [uniforms.cubeOn.value, renderer.shadowMap.needsUpdate] as const;
        uniforms.cubeOn.value = 0;
        uniforms.shooting.value = 1;
        renderer.shadowMap.needsUpdate = false;
        back.texture.generateMipmaps = face === 5;
        renderer.setRenderTarget(back, face);
        renderer.clear();
        renderer.render(scene, eyes.children[face] as THREE.PerspectiveCamera);
        renderer.setRenderTarget(null);
        [uniforms.cubeOn.value, renderer.shadowMap.needsUpdate] = was;
        uniforms.shooting.value = 0;
        back2front();
        if (++face === 6) {
          [front, back] = [back, front];
          if (shown !== room) uniforms.cubeOn.value = 0;
          shown = room;
          uniforms.roomCube.value = front.texture;
          uniforms.cubeAt.value.copy(eyes.position);
          uniforms.cubeMin.value.set(room.x0, room.y, room.z0);
          uniforms.cubeMax.value.set(room.x1, room.y + room.h, room.z1);
        }
        return true;
      }
      if (!shown || uniforms.cubeOn.value >= 1) return false;
      uniforms.cubeOn.value = Math.min(1, uniforms.cubeOn.value + ms / FADE_MS);
      return true;
    },
    refresh: () => void (stale = true),
    dispose() {
      uniforms.roomCube.value = null;
      uniforms.cubeOn.value = 0;
      front.dispose();
      back.dispose();
    },
  };
}
