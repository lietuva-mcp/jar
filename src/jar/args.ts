import { ArgumentError } from '#errors/argument-error'
import { quoted } from '#jar/spinta'

export const DEFAULT_ENTITIES = 10
export const MAX_ENTITIES = 20
export const MIN_QUERY = 2
export const MAX_QUERY = 200

/** A legal entity's code: nine digits now, seven for some registered before 1996. */
export const ENTITY_CODE = /^\d{7,9}$/

/** An example code for the tools to show: Telia Lietuva, AB. */
export const EXAMPLE_CODE = '121215434'

/** What a search looks through: registered entities' names, every entity's names, or every entity's codes. */
export const Scope = { registered: 'registered', all: 'all', code: 'code' } as const
export type Scope = (typeof Scope)[keyof typeof Scope]

/**
 * A jar_search call, believed: the Spinta filter that finds it and how many to answer, and the query and scope its
 * answer names.
 */
export type Search = { filter: string; limit: number; query: string; scope: Scope }

/** What a whitespace-separated word ends at: Unicode's white space, as a query typed or pasted holds it. */
const SPACE = /[\t\n\v\f\r \u0085\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/

/**
 * A jar_search call's arguments, checked against what the tool lists: a client does not hold a call to the schema.
 * A quote or a backslash is dropped: a name never needs one, and either could end the filter's string literal.
 */
export function searchFrom(args: Record<string, unknown>): Search {
  // Left out or null, an argument is its default.
  const query = args.query ?? ''
  if (typeof query !== 'string') throw shapeError('query', 'a string')
  const includeDeregistered = args.include_deregistered ?? false
  if (typeof includeDeregistered !== 'boolean') {
    throw shapeError('include_deregistered', 'true or false')
  }
  const limit = args.limit ?? DEFAULT_ENTITIES
  if (typeof limit !== 'number' || !Number.isInteger(limit)) {
    throw shapeError('limit', 'a whole number')
  }
  const words = query
    .replace(/["\\]/g, '')
    .split(SPACE)
    .filter((word) => word !== '')
  const text = words.join(' ')
  const length = [...text].length
  if (length < MIN_QUERY || length > MAX_QUERY) {
    throw new ArgumentError(`query must be ${MIN_QUERY} to ${MAX_QUERY} characters`)
  }
  if (limit < 1 || limit > MAX_ENTITIES) {
    throw new ArgumentError(`limit must be 1 to ${MAX_ENTITIES}`)
  }
  if (ENTITY_CODE.test(text)) {
    return { filter: `ja_kodas=${text}`, limit, query: text, scope: Scope.code }
  }
  const filter = `ja_pavadinimas.lower().contains(${quoted(text.toLowerCase())})`
  if (includeDeregistered) return { filter, limit, query: text, scope: Scope.all }
  return { filter: `${filter}&isreg_data=null`, limit, query: text, scope: Scope.registered }
}

function shapeError(name: string, kind: string): ArgumentError {
  return new ArgumentError(
    `the arguments are not the shape jar_search takes: ${name} must be ${kind}`,
  )
}

/**
 * A jar_company call's code, as the string the tool lists or as the number an agent may send: the digits of a
 * number as JSON writes it, so one with a leading zero, which would be another number, is no code.
 */
export function codeFrom(args: Record<string, unknown>): string {
  const { code } = args
  const written = typeof code === 'number' && Number.isSafeInteger(code) ? String(code) : code
  if (typeof written !== 'string' || !ENTITY_CODE.test(written) || written.startsWith('0')) {
    throw new ArgumentError(
      `code must be an entity's code of 7 to 9 digits, such as ${EXAMPLE_CODE}`,
    )
  }
  return written
}
