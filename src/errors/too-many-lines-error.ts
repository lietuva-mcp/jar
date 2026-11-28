import { ToolError } from '#errors/tool-error'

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
