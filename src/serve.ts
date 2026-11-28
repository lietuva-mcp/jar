import type { Config } from '#config'
import { ConfigError } from '#errors/config-error'
import { Register } from '#jar/register'
import { Spinta } from '#jar/spinta'
import { companyTool, searchTool } from '#jar/tools'
import { McpServer } from '#mcp/server'
import { VERSION } from '#version'

const INSTRUCTIONS =
  "Lithuania's Register of Legal Entities, from Registrų centras' open data on get.data.gov.lt: find a company, " +
  'association or public body with jar_search and read its card with jar_company. The data is CC BY 4.0: name ' +
  'Registrų centras as its source, as every answer does.'

/** The server config describes. Both tools share one API client, so they share one pace. */
export function serverFor(config: Config): McpServer {
  const api = new Spinta(originOf(config.api), config.pace, config.userAgent)
  const register = new Register(api)
  return new McpServer({ name: 'jar', version: VERSION, instructions: INSTRUCTIONS }, [
    searchTool(register),
    companyTool(register),
  ])
}

/** The API as a URL, refused at start where it is no origin, where otherwise every call would be "unreachable". */
function originOf(api: string): URL {
  let url: URL | null = null
  try {
    url = new URL(api)
  } catch {
    // Said below, with the rest.
  }
  if (url === null || url.host === '') {
    throw new ConfigError(`the API must be an origin such as https://get.data.gov.lt, not "${api}"`)
  }
  return url
}
