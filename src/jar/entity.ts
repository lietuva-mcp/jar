import { TooManyLinesError } from '#errors/too-many-lines-error'
import { lastBy, officeAddress } from '#jar/address'
import { amount, fieldsOf, type Query, quoted, type Spinta, text } from '#jar/spinta'
import { latest, STATEMENT_FIELDS, type Statement, statementRow } from '#jar/statements'

const BALANCE_MODEL = 'jar/balanso_ataskaitos/BalansoAtaskaita'
const PROFIT_MODEL = 'jar/pelno_ataskaitos/PelnoAtaskaita'

/**
 * The lines one answer holds: the open data has the key lines only (Maxima LT: 84 balance lines in 11 years,
 * 2026-11-26), so it is decades. Reaching it is an error: the API's order would decide which years are cut.
 */
export const STATEMENT_LIMIT = 1000

/** The authorised capital last registered, in the currency it was registered in. */
export type Capital = { amount: number; currency: string; since: string }

/** The parts of an entity's card beyond its register entry. */
export type Parts = {
  address: string
  capital: Capital | null
  late_filing: boolean
  balance_sheets: Statement[]
  profit_and_loss: Statement[]
}

/**
 * The rest of the card of the register entry with row id, from the register's other datasets. Any part refused is
 * the call's error: a card missing its statements would read as a company that filed none.
 */
export async function partsOf(api: Spinta, id: string, signal: AbortSignal): Promise<Parts> {
  const filter = `juridinis_asmuo._id=${quoted(id)}`
  const address = await officeAddress(api, filter, signal)
  const capital = await capitalOf(api, filter, signal)
  const late = await lateFiling(api, filter, signal)
  const balance = await statements(api, { model: BALANCE_MODEL, filter }, signal)
  const profit = await statements(api, { model: PROFIT_MODEL, filter }, signal)
  return {
    address,
    capital,
    late_filing: late,
    balance_sheets: balance,
    profit_and_loss: profit,
  }
}

/** The authorised capital last registered, or null where the register holds none (a small partnership). */
async function capitalOf(
  api: Spinta,
  filter: string,
  signal: AbortSignal,
): Promise<Capital | null> {
  const rows = await api.rows(
    { model: 'jar/ja_kapitalas/JuridinisAsmuoKapitalas', filter: `${filter}&limit(100)` },
    (row): Capital => {
      const fields = fieldsOf(row)
      return {
        amount: amount(fields.reiksme),
        currency: text(fields.valiuta),
        since: text(fields.data_nuo),
      }
    },
    signal,
  )
  return lastBy(rows, (capital) => capital.since)
}

/** Whether the register lists it as late with last year's financial statements. */
async function lateFiling(api: Spinta, filter: string, signal: AbortSignal): Promise<boolean> {
  // Only an open lateness: every row has no end today (2026-11-26), and one that gets an end has since filed.
  const rows = await api.rows(
    {
      model: 'jar/fa_veluojantys/VeluojantisPateikti',
      filter: `${filter}&veluojantis_iki=null&limit(1)`,
    },
    (row) => row,
    signal,
  )
  return rows.length > 0
}

async function statements(api: Spinta, query: Query, signal: AbortSignal): Promise<Statement[]> {
  const rows = await api.rows(
    { model: query.model, filter: `${query.filter}&${STATEMENT_FIELDS}&limit(${STATEMENT_LIMIT})` },
    statementRow,
    signal,
  )
  if (rows.length >= STATEMENT_LIMIT) throw new TooManyLinesError(STATEMENT_LIMIT)
  return latest(rows)
}
