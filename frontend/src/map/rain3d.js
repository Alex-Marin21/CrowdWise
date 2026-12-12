import * as THREE from 'three'

// Rain for the 3D map: falling drops and rings on the ground. Everything moves in the shaders, and the
// same few hundred drops follow the camera (they wrap around `center`), so it is cheap on phones.
const AREA = 70 // units, square around the place the camera looks at
const HEIGHT = 34
const GROUND = 0.3

const WRAP = /* glsl */ `
  uniform float time, strength;
  uniform vec3 center;
  // keeps every drop inside the square around center
  vec2 around(vec2 p) { return center.xz + mod(p - center.xz, ${AREA.toFixed(1)}) - ${(AREA / 2).toFixed(1)}; }
`

function instanced(corners, index, count) {
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3))
  g.setIndex(index)
  const seeds = Float32Array.from({ length: count * 4 }, Math.random)
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4))
  g.instanceCount = count
  return g
}

const QUAD = [0, 1, 2, 2, 1, 3]

export function createRain(light) {
  const uniforms = { time: { value: 0 }, strength: { value: 0 }, center: { value: new THREE.Vector3() } }
  const paint = (shaders) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...shaders })

  const drops = new THREE.Mesh(
    instanced([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], QUAD, light ? 900 : 2200),
    paint({
      vertexShader: /* glsl */ `
        ${WRAP}
        attribute vec4 seed;
        varying float fade;
        void main() {
          float speed = 34.0 + seed.w * 14.0;
          float y = mod(seed.y * ${HEIGHT.toFixed(1)} - time * speed, ${HEIGHT.toFixed(1)});
          vec3 foot = vec3(0.0, y, 0.0);
          foot.xz = around(seed.xz * ${AREA.toFixed(1)});
          vec3 fall = normalize(vec3(0.10, 1.0, 0.04)); // a bit of wind
          vec3 p = foot + fall * position.y * (1.3 + seed.w * 0.9);
          // thin strip that always faces the camera
          vec3 side = normalize(cross(fall, cameraPosition - p));
          float far = distance(cameraPosition, p);
          p += side * position.x * (0.014 + far * 0.0009);
          fade = (1.0 - position.y * 0.85) * smoothstep(2.0, 7.0, far);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float strength;
        varying float fade;
        void main() { gl_FragColor = vec4(0.93, 0.97, 1.0, 0.75 * fade * strength); }`,
    }),
  )

  const rings = new THREE.Mesh(
    instanced([-1, 0, -1, 1, 0, -1, -1, 0, 1, 1, 0, 1], QUAD, light ? 250 : 600),
    paint({
      vertexShader: /* glsl */ `
        ${WRAP}
        attribute vec4 seed;
        varying vec2 spot;
        varying float age;
        void main() {
          float beat = time * (1.1 + seed.w * 0.6) + seed.y * 7.0;
          age = fract(beat);
          // a new place for every splash
          vec2 at = fract(seed.xz + floor(beat) * vec2(0.618, 0.414)) * ${AREA.toFixed(1)};
          spot = position.xz;
          vec3 p = vec3(0.0, ${GROUND.toFixed(2)}, 0.0);
          p.xz = around(at) + position.xz * 0.62;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float strength;
        varying vec2 spot;
        varying float age;
        void main() {
          float ring = 1.0 - smoothstep(0.0, 0.16, abs(length(spot) - age * 0.82));
          gl_FragColor = vec4(1.0, 1.0, 1.0, ring * (1.0 - age) * 0.6 * strength);
        }`,
    }),
  )

  const group = new THREE.Group()
  for (const mesh of [rings, drops]) {
    mesh.frustumCulled = false // the shader moves them
    mesh.renderOrder = 5
    group.add(mesh)
  }
  group.visible = false

  return {
    group,
    update(seconds, center, strength) {
      group.visible = strength > 0
      uniforms.time.value = seconds % 1000
      uniforms.strength.value = strength
      uniforms.center.value.copy(center)
    },
    dispose() {
      for (const mesh of [rings, drops]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
