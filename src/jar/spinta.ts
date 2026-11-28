import { FaultError } from '#errors/fault-error'
import { RedirectedError } from '#errors/redirected-error'
import { RefusedError } from '#errors/refused-error'
import { UnreachableError } from '#errors/unreachable-error'
import { UnreadableError } from '#errors/unreadable-error'
import { isRecord, messageOf } from '#mcp/server'
import { Pacer } from '#site/pacer'

/** Past any answer these queries ask for (a thousand statement lines is about 300 KB). */
const ANSWER_LIMIT = 8 * 1024 * 1024
const TIMEOUT_MS = 20_000

/**
 * The statuses the API answers about one request in thirty by itself, the same request answering a moment later
 * (2026-11-26): asked once more. A 429 or 503 is the API refusing, and is not.
 */
const FAULTS: readonly number[] = [500, 502, 504]

/** The statuses that send a client to their Location. */
const REDIRECTS: readonly number[] = [301, 302, 303, 307, 308]

/** One model and a filter over it in Spinta's syntax, its string literals made by quoted. */
export type Query = { model: string; filter: string }

/** One row of an answer as its reader takes it, or an UnreadableError for a row of another shape. */
export type RowReader<T> = (row: unknown) => T

/** The open-data API (Spinta), asked for a model's rows one paced request at a time. */
export class Spinta {
  private readonly api: URL
  private readonly pacer: Pacer
  private readonly userAgent: string

  constructor(api: URL, pace: number, userAgent: string) {
    this.api = api
    this.pacer = new Pacer(pace)
    this.userAgent = userAgent
  }

  /** The rows query answers, each read by row. A fault is asked once more, in its turn; a refusal never is. */
  async rows<T>(query: Query, row: RowReader<T>, signal: AbortSignal): Promise<T[]> {
    try {
      return await this.once(query, row, signal)
    } catch (error) {
      if (!(error instanceof RefusedError) || !FAULTS.includes(error.status)) throw error
    }
    try {
      return await this.once(query, row, signal)
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error
      if (FAULTS.includes(error.status)) throw new FaultError(error.status)
      throw new RefusedError(error.status, 2)
    }
  }

  private async once<T>(query: Query, row: RowReader<T>, signal: AbortSignal): Promise<T[]> {
    await this.pacer.wait(signal)
    const target = new URL(this.api)
    target.pathname = `${this.api.pathname.replace(/\/$/, '')}/datasets/gov/rc/${query.model}`
    target.search = query.filter
    const response = await this.fetch(target, signal)
    if (REDIRECTS.includes(response.status) && response.headers.get('location')) {
      await response.body?.cancel()
      // The API answers where it was asked; a redirect is something in between, not the register.
      throw new RedirectedError()
    }
    if (response.status !== 200) {
      await response.body?.cancel()
      throw new RefusedError(response.status, 1)
    }
    return rowsOf(await this.limited(response, signal)).map(row)
  }

  private async fetch(target: URL, signal: AbortSignal): Promise<Response> {
    try {
      return await fetch(target, {
        headers: { 'user-agent': this.userAgent, accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
    } catch (error) {
      throw unreachable(error, signal)
    }
  }

  private async limited(response: Response, signal: AbortSignal): Promise<string> {
    const chunks: Uint8Array[] = []
    let size = 0
    if (response.body === null) return ''
    try {
      for await (const chunk of response.body) {
        size += chunk.byteLength
        // Leaving the loop cancels the stream: the iterator holds its lock, so cancel() itself would throw.
        if (size > ANSWER_LIMIT) throw new UnreadableError()
        chunks.push(chunk)
      }
    } catch (error) {
      throw error instanceof UnreadableError ? error : unreachable(error, signal)
    }
    return Buffer.concat(chunks).toString('utf8')
  }
}

/** The caller giving up is theirs to see as it is; anything else failing the request is the API out of reach. */
function unreachable(error: unknown, signal: AbortSignal): unknown {
  if (signal.aborted) return error
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error
  return new UnreachableError(messageOf(cause))
}

/** The _data an answer holds, its rows: anything else is not Spinta's answer, and no rows in its place would be. */
function rowsOf(body: string): unknown[] {
  let page: unknown
  try {
    page = JSON.parse(body)
  } catch {
    throw new UnreadableError()
  }
  if (!isRecord(page) || !Array.isArray(page._data)) throw new UnreadableError()
  return page._data
}

/** A row's fields: a row that is no object is the API's shape changed. */
export function fieldsOf(row: unknown): Record<string, unknown> {
  if (!isRecord(row)) throw new UnreadableError()
  return row
}

/** A text field, "" where it is null or left out. */
export function text(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new UnreadableError()
  return value
}

/** The row id a reference to another model's row holds, "" where it refers to none. */
export function idOf(value: unknown): string {
  if (value === undefined || value === null) return ''
  return text(fieldsOf(value)._id)
}

const NUMERAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/

/** A number field as the number it is written as, sent as a number or as a numeric string; 0 where it is left out. */
export function amount(value: unknown): number {
  if (value === undefined || value === null) return 0
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && NUMERAL.test(value)) return Number(value)
  throw new UnreadableError()
}

/** A code field, a number in the API, as the digits it is written with; "" where it is left out. */
export function digits(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'number' && Number.isSafeInteger(value)) return String(value)
  if (typeof value === 'string' && NUMERAL.test(value)) return value
  throw new UnreadableError()
}

/** What encodeURIComponent leaves as it is and a literal escapes too: all but letters, digits and -_.~ are. */
const SUB_DELIMS = /[!'()*]/g

/**
 * s as a Spinta string literal inside a query: quoted, then escaped whole, so an & or ) in s is the literal's and
 * never ends the filter. s holds no quote nor backslash: searchFrom removes them. A broken character is the
 * replacement character, as a JSON decoder reads one.
 */
export function quoted(s: string): string {
  return encodeURIComponent(`"${wellFormed(s)}"`).replace(
    SUB_DELIMS,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g

const REPLACEMENT_CHARACTER = String.fromCodePoint(0xfffd)

function wellFormed(s: string): string {
  return s.replace(LONE_SURROGATE, REPLACEMENT_CHARACTER)
}
