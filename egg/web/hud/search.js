export function searchText(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

export const isKnown = value => value != null && value !== 'unknown'

export function sameValue(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
}

export function indexCatalogue(catalogue) {
  return ['options', 'commands', 'readouts'].flatMap(group => catalogue[group].map(record => {
    const label = searchText(record.label)
    const aliases = (record.aliases ?? []).map(searchText)
    const other = [record.id, record.category, record.menu_path, record.effect, record.unit].filter(isKnown).map(searchText)
    return {...record, group, search: [label, aliases.join(' '), other.join(' ')]}
  }))
}

export function searchCatalogue(records, query, filters = {}, current = () => undefined) {
  const terms = [...new Set(searchText(query).trim().split(/\s+/).filter(Boolean))]
  const hits = []
  for (const row of records) {
    if (['category', 'scope', 'apply', 'risk'].some(key => filters[key] && filters[key] !== row[key])) continue
    if (filters.changed) {
      if (row.group !== 'options' || !isKnown(row.default)) continue
      const value = current(row)
      if (!isKnown(value) || sameValue(value, row.default)) continue
    }
    const tiers = terms.map(term => row.search.findIndex(field => field.includes(term)))
    if (tiers.includes(-1)) continue
    const labelHits = tiers.filter(tier => tier === 0).length
    const aliasHits = tiers.filter(tier => tier === 1).length
    hits.push({row, labelHits, aliasHits, exact: !!terms.length && row.search[0] === terms.join(' ')})
  }
  return hits.sort((a, b) => b.exact-a.exact || b.labelHits-a.labelHits || b.aliasHits-a.aliasHits ||
    a.row.search[0].localeCompare(b.row.search[0]) || a.row.id.localeCompare(b.row.id)).map(hit => hit.row)
}

export const resultRowHeight = 40

// A single spacer represents the whole list. DOM work is limited to the
// viewport and one extra row on each side, including at partial boundaries.
export function resultWindow(count, scrollTop, clientHeight) {
  if (clientHeight <= 0 || count <= 0) return {first: 0, end: 0}
  const offset = Math.max(0, Math.min(scrollTop, count*resultRowHeight-clientHeight))
  return {first: Math.max(0, Math.floor(offset/resultRowHeight)-1),
    end: Math.min(count, Math.ceil((offset+clientHeight)/resultRowHeight)+1)}
}
