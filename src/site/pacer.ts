import { setTimeout as sleep } from 'node:timers/promises'
import { BusyError } from '#errors/busy-error'

/**
 * The least time between two requests this server sends the API: at 100 ms it answered 429, and 500 now and then,
 * within a minute (2026-11-26). One jar_company is about ten requests, so it takes some 2.5 s.
 */
export const PACE_MS = 250

/** The furthest off a turn is booked: past it a call is refused, not queued for minutes. */
export const MAX_QUEUE_MS = 5_000

/**
 * Spaces this server's requests to the API, the first at once. An agent calling in a loop would otherwise send them
 * as fast as it can, and a hosted server's one address is every one of its users'.
 */
export class Pacer {
  private next = 0
  private readonly every: number

  constructor(every: number) {
    this.every = every
  }

  /** Holds a request until its turn, or until signal aborts. */
  async wait(signal: AbortSignal): Promise<void> {
    signal.throwIfAborted()
    const now = performance.now()
    const turn = Math.max(now, this.next)
    if (turn - now > MAX_QUEUE_MS) throw new BusyError()
    this.next = turn + this.every
    if (turn > now) await sleep(turn - now, undefined, { signal })
  }
}
