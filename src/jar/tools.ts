import {
  codeFrom,
  DEFAULT_ENTITIES,
  EXAMPLE_CODE,
  MAX_ENTITIES,
  MAX_QUERY,
  MIN_QUERY,
  searchFrom,
} from '#jar/args'
import { type Register, SOURCE } from '#jar/register'
import { MAX_YEARS } from '#jar/statements'
import type { Content, ToolAnnotations } from '#mcp/protocol'
import type { Tool } from '#mcp/server'

function readOnly(title: string): ToolAnnotations {
  return {
    title,
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  }
}

function json(value: unknown): Content[] {
  return [{ type: 'text', text: JSON.stringify(value) }]
}

export function searchTool(register: Register): Tool {
  return {
    name: 'jar_search',
    description:
      "Legal entities in Lithuania's Register of Legal Entities (Registrų centras' open data): companies, " +
      'partnerships, associations, public bodies, found by a part of their name, in any case, or by their ' +
      `code. Up to ${MAX_ENTITIES}, each with its code, name, legal form and legal status in Lithuanian, and ` +
      'registration date. Entities that left the register are left out unless asked for; searched by its ' +
      "code, one is answered whether or not it left. One entity's card is jar_company.",
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          minLength: MIN_QUERY,
          maxLength: MAX_QUERY,
          description: `A part of the name, such as "telia" or "vilniaus vandenys", or the code, such as ${EXAMPLE_CODE}.`,
        },
        include_deregistered: {
          type: 'boolean',
          description:
            'Also entities that left the register (liquidated, merged, deregistered); false when left out.',
        },
        limit: {
          type: 'number',
          minimum: 1,
          maximum: MAX_ENTITIES,
          description: `Entities to answer, 1 to ${MAX_ENTITIES}; ${DEFAULT_ENTITIES} when left out.`,
        },
      },
      required: ['query'],
    },
    annotations: readOnly("Search Lithuania's Register of Legal Entities"),
    async handle(args, signal) {
      const entities = await register.search(searchFrom(args), signal)
      return json({ entities, source: SOURCE })
    },
  }
}

export function companyTool(register: Register): Tool {
  return {
    name: 'jar_company',
    description:
      "One legal entity by its code, as the register's open data has it: name, legal form, legal status (such " +
      'as bankrupt or being liquidated) and since when, registration and deregistration dates, registered ' +
      'office address, authorised capital, whether it is late filing its financial statements, and its last ' +
      `${MAX_YEARS} years' balance sheet and profit and loss statement as last filed (amounts in euros, line ` +
      'names in Lithuanian). Small companies file shortened statements; a missing year was not filed or is not ' +
      'published yet. Managers, owners and employees are not in the open data.',
    inputSchema: {
      type: 'object',
      properties: {
        code: {
          type: 'string',
          description: `The entity's code, such as ${EXAMPLE_CODE}, as jar_search answers it.`,
        },
      },
      required: ['code'],
    },
    annotations: readOnly('Read a Lithuanian legal entity'),
    async handle(args, signal) {
      return json(await register.company(codeFrom(args), signal))
    },
  }
}
