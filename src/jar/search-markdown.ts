import type { Scope, Search } from '#jar/args'
import { type Entity, SOURCE } from '#jar/register'
import { sourceLine, table } from '#markdown'

/** How an answer names what each scope searched: in its heading, and when it found nothing. */
const ASKED: Record<
  Scope,
  { heading: (query: string) => string; none: (query: string) => string }
> = {
  registered: {
    heading: (query) => `"${query}"`,
    none: (query) => `No registered legal entity has "${query}" in its name.`,
  },
  all: {
    heading: (query) => `"${query}", deregistered included`,
    none: (query) => `No legal entity, registered or deregistered, has "${query}" in its name.`,
  },
  code: {
    heading: (query) => `"${query}"`,
    none: (query) => `No legal entity, registered or deregistered, has the code ${query}.`,
  },
}

/** jar_search's answer: the entities found, a row each, or one sentence saying none was. */
export function searchMarkdown(search: Search, entities: Entity[], read: string): string {
  const asked = ASKED[search.scope]
  if (entities.length === 0) return asked.none(search.query)
  const found = `${entities.length} found${entities.length >= search.limit ? ', the limit' : ''}`
  const rows = entities.map((e) => [e.code, e.name, e.form, e.status, e.registered, e.deregistered])
  return [
    `## Legal entities: ${asked.heading(search.query)}, ${found}`,
    table(['Code', 'Name', 'Legal form', 'Legal status', 'Registered', 'Deregistered'], rows),
    sourceLine(SOURCE, read),
  ].join('\n\n')
}
