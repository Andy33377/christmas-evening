import * as THREE from "three";

/**
 * Цвет кадра, как у хорошей камеры: чуть глубже середина, живее цвета, в тенях остаются детали, плавные переходы без полос.
 * Считается в каждой точке при обычной отрисовке: отдельный проход по экрану телефону тяжёл.
 */
const MARK = "/* grade */";
if (!THREE.ShaderChunk.colorspace_fragment.includes(MARK))
  THREE.ShaderChunk.colorspace_fragment += `
${MARK}
#ifdef GRADED
// только на экран: в отражения и на монитор цвет идёт нетронутым, иначе он исправится дважды
if (linearToOutputTexel(vec4(.5)).r > .6) {
  vec3 g = clamp(gl_FragColor.rgb, 0., 1.);
  vec3 d = 1. - g, d3 = d * d * d;
  g += .5 * g * d3 * d3 - .3 * g * g * d;
  g = mix(vec3(dot(g, vec3(.299, .587, .114))), g, 1.1);
  gl_FragColor.rgb = g + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
}
#endif`;

/** Материал с этой пометкой красится при выводе на экран */
export function graded<M extends THREE.Material>(m: M): M {
  m.defines = { ...m.defines, GRADED: "" };
  return m;
}
