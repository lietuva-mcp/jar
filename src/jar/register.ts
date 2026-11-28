import { NoEntityError } from '#errors/no-entity-error'
import type { Search } from '#jar/args'
import { Classifiers, type Names } from '#jar/classifiers'
import { type Parts, partsOf } from '#jar/entity'
import { digits, fieldsOf, idOf, type Spinta, text } from '#jar/spinta'
import type { Source } from '#markdown'

/** The attribution CC BY 4.0 asks of every answer built from the register. */
export const SOURCE: Source = {
  name: 'Registrų centras, Juridinių asmenų registras (open data, get.data.gov.lt)',
  licence: 'CC BY 4.0',
}

const ENTITY_MODEL = 'jar/iregistruoti/JuridinisAsmuo'

const ENTITY_FIELDS =
  'select(_id,ja_kodas,ja_pavadinimas,reg_data,isreg_data,forma,statusas,stat_data)'

/** One legal entity as a search finds it, its form and status in the register's Lithuanian. */
export type Entity = {
  code: string
  name: string
  form: string
  status: string
  registered: string
  /** The day it left the register, "" while it is in it. */
  deregistered: string
}

/** One entity's card: its entry, registered office, capital and financial statements as filed. */
export type Company = {
  code: string
  name: string
  form: string
  status: string
  status_since: string
  registered: string
  deregistered: string
} & Parts

type EntityRow = {
  id: string
  code: string
  name: string
  registered: string
  deregistered: string
  form: string
  status: string
  statusSince: string
}

function entityRow(row: unknown): EntityRow {
  const fields = fieldsOf(row)
  return {
    id: text(fields._id),
    code: digits(fields.ja_kodas),
    name: text(fields.ja_pavadinimas),
    registered: text(fields.reg_data),
    deregistered: text(fields.isreg_data),
    form: idOf(fields.forma),
    status: idOf(fields.statusas),
    statusSince: text(fields.stat_data),
  }
}

/** Both tools' answers from the API, the classifiers' names read once. */
export class Register {
  private readonly api: Spinta
  private readonly names = new Classifiers()

  constructor(api: Spinta) {
    this.api = api
  }

  async search(search: Search, signal: AbortSignal): Promise<Entity[]> {
    const names = await this.names.read(this.api, signal)
    const filter = `${search.filter}&${ENTITY_FIELDS}&limit(${search.limit})`
    const rows = await this.api.rows({ model: ENTITY_MODEL, filter }, entityRow, signal)
    return rows.map((e) => ({
      code: e.code,
      name: e.name,
      ...named(e, names),
      registered: e.registered,
      deregistered: e.deregistered,
    }))
  }

  async company(code: string, signal: AbortSignal): Promise<Company> {
    const names = await this.names.read(this.api, signal)
    const filter = `ja_kodas=${code}&${ENTITY_FIELDS}&limit(1)`
    const [e] = await this.api.rows({ model: ENTITY_MODEL, filter }, entityRow, signal)
    if (e === undefined) throw new NoEntityError(code)
    const parts = await partsOf(this.api, e.id, signal)
    return {
      code: e.code,
      name: e.name,
      ...named(e, names),
      status_since: e.statusSince,
      registered: e.registered,
      deregistered: e.deregistered,
      ...parts,
    }
  }
}

/** An entity's form and status by the names the register gives them. */
function named(e: EntityRow, names: Names): { form: string; status: string } {
  return { form: names.forms.get(e.form) ?? '', status: names.statuses.get(e.status) ?? '' }
}
