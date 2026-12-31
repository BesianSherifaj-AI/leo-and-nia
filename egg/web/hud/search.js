export function searchText(value) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
}

export const isKnown = value => value != null && (typeof value !== 'number' || Number.isFinite(value))

export function sameValue(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameValue(a[key], b[key]))
}

const words = values => Array.isArray(values) ? values.filter(value => typeof value === 'string') : []
const pathParts = path => typeof path === 'string' ? path.split(/\s*>\s*/) : []
export const localizePath = (path, translate) =>
  pathParts(path).map(part => part.split(/\s*\/\s*/).map(translate).join(' / ')).join(' > ')

export function indexCatalogue(catalogue, translate) {
  return ['options', 'commands', 'readouts'].flatMap(group => catalogue[group].map(record => {
    const row = {...record}
    const aliases = [...words(row.aliases), ...words(row.studio_labels)]
    const path = pathParts(row.menu_path)
    const parts = path.flatMap(part => part.split(/\s*\/\s*/))
    const fields = values => values.filter(isKnown).flatMap(value => [value, translate?.(value) ?? value]).map(searchText)
    const key = row.translation_key ?? row.label
    const translated = translate?.(key)
    row.display = translated && translated !== key ? translated : row.label
    return {...row, group, search: [fields([row.label, row.display, row.translation_key]).join('\n'),
      fields(aliases).join(' '), fields([row.id, row.category, row.menu_path, ...path, ...parts, ...parts.flatMap(part => part.split(/\s+/)), row.effect, row.unit, row.apply, row.note, row.scope, row.permission]).join(' ')]}
  }))
}

function searchTerms(records, terms, filters, current) {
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
    hits.push({row, labelHits, aliasHits, exact: !!terms.length && row.search[0].split('\n').includes(terms.join(' '))})
  }
  return hits.sort((a, b) => b.exact-a.exact || b.labelHits-a.labelHits || b.aliasHits-a.aliasHits ||
    a.row.search[0].localeCompare(b.row.search[0]) || a.row.id.localeCompare(b.row.id)).map(hit => hit.row)
}

const tokens = value => value.match(/[\p{L}\p{N}]+/gu) ?? []
const vocabularies = new WeakMap()

function oneEdit(word, candidate) {
  if (Math.abs(word.length-candidate.length) > 1 || word === candidate) return false
  if (word.length > candidate.length) return oneEdit(candidate, word)
  let i = 0
  while (i < word.length && word[i] === candidate[i]) i++
  if (word.length < candidate.length) return word.slice(i) === candidate.slice(i+1)
  return word.slice(i+1) === candidate.slice(i+1) ||
    word[i] === candidate[i+1] && word[i+1] === candidate[i] && word.slice(i+2) === candidate.slice(i+2)
}

export function searchWithCorrection(records, query, filters = {}, current = () => undefined) {
  const terms = [...new Set(searchText(query).trim().split(/\s+/).filter(Boolean))]
  const hits = searchTerms(records, terms, filters, current)
  if (hits.length || !terms.some(term => term.length >= 4)) return {hits}
  const unknown = terms.filter(term => !records.some(row => row.search.some(field => field.includes(term))))
  if (!unknown.length || unknown.some(term => term.length < 4)) return {hits}
  let vocabulary = vocabularies.get(records)
  if (!vocabulary) {
    vocabulary = [...new Set(records.flatMap(row => tokens(row.search.join(' '))))].sort()
    vocabularies.set(records, vocabulary)
  }
  const alternatives = new Map(unknown.map(term => [term, vocabulary.filter(word => oneEdit(term, word))]))
  for (const [term, candidates] of alternatives) {
    for (const word of candidates) {
      const corrected = terms.map(t => t === term ? word : t)
      const revised = searchTerms(records, corrected, filters, current)
      if (revised.length) return {hits: revised, correction: corrected.join(' ')}
    }
  }
  return {hits}
}

export function searchCatalogue(records, query, filters, current) {
  return searchWithCorrection(records, query, filters, current).hits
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
