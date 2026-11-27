import { fieldsOf, type Spinta, text } from '#jar/spinta'

/** The register's names for its legal forms and statuses, by row id. */
export type Names = { forms: Map<string, string>; statuses: Map<string, string> }

/** A signal nobody aborts: the shared read's, so it outlives any one caller. */
const NEVER = new AbortController().signal

/**
 * The register's names for its legal forms and statuses, read once per server: they change with the law, not daily,
 * and every answer names them. A failed read is not kept, so the next call reads them again.
 */
export class Classifiers {
  private names: Names | null = null
  private reading: Promise<Names> | null = null

  /**
   * The names, read by one shared request on a cold server; each caller waits on it only until its own signal
   * aborts, so a hanging API holds nobody past their cancelling.
   */
  read(api: Spinta, signal: AbortSignal): Promise<Names> {
    if (this.names !== null) return Promise.resolve(this.names)
    this.reading ??= this.readOnce(api)
    return until(this.reading, signal)
  }

  private async readOnce(api: Spinta): Promise<Names> {
    try {
      // The read outlives a caller who gives up: the next one would only start it again.
      const forms = await classifier(api, 'jar/formos_statusai/Forma')
      const statuses = await classifier(api, 'jar/formos_statusai/Statusas')
      this.names = { forms, statuses }
      return this.names
    } finally {
      this.reading = null
    }
  }
}

async function classifier(api: Spinta, model: string): Promise<Map<string, string>> {
  const rows = await api.rows(
    { model, filter: 'select(_id,pavadinimas)&limit(1000)' },
    (row) => {
      const fields = fieldsOf(row)
      return [text(fields._id), text(fields.pavadinimas)] as const
    },
    NEVER,
  )
  return new Map(rows)
}

/** What promise settles to, or signal's reason once it aborts first. */
function until<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(signal.reason)
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}
