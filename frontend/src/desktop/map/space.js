import * as THREE from 'three'

// Shared by the 3D map (nightScene.js) and the picture version for browsers without WebGL (nightPicture.js):
// the same camera and the same places for the people.
// Like the phone map: 10 map px = 1 unit, the middle of the official map is the origin.
const MIDDLE = [960, 504]
const RAD = Math.PI / 180
export const FOV = 38
export const PEOPLE_PER_DOT = 10
export const GROUND_Y = 0.3

export const toWorld = ([x, y], height = 0) => new THREE.Vector3((x - MIDDLE[0]) / 10, height, (y - MIDDLE[1]) / 10)
export const toMap = (v) => [v.x * 10 + MIDDLE[0], v.z * 10 + MIDDLE[1]]

/** at = map point in the middle of the view, distance in units, tilt 0 = straight down, turn 0 = north up */
export const HOME = { at: [1268, 540], distance: 107, tilt: 50, turn: 172 } // from the north: the stage of the Arena faces us
export const NORTH_UP = { at: [1285, 600], distance: 112, tilt: 50, turn: 0 }

export function placeCamera(camera, { at, distance, tilt, turn }) {
  const target = toWorld(at)
  const [t, r] = [tilt * RAD, turn * RAD]
  camera.position.set(
    target.x - distance * Math.sin(t) * Math.sin(r),
    distance * Math.cos(t),
    target.z + distance * Math.sin(t) * Math.cos(r),
  )
  camera.lookAt(target)
  camera.updateMatrixWorld()
  return target
}

export const LEVELS = { low: '#23d17c', medium: '#ffb224', high: '#ff3b5c' }
