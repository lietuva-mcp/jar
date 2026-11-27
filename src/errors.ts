/** Every failure a tool answers with: its message is what the person or the agent reads, so it says what to do. */
export class ToolError extends Error {
  override name = 'ToolError'
}

/** The arguments a tool was sent are not what it lists; said before the register is asked. */
export class ArgumentError extends ToolError {
  override name = 'ArgumentError'
}

/** This server's own turn to ask the API is too far off: refused, not queued for minutes. */
export class BusyError extends ToolError {
  override name = 'BusyError'
  constructor() {
    super(
      "the register's API is being asked too often from here just now; try again in a few seconds",
    )
  }
}

/** A code the register does not hold: a typo, or a code from another country's register. */
export class NoEntityError extends ToolError {
  override name = 'NoEntityError'
  constructor(code: string) {
    super(`no legal entity has that code in the register: ${code}`)
  }
}

/** The API sending a request elsewhere: something in between, not the register, so not followed. */
export class RedirectedError extends ToolError {
  override name = 'RedirectedError'
  constructor() {
    super("the register's API redirected the request elsewhere, so it was not followed")
  }
}

export class UnreachableError extends ToolError {
  override name = 'UnreachableError'
  constructor(cause: string) {
    super(`the register's API could not be reached (${cause})`)
  }
}

/** An answer that is not the API's rows: an outage page, or an API that changed its shape. */
export class UnreadableError extends ToolError {
  override name = 'UnreadableError'
  constructor() {
    super(
      "the register's API answered something that is not its rows; it may be down or have changed",
    )
  }
}

/** An entity with more statement lines than one answer holds, whose latest years could not be told. */
export class TooManyLinesError extends ToolError {
  override name = 'TooManyLinesError'
  constructor(limit: number) {
    super(
      'the register holds more statement lines for it than one answer reads, so its latest years could not ' +
        `be told (${limit} in one answer)`,
    )
  }
}

/**
 * The API refusing a request (a 429 or 503, or any status but a fault): never sent again, since a hosted server's
 * one address is every one of its users'. asked counts a fault's one more try before it.
 */
export class RefusedError extends ToolError {
  override name = 'RefusedError'
  readonly status: number
  readonly asked: number
  constructor(status: number, asked: number) {
    const times = asked > 1 ? 'twice, the first a server fault' : 'once'
    super(`the register's API answered HTTP ${status}, asked ${times}; it is not asked again`)
    this.status = status
    this.asked = asked
  }
}

/**
 * The API failing with a server error twice in a row. It fails so now and then by itself, unlike a refusal
 * (RefusedError), so the one request was sent a second time, in its turn, and no more.
 */
export class FaultError extends ToolError {
  override name = 'FaultError'
  readonly status: number
  constructor(status: number) {
    super(
      `the register's API failed with HTTP ${status} twice in a row; it does now and then, so try again in a minute`,
    )
    this.status = status
  }
}

/** The environment this server was started with is wrong; said once, at start, before any client is served. */
export class ConfigError extends Error {
  override name = 'ConfigError'
}
