import { ToolError } from '#errors/tool-error'

/** The API sending a request elsewhere: something in between, not the register, so not followed. */
export class RedirectedError extends ToolError {
  override name = 'RedirectedError'
  constructor() {
    super("the register's API redirected the request elsewhere, so it was not followed")
  }
}
