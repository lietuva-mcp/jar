import { fieldsOf, idOf, type Query, quoted, type Spinta, text } from '#jar/spinta'

/** The item whose key is greatest, the first of them where several are: of dated rows, the latest registered. */
export function lastBy<T>(items: T[], key: (item: T) => string): T | null {
  let last: T | null = null
  for (const item of items) {
    if (last === null || key(item) > key(last)) last = item
  }
  return last
}

/**
 * The registered office of the entity filter names, as the address registry spells it, or "" where the register
 * holds none. The office is a code in another registry: premises in a building, or the building itself.
 */
export async function officeAddress(
  api: Spinta,
  filter: string,
  signal: AbortSignal,
): Promise<string> {
  const offices = await api.rows(
    { model: 'jar/buveines/Buveine', filter: `${filter}&limit(100)` },
    (row) => {
      const fields = fieldsOf(row)
      return { address: idOf(fields.adresas), since: text(fields.adresas_nuo) }
    },
    signal,
  )
  const current = lastBy(offices, (office) => office.since)
  if (current === null || current.address === '') return ''
  let at = `aob_kodas._id=${quoted(current.address)}&limit(1)`
  const premises = await api.rows(
    { model: 'ar/patalpa/Patalpa', filter: at },
    (row) => {
      const fields = fieldsOf(row)
      return { building: idOf(fields.pastatas), number: text(fields.patalpos_nr) }
    },
    signal,
  )
  let room = ''
  const [inBuilding] = premises
  if (inBuilding !== undefined) {
    at = `_id=${quoted(inBuilding.building)}&limit(1)`
    room = inBuilding.number
  }
  const buildings = await api.rows(
    { model: 'ar/pastatas/Pastatas', filter: at },
    (row) => {
      const fields = fieldsOf(row)
      return {
        street: idOf(fields.gatve),
        town: idOf(fields.gyvenamoji_vietove),
        number: text(fields.nr),
        block: text(fields.korpuso_nr),
        postcode: text(fields.pasto_kodas),
      }
    },
    signal,
  )
  const [building] = buildings
  if (building === undefined) return ''
  const street = await placeName(api, placeQuery('ar/gatve/Gatve', building.street), signal)
  const town = await placeName(
    api,
    placeQuery('ar/gyvenamojivietove/GyvenamojiVietove', building.town),
    signal,
  )
  let number = building.number
  if (building.block !== '') number += ` korp. ${building.block}`
  if (room !== '') number += `-${room}`
  return joined(', ', joined(' ', street, number), joined(' ', building.postcode, town))
}

/** The row of model naming the place id, or null where there is none to ask for: a village has no street. */
function placeQuery(model: string, id: string): Query | null {
  return id === '' ? null : { model, filter: `_id=${quoted(id)}&limit(1)` }
}

/**
 * A street or a town as an address writes it, "Įsruties g." or "Vilniaus m.", or "" for no query. A town is written
 * in the genitive the registry keeps for it.
 */
async function placeName(api: Spinta, query: Query | null, signal: AbortSignal): Promise<string> {
  if (query === null) return ''
  const [place] = await api.rows(
    query,
    (row) => {
      const fields = fieldsOf(row)
      return {
        name: text(fields.pavadinimas),
        genitive: text(fields.pavadinimas_k),
        type: text(fields.tipo_santrumpa),
      }
    },
    signal,
  )
  if (place === undefined) return ''
  return joined(' ', place.genitive || place.name, place.type)
}

function joined(separator: string, ...parts: string[]): string {
  return parts.filter((part) => part !== '').join(separator)
}
