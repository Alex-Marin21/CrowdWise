// Which part of the map element is not covered by the UI. All sizes in px.

// Same condition as "Mobile landscape layout" in index.css. There the open panel is beside the map
// (the map element gets narrower), so only the search bar lies over the map.
const isLandscape = () => window.matchMedia('(orientation: landscape) and (max-height: 600px)').matches

/** Space to keep free on each side, e.g. when a route must fit on screen. */
export function uiInsets() {
  return isLandscape()
    ? { left: 30, top: 110, right: 30, bottom: 30 }
    : { left: 30, top: 150, right: 30, bottom: Math.max(340, (document.querySelector('.crowdwise-side-panel')?.offsetHeight ?? 0) + 10) } // search bar + chips above, sheet below
}

/** Middle of the free part of the map element. */
export function freeCenter(el) {
  const i = uiInsets()
  return { x: (i.left + el.clientWidth - i.right) / 2, y: (i.top + el.clientHeight - i.bottom) / 2 }
}

/** Where "You" stay while the navigation camera follows: low on the screen, but above the sheet. */
export const walkerY = (height) => (isLandscape() ? height * 0.7 : Math.max(height - 350, height * 0.42))
