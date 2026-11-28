import assert from 'node:assert/strict'
import { test } from 'node:test'
import { labelled, sourceLine, table, today } from '#markdown'

test('a table is a row each, a | and a newline in a cell kept inside it, a missing value a dash', () => {
  assert.equal(
    table(
      ['Code', 'Name'],
      [
        ['1', 'UAB "A | B"'],
        ['2', 'Line one\r\nline two\nthree'],
        ['3', ''],
      ],
    ),
    [
      '| Code | Name |',
      '| --- | --- |',
      '| 1 | UAB "A \\| B" |',
      '| 2 | Line one line two three |',
      '| 3 | — |',
    ].join('\n'),
  )
})

test('a label line is one line, a missing value a dash', () => {
  assert.equal(
    labelled('Registered office', 'Įsruties g. 41-3,\nVilnius'),
    '**Registered office:** Įsruties g. 41-3, Vilnius',
  )
  assert.equal(labelled('Deregistered', ''), '**Deregistered:** —')
})

test('the source line names the source, its licence and the day it was read', () => {
  assert.equal(
    sourceLine(
      { name: 'Registrų centras, Juridinių asmenų registras', licence: 'CC BY 4.0' },
      '2026-11-28',
    ),
    '_Source: Registrų centras, Juridinių asmenų registras, CC BY 4.0, read 2026-11-28._',
  )
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/)
})
