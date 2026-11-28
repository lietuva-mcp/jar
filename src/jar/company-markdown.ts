import type { Capital } from '#jar/entity'
import { type Company, SOURCE } from '#jar/register'
import type { Statement } from '#jar/statements'
import { inline, labelled, MISSING, sourceLine, table } from '#markdown'

/** What a kind of statement says when the open data holds none for the entity. */
const NONE = 'None in the open data.'

function capital(c: Capital | null): string {
  return c === null ? MISSING : `${c.amount} ${inline(c.currency)}, since ${inline(c.since)}`
}

/** Each statement, newest first: its period, standard and filing, then its lines. */
function statements(heading: string, all: Statement[]): string[] {
  if (all.length === 0) return [`### ${heading}`, NONE]
  return [
    `### ${heading}`,
    ...all.flatMap((s) => [
      [
        labelled('Period', `${s.from} to ${s.to}`),
        labelled('Standard', s.name),
        labelled('Filed', s.filed),
      ].join('\n'),
      table(
        ['Line', 'Amount (EUR)'],
        s.lines.map((l) => [l.name, String(l.amount)]),
      ),
    ]),
  ]
}

/** jar_company's answer: the entity's register entry, then its statements as last filed. */
export function companyMarkdown(company: Company, read: string): string {
  const entry = [
    labelled('Legal form', company.form),
    labelled('Legal status', company.status),
    labelled('Status since', company.status_since),
    labelled('Registered', company.registered),
    labelled('Deregistered', company.deregistered),
    labelled('Registered office', company.address),
    labelled('Authorised capital', capital(company.capital)),
    labelled('Late filing financial statements', company.late_filing ? 'yes' : 'no'),
  ]
  return [
    `## ${inline(company.name)} (${company.code})`,
    '### Register entry',
    entry.join('\n'),
    ...statements('Balance sheets', company.balance_sheets),
    ...statements('Profit and loss statements', company.profit_and_loss),
    sourceLine(SOURCE, read),
  ].join('\n\n')
}
