import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { BALANCE, closeWorlds, type Filing, PROFIT, type World, world } from '#test/register'

afterEach(closeWorlds)

async function company(made: World, code: string): Promise<Record<string, unknown>> {
  const answer = await made.client.call('jar_company', { code })
  assert.equal(answer.isError, false, answer.text)
  return answer.json
}

function year(filing: Filing, lines: [string, number][]) {
  return {
    name: filing.standard,
    from: `${filing.year}-01-01`,
    to: `${filing.year}-12-31`,
    filed: filing.filed,
    lines: lines.map(([line, amount]) => ({ name: line, amount })),
  }
}

// Its office moved and its capital grew: the card is the last of each, whatever order the API lists them in.
test('a company is its register entry, office and capital', async () => {
  const got = await company(await world(), '308105472')
  assert.deepEqual(got, {
    code: '308105472',
    name: 'Selan, UAB',
    form: 'Uždaroji akcinė bendrovė',
    status: 'Teisinis statusas neįregistruotas',
    status_since: '2026-08-18',
    registered: '2026-08-18',
    deregistered: '',
    address: 'Įsruties g. 41-3, LT-06235 Vilniaus m.',
    capital: { amount: 2500, currency: 'Eur', since: '2026-10-01' },
    late_filing: false,
    balance_sheets: [],
    profit_and_loss: [],
    source: got.source,
  })
  assert.match(
    String(got.source),
    /^Registrų centras, .*CC BY 4\.0/,
    'the register under its licence',
  )
})

test('the office and capital are the latest registered, wherever the API lists them', async () => {
  const got = await company(await world(), '305000001')
  assert.equal(got.address, 'Įsruties g. 7, LT-01100 Vilniaus m.')
  assert.deepEqual(got.capital, { amount: 9000, currency: 'Eur', since: '2024-03-01' })
})

test("a company's statements are its last three years, each as last filed", async () => {
  const made = await world()
  const got = await company(made, '304852466')
  assert.deepEqual(got.profit_and_loss, [
    year({ standard: PROFIT, year: '2024', filed: '2025-10-30' }, [
      ['PARDAVIMO PAJAMOS', 62066],
      ['GRYNASIS PELNAS (NUOSTOLIAI)', 4437],
    ]),
    year({ standard: PROFIT, year: '2023', filed: '2024-07-24' }, [
      ['PARDAVIMO PAJAMOS', 2400],
      ['GRYNASIS PELNAS (NUOSTOLIAI)', 193],
    ]),
    year({ standard: PROFIT, year: '2022', filed: '2023-06-01' }, [
      ['PARDAVIMO PAJAMOS', 1000],
      ['GRYNASIS PELNAS (NUOSTOLIAI)', -1687],
    ]),
  ])
  assert.deepEqual(got.balance_sheets, [
    year({ standard: BALANCE, year: '2024', filed: '2025-10-30' }, [
      ['TRUMPALAIKIS TURTAS', 13532],
      ['NUOSAVAS KAPITALAS', 8000],
    ]),
  ])
  assert.equal(got.late_filing, true)
  assert.equal(got.capital, null, 'no capital on record')
  assert.equal(got.address, '5 korp. 2, LT-14001 Pikeliškių k.', 'the building in its village')
  // Every year's lines in one answer, ordered here: the API sorting this table answered 500 now and then.
  assert.equal(
    made.register.asked(
      'jar/pelno_ataskaitos/PelnoAtaskaita?juridinis_asmuo._id="id-pikselana"&' +
        'select(standard_name,line_name,reiksme,laikotarpis_nuo,laikotarpis_iki,reg_date)&limit(1000)',
    ),
    1,
    made.register.seen.join('\n'),
  )
  assert.equal(made.register.asked('sort('), 0, 'the API was asked to sort')
})

test('a code the register does not hold is an error that says so', async () => {
  const { client } = await world()
  const answer = await client.call('jar_company', { code: '111111111' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /111111111/)
  assert.match(answer.text, /no legal entity/)
})

test('a code sent as a number is taken too', async () => {
  const { client } = await world()
  const answer = await client.call('jar_company', { code: 308105472 })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /"code":"308105472"/)
})

test('a company call refused halfway is an error, not a partial company', async () => {
  const { client, register } = await world()
  await client.call('jar_search', { query: 'selan' })
  register.refusing = 429
  const answer = await client.call('jar_company', { code: '308105472' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /429/)
})

// One answer holds a thousand lines; past them the API's own order decides which years are cut, so the latest three
// could not be told: an error, never three years that are not the last.
test('statements past one answer are an error, not the wrong years', async () => {
  const { client } = await world()
  const answer = await client.call('jar_company', { code: '300000001' })
  assert.equal(answer.isError, true, answer.text.slice(0, 200))
  assert.match(answer.text, /more statement lines/)
})
