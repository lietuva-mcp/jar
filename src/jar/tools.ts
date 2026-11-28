import {
  codeFrom,
  DEFAULT_ENTITIES,
  EXAMPLE_CODE,
  MAX_ENTITIES,
  MAX_QUERY,
  MIN_QUERY,
  searchFrom,
} from '#jar/args'
import { companyMarkdown } from '#jar/company-markdown'
import type { Register } from '#jar/register'
import { searchMarkdown } from '#jar/search-markdown'
import { MAX_YEARS } from '#jar/statements'
import { today } from '#markdown'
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

function markdown(text: string): Content[] {
  return [{ type: 'text', text }]
}

export function searchTool(register: Register): Tool {
  return {
    name: 'jar_search',
    description:
      "Legal entities in Lithuania's Register of Legal Entities (Registrų centras' open data): companies, " +
      'partnerships, associations, public bodies, found by a part of their name, in any case, or by their ' +
      `code. Up to ${MAX_ENTITIES}, answered in Markdown as a table, a row each: its code, name, legal form and ` +
      'legal status in Lithuanian, registration date and deregistration date (— while it is registered). ' +
      'Entities that left the register are left out unless asked for; searched by its code, one is answered ' +
      "whether or not it left. One entity's card is jar_company.",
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
      const search = searchFrom(args)
      return markdown(searchMarkdown(search, await register.search(search, signal), today()))
    },
  }
}

export function companyTool(register: Register): Tool {
  return {
    name: 'jar_company',
    description:
      "One legal entity by its code, as the register's open data has it, answered in Markdown: name, legal " +
      'form, legal status (such as bankrupt or being liquidated) and since when, registration and ' +
      'deregistration dates, registered office address, authorised capital (— where none is registered), ' +
      `whether it is late filing its financial statements, and its last ${MAX_YEARS} years' balance sheet and ` +
      'profit and loss statement as last filed, each a table of its lines (amounts in euros, line names in ' +
      'Lithuanian). Small companies file shortened statements; a missing year was not filed or is not ' +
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
      return markdown(companyMarkdown(await register.company(codeFrom(args), signal), today()))
    },
  }
}
