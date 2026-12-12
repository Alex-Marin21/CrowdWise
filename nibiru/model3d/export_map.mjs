// Reads the 2D map (frontend/src/map/BaseMap.jsx) and writes map_data.json for build_map.py,
// so the 3D model always uses the same places and colors as the app.
// Run from frontend/: node ../nibiru/model3d/export_map.mjs
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url))
const vite = createRequire(frontend + 'package.json').resolve('vite')
const { createServer } = await import(pathToFileURL(vite))
const NAMES = ['C', 'FESTIVAL', 'LAWNS', 'ROUNDABOUTS', 'ZONE', 'ALLEYS', 'PLANETS', 'TREES', 'TREE_GREENS', 'STANDS', 'STAND_STYLE', 'HOUSES']

const server = await createServer({
  root: frontend,
  logLevel: 'error',
  server: { middlewareMode: true, ws: false },
  optimizeDeps: { noDiscovery: true },
  plugins: [{
    name: 'export-map-data',
    enforce: 'pre',
    transform: (code, id) => {
      if (!id.endsWith('/map/BaseMap.jsx')) return null
      const noLeaflet = code.replace(/^import .* from 'react-leaflet'$/m, 'const SVGOverlay = null') // Leaflet needs a browser
      return `${noLeaflet}\nexport const MAP_DATA = { ${NAMES.join(', ')} }`
    },
  }],
})
const { MAP_DATA, CANVAS } = await server.ssrLoadModule('/src/map/BaseMap.jsx')
writeFileSync(new URL('map_data.json', import.meta.url), JSON.stringify({ CANVAS, ...MAP_DATA }))
await server.close()
