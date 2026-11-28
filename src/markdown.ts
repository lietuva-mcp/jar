/**
 * How an answer is written: Markdown, never JSON, as a model reads it as it is and for fewer tokens. A heading naming
 * what was asked, a table or label lines, and the source line last.
 */

/** Who published what an answer is read from, and under what licence, as its source line credits them. */
export type Source = { name: string; licence: string }

/** A value the source leaves out. */
export const MISSING = '—'

/** The day an answer is read, as its source line dates it. */
export function today(): string {
  return new Date().toISOString().slice(0, 10)
}

/** A value on one line, as a newline would end its label line or table row; empty, it is missing. */
export function inline(value: string): string {
  const line = value.replace(/[ \t]*(?:\r\n|\r|\n)+[ \t]*/g, ' ')
  return line === '' ? MISSING : line
}

/** One `**Label:** value` line of a record. */
export function labelled(label: string, value: string): string {
  return `**${label}:** ${inline(value)}`
}

/** One table, a row each, a | in a cell escaped so it stays in its cell. */
export function table(head: string[], rows: string[][]): string {
  const row = (cells: string[]) =>
    `| ${cells.map((c) => inline(c).replaceAll('|', '\\|')).join(' | ')} |`
  return [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')
}

/** An answer's last line: whose data it is, its licence and the day it was read. */
export function sourceLine(source: Source, read: string): string {
  return `_Source: ${source.name}, ${source.licence}, read ${read}._`
}
