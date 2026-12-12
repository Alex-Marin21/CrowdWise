// A short code for every stand on the map, per category, like a printed festival map:
// M1, M2... food, B1... bars, C1... coffee. Same code on the map and in the places list.
// Numbered in reading order (top to bottom, left to right), so neighbours get close numbers.
export const CATEGORIES = [
  // [list id, stands.json categories, code letter, color (container roof on the map)]
  ['food', ['food'], 'M', '#e66aa6'],
  ['nightlife', ['nightlife'], 'B', '#7b2cf5'],
  ['coffee', ['coffee'], 'C', '#a66b3a'],
  ['shopping', ['shopping'], 'S', '#2f9c8c'],
  ['beauty', ['beauty'], 'F', '#c25fc0'],
  ['fun', ['activities', 'entertainment'], 'D', '#d9a224'],
  ['info', ['government'], 'I', '#6b6f80'],
  ['medical', ['medical'], '+', '#8e5a95'],
  ['wc', ['toilets'], 'WC', '#e66aa6'],
  ['events', ['events'], 'E', '#d6158c'],
  ['gate', ['entries'], 'P', '#1f1f1f'],
]
const ROW = 60 // px: stands closer than this vertically count as the same row

export const categoryOf = (stand) => CATEGORIES.find(([, cats]) => cats.includes(stand.category))

/** stands → { [stand id]: { code, list, color } } (only stands that have a place on the map) */
export function standCodes(stands) {
  const out = {}
  for (const [list, cats, letter, color] of CATEGORIES) {
    stands
      .filter((s) => s.x != null && cats.includes(s.category))
      .sort((a, b) => Math.round(a.y / ROW) - Math.round(b.y / ROW) || a.x - b.x || a.name.localeCompare(b.name))
      .forEach((s, i) => (out[s.id] = { code: `${letter}${i + 1}`, list, color }))
  }
  return out
}