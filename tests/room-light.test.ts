import * as THREE from "three";
import { afterEach, expect, it } from "vitest";
import { roomLights, roomLit } from "@/components/room-light";
import { PLACES, type Part } from "@/lib/rooms";

/** что получит видеокарта: одинаковый текст шейдера, разные данные комнат */
function built(part: Part) {
  const m = roomLit(new THREE.MeshBasicMaterial(), part);
  const sh = { uniforms: {} as Record<string, { value: Float32Array }>, vertexShader: "#include <common>\n#include <project_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <opaque_fragment>" };
  m.onBeforeCompile(sh as never, null as never);
  return { key: m.customProgramCacheKey(), ...sh };
}
afterEach(() => roomLights.reset());

it("шейдер один на все части церкви, комнаты приходят данными", () => {
  const [a, b] = [built("ground"), built("classes")];
  expect(a.key).toBe(b.key);
  expect(a.fragmentShader).toBe(b.fragmentShader);
  expect([...a.uniforms.roomMid.value]).not.toEqual([...b.uniforms.roomMid.value]);
});

it("свет гаснет в своей комнате и плавно, и сразу за один шаг", () => {
  const rooms = PLACES.filter((r) => r.part === "ground");
  const on = () => [...built("ground").uniforms.roomOn.value].slice(0, rooms.length);
  const want = (k: number) => rooms.map((r) => (r.name === rooms[0].name ? k : 1));
  expect(on()).toEqual(want(1));
  roomLights.set(rooms[0].name, false);
  expect(roomLights.step(120)).toBe(true);
  expect(on()).toEqual(want(0.5));
  roomLights.step(1e6);
  expect(on()).toEqual(want(0));
  roomLights.set(rooms[0].name, true);
  roomLights.step(1e6);
  expect(on()).toEqual(want(1));
});
