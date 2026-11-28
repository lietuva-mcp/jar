import { ToolError } from '#errors/tool-error'

/** A code the register does not hold: a typo, or a code from another country's register. */
export class NoEntityError extends ToolError {
  override name = 'NoEntityError'
  constructor(code: string) {
    super(`no legal entity has that code in the register: ${code}`)
  }
}
