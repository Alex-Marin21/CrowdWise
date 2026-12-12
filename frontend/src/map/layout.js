// Where the app UI covers the map, in screen px, so the map keeps routes and "You"
// in the free part of the screen.
//  Portrait: search bar on top, sheet at the bottom.
//  Landscape (like Google Maps / Waze): the panel sits on the LEFT, max 400 px wide.
export const SIDE_PANEL_MAX = 400

export function isLandscape(el) {
  return el.clientWidth > el.clientHeight
}

export function uiInsets(el) {
  const w = el.clientWidth
  if (isLandscape(el)) return { top: 70, bottom: 20, left: Math.min(SIDE_PANEL_MAX, w * 0.45) + 20, right: 20 }
  return { top: 150, bottom: 340, left: 30, right: 30 }
}

// center of the free area (where "You" should be)
export function freeCenter(el) {
  const i = uiInsets(el)
  return { x: (i.left + el.clientWidth - i.right) / 2, y: (i.top + el.clientHeight - i.bottom) / 2 }
}