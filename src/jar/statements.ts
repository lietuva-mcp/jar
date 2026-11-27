import { amount, fieldsOf, text } from '#jar/spinta'

/** How many years of statements a card carries: enough for a trend, few enough to read. */
export const MAX_YEARS = 3

/** One line of a statement, its name in Lithuanian and its amount in euros. */
export type Line = { name: string; amount: number }

/** One year's balance sheet or profit and loss statement, as last filed for that year. */
export type Statement = {
  /** The statement's standard, such as "BALANSAS (Sutrumpintas)": small companies file shortened ones. */
  name: string
  from: string
  to: string
  filed: string
  lines: Line[]
}

export type StatementRow = {
  standard: string
  line: string
  amount: number
  from: string
  to: string
  filed: string
}

export const STATEMENT_FIELDS =
  'select(standard_name,line_name,reiksme,laikotarpis_nuo,laikotarpis_iki,reg_date)'

export function statementRow(row: unknown): StatementRow {
  const fields = fieldsOf(row)
  return {
    standard: text(fields.standard_name),
    line: text(fields.line_name),
    amount: amount(fields.reiksme),
    from: text(fields.laikotarpis_nuo),
    to: text(fields.laikotarpis_iki),
    filed: text(fields.reg_date),
  }
}

/** Newest first, as plain string order does: Spinta writes dates as ISO 8601. */
function newestFirst(a: string, b: string): number {
  return a === b ? 0 : a < b ? 1 : -1
}

/**
 * The last MAX_YEARS years of rows, newest first, each only its last filing's lines, each line once: a company that
 * refiled a year would otherwise show both filings' amounts as one statement. Ordered here, not by the API: the API
 * sorting this table answered 500 now and then.
 */
export function latest(rows: StatementRow[]): Statement[] {
  const sorted = rows.toSorted((a, b) => newestFirst(a.to, b.to) || newestFirst(a.filed, b.filed))
  const statements: Statement[] = []
  for (const r of sorted) {
    const last = statements.at(-1)
    if (last !== undefined && last.to === r.to) {
      const seen = last.lines.some((l) => l.name === r.line)
      if (r.filed === last.filed && !seen) last.lines.push({ name: r.line, amount: r.amount })
      continue
    }
    if (statements.length === MAX_YEARS) break
    statements.push({
      name: r.standard,
      from: r.from,
      to: r.to,
      filed: r.filed,
      lines: [{ name: r.line, amount: r.amount }],
    })
  }
  return statements
}
