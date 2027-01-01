import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { configFrom } from '#config'
import { BusyError } from '#errors/busy-error'
import { quoted } from '#jar/spinta'
import { today } from '#markdown'
import { serverFor } from '#serve'
import { MAX_QUEUE_MS, PACE_MS, Pacer } from '#site/pacer'
import { FakeSite } from '#test/fake-site'
import { closeWorlds, TEST_PACE_MS, world } from '#test/register'

afterEach(closeWorlds)

test('a search by name answers registered entities, their form and status named', async () => {
  const { client, register } = await world()
  const answer = await client.call('jar_search', { query: '  Selan ' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(
    answer.text,
    [
      '## Legal entities: "Selan", 1 found',
      '',
      '| Code | Name | Legal form | Legal status | Registered | Deregistered |',
      '| --- | --- | --- | --- | --- | --- |',
      '| 308105472 | Selan, UAB | Uždaroji akcinė bendrovė | Teisinis statusas neįregistruotas | 2026-08-18 | — |',
      '',
      `_Source: Registrų centras, Juridinių asmenų registras (open data, get.data.gov.lt), CC BY 4.0, read ${today()}._`,
    ].join('\n'),
  )
  assert.equal(
    register.asked('ja_pavadinimas.lower().contains("selan")&isreg_data=null'),
    1,
    `want one case-blind name search over registered entities, asked ${register.seen.join(' ')}`,
  )
})

test('a search includes deregistered entities only when asked', async () => {
  const { client } = await world()
  const answer = await client.call('jar_search', { query: 'selan', include_deregistered: true })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /^## Legal entities: "selan", deregistered included, 2 found\n/)
  assert.match(
    answer.text,
    /\n\| 302578671 \| UAB "Selana" \| Uždaroji akcinė bendrovė \| Išregistruotas \| 2011-01-04 \| 2023-10-10 \|\n/,
  )
})

test('a search that fills its limit says so, as more may match', async () => {
  const { client } = await world()
  const answer = await client.call('jar_search', {
    query: 'selan',
    include_deregistered: true,
    limit: 2,
  })
  assert.equal(answer.isError, false, answer.text)
  assert.match(
    answer.text,
    /^## Legal entities: "selan", deregistered included, 2 found, the limit\n/,
  )
})

test('a search that finds nothing is one sentence saying what was searched', async () => {
  const { client } = await world()
  const said = async (args: Record<string, unknown>) => {
    const answer = await client.call('jar_search', args)
    assert.equal(answer.isError, false, answer.text)
    return answer.text
  }
  assert.equal(
    await said({ query: 'nėra tokios' }),
    'No registered legal entity has "nėra tokios" in its name.',
  )
  assert.equal(
    await said({ query: 'nėra tokios', include_deregistered: true }),
    'No legal entity, registered or deregistered, has "nėra tokios" in its name.',
  )
  assert.equal(
    await said({ query: '111111111' }),
    'No legal entity, registered or deregistered, has the code 111111111.',
  )
})

test("a digits-only query is the entity's code", async () => {
  const { client, register } = await world()
  const answer = await client.call('jar_search', { query: '308105472' })
  assert.equal(answer.isError, false, answer.text)
  assert.match(answer.text, /\n\| 308105472 \| Selan, UAB \|/)
  assert.equal(register.asked('ja_kodas=308105472'), 1, register.seen.join(' '))
})

test('a quote in the query cannot end the search text', async () => {
  const { client, register } = await world()
  await client.call('jar_search', { query: 'selan")&ja_kodas=1&x=("' })
  assert.equal(register.asked('JuridinisAsmuo'), 1, register.seen.join(' '))
  for (const q of register.seen.filter((q) => q.includes('JuridinisAsmuo'))) {
    assert.ok(q.includes('contains("selan)&ja_kodas=1&x=(")'), `${q}: the text left its string`)
  }
  for (const raw of register.raw) {
    assert.ok(!raw.includes('&ja_kodas=1'), `${raw}: the text's & is a filter of its own`)
  }
})

test('a search is the filter the API reads, its text escaped whole', async () => {
  const { client, register } = await world()
  await client.call('jar_search', { query: 'Vilniaus  Vandenys', limit: 5 })
  assert.equal(
    register.raw.at(-1),
    'ja_pavadinimas.lower().contains(%22vilniaus%20vandenys%22)&isreg_data=null&' +
      'select(_id,ja_kodas,ja_pavadinimas,reg_data,isreg_data,forma,statusas,stat_data)&limit(5)',
  )
  // All but letters, digits and -_.~ escaped, a space as %20, as the API has always been asked.
  assert.equal(
    quoted("ąžuolas & co (1)!*'~-_."),
    '%22%C4%85%C5%BEuolas%20%26%20co%20%281%29%21%2A%27~-_.%22',
  )
  assert.equal(quoted('a+b=c/d?e#f;g:h@i,j$k'), '%22a%2Bb%3Dc%2Fd%3Fe%23f%3Bg%3Ah%40i%2Cj%24k%22')
})

test('a broken character in the query is searched as the replacement character, not a crash', async () => {
  const { client, register } = await world()
  const answer = await client.call('jar_search', { query: 'selan\ud800' })
  assert.equal(answer.isError, false, answer.text)
  assert.ok(register.raw.at(-1)?.includes('%22selan%EF%BF%BD%22'), register.raw.at(-1))
})

test('the forms and statuses are read once per server', async () => {
  const { client, register } = await world()
  await client.call('jar_search', { query: 'selan' })
  await client.call('jar_search', { query: 'selan' })
  assert.equal(register.asked('formos_statusai/Forma'), 1)
  assert.equal(register.asked('formos_statusai/Statusas'), 1)
})

test('calls on a cold server share one read of the forms and statuses', async () => {
  const { client, register } = await world()
  const answers = await Promise.all([
    client.call('jar_search', { query: 'selan' }),
    client.call('jar_search', { query: '308105472' }),
  ])
  for (const answer of answers) assert.equal(answer.isError, false, answer.text)
  assert.equal(register.asked('formos_statusai/Forma'), 1)
})

test('a failed read of the forms is not kept, so the next call reads them again', async () => {
  const { client, register } = await world()
  register.refusing = 503
  assert.equal((await client.call('jar_search', { query: 'selan' })).isError, true)
  register.refusing = 0
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(register.asked('formos_statusai/Forma'), 2)
})

test('a caller waiting on the shared read is answered when it gives up, not when the API does', async () => {
  const { client, register } = await world()
  let release = () => {}
  register.holding = new Promise((resolve) => {
    release = resolve
  })
  const first = client.call('jar_search', { query: 'selan' })
  await register.firstRequest()
  const second = client.call('jar_search', { query: 'selan' })
  await sleep(50)
  client.notify('notifications/cancelled', { requestId: 3 })
  const started = performance.now()
  const answer = await second
  assert.equal(answer.isError, true, answer.text)
  assert.ok(performance.now() - started < 1000, 'the waiting caller was held by the hanging API')
  register.holding = null
  release()
  assert.equal((await first).isError, false)
})

test('a caller who gives up does not stop the shared read for the next', async () => {
  const { client, register } = await world()
  let release = () => {}
  register.holding = new Promise((resolve) => {
    release = resolve
  })
  const first = client.call('jar_search', { query: 'selan' })
  await register.firstRequest()
  client.notify('notifications/cancelled', { requestId: 2 })
  assert.equal((await first).isError, true)
  register.holding = null
  release()
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, false, answer.text)
  assert.equal(register.asked('formos_statusai/Forma'), 1)
})

test('the register refusing is an error, sent once and never retried', async () => {
  for (const status of [403, 404, 429, 503]) {
    const { client, register } = await world()
    register.refusing = status
    const answer = await client.call('jar_search', { query: 'selan' })
    assert.equal(answer.isError, true, answer.text)
    assert.match(answer.text, new RegExp(`HTTP ${status}, asked once`))
    assert.equal(register.seen.length, 1, `${status} was asked ${register.seen.length} times`)
  }
})

test('bad arguments are refused before the register is asked', async () => {
  const { client, register } = await world()
  for (const args of [
    { query: ' ' },
    { query: 'a' },
    {},
    { query: 'a'.repeat(201) },
    { query: 'selan', limit: 0 },
    { query: 'selan', limit: 21 },
    { query: 'selan', limit: 2.5 },
    { query: 'selan', limit: '10' },
    { query: 308105472 },
    { query: 'selan', include_deregistered: 'yes' },
  ]) {
    const answer = await client.call('jar_search', args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
  }
  for (const args of [
    { code: '30810547a' },
    { code: '1234567890' },
    { code: '' },
    {},
    { code: 3081054.5 },
    { code: true },
    { code: '012345678' },
  ]) {
    const answer = await client.call('jar_company', args)
    assert.equal(answer.isError, true, `${JSON.stringify(args)} answered ${answer.text}`)
  }
  assert.equal(register.seen.length, 0)

  const said = async (tool: string, args: Record<string, unknown>) =>
    (await client.call(tool, args)).text
  assert.equal(await said('jar_search', { query: 'a' }), 'query must be 2 to 200 characters')
  assert.equal(await said('jar_search', { query: 'selan', limit: 21 }), 'limit must be 1 to 20')
  assert.match(
    await said('jar_search', { query: 7 }),
    /^the arguments are not the shape jar_search takes: /,
  )
  assert.equal(
    await said('jar_company', { code: '30810547a' }),
    "code must be an entity's code of 7 to 9 digits, such as 121215434",
  )
})

test("the tools are listed under the server's own name", async () => {
  const { client } = await world()
  const listed = await client.request('tools/list', {})
  const names = (listed.result as { tools: { name: string }[] }).tools.map((t) => t.name)
  assert.deepEqual(names.sort(), ['jar_company', 'jar_search'])
})

test('an API that is no origin stops the server being built', () => {
  for (const api of ['', 'get.data.gov.lt', 'https://', 'mailto:someone']) {
    assert.throws(() => serverFor({ ...configFrom({}), api }), /origin/, api)
  }
})

// The API answers 500 to about one request in thirty, the same request a moment later answering (2026-11-26).
test('a server fault is asked once more and answered when it passes', async () => {
  for (const fault of [500, 502, 504]) {
    const { client, register } = await world()
    register.failing = 1
    register.fault = fault
    const answer = await client.call('jar_search', { query: 'selan' })
    assert.equal(answer.isError, false, `${fault}: ${answer.text}`)
    assert.match(answer.text, /Selan, UAB/)
    assert.equal(register.asked('formos_statusai/Forma'), 2, `${fault} was not asked again once`)
  }
})

test('a server fault twice in a row is an error and not asked a third time', async () => {
  const { client, register } = await world()
  register.failing = 5
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /500/)
  assert.match(answer.text, /failed with HTTP 500 twice in a row/)
  assert.equal(register.seen.length, 2)
})

test('a refusal after a fault says the request was sent twice', async () => {
  const { client, register } = await world()
  register.failing = 1
  register.thenRefusing = 429
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /429/)
  assert.match(answer.text, /asked twice/)
  assert.doesNotMatch(answer.text, /sent once|asked once/)
  assert.equal(register.seen.length, 2)
})

test("an answer that is no rows says the API answered it, in the API's words", async () => {
  const { client, register } = await world()
  register.answering = '<html><body>Techniniai darbai</body></html>'
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /API/)
  assert.doesNotMatch(answer.text, /page|listing/)
  assert.equal(register.seen.length, 1, 'an unreadable answer was asked again')
})

test('an answer of another shape is an error, never rows it does not hold', async () => {
  for (const body of [
    '{"rows":[]}',
    '{"_data":{}}',
    '{"_data":null}',
    '[]',
    'null',
    '{"_data":[7]}',
    '{"_data":[{"_id":1,"pavadinimas":"Uždaroji akcinė bendrovė"}]}',
    `{"_data":[],"padding":"${'x'.repeat(8 * 1024 * 1024)}"}`,
  ]) {
    const { client, register } = await world()
    register.answering = body
    const answer = await client.call('jar_search', { query: 'selan' })
    assert.equal(answer.isError, true, `${body.slice(0, 60)} answered ${answer.text}`)
    assert.match(answer.text, /not its rows/)
  }
})

test('the API redirecting is an error, the redirect never followed', async () => {
  const elsewhere = await FakeSite.start((_request, response) => response.end('{"_data":[]}'))
  try {
    for (const target of [`${elsewhere.origin}/datasets/gov/rc/x`, '/datasets/gov/rc/elsewhere']) {
      const { client, register } = await world()
      register.redirecting = target
      const answer = await client.call('jar_search', { query: 'selan' })
      assert.equal(answer.isError, true, answer.text)
      assert.match(answer.text, /redirected/)
      assert.equal(register.seen.length, 1, 'the redirect was followed')
    }
    assert.equal(elsewhere.seen.length, 0)
  } finally {
    await elsewhere.close()
  }
})

test('an API that cannot be reached says so', async () => {
  const { client, register } = await world()
  await register.close()
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, true, answer.text)
  assert.match(answer.text, /could not be reached/)
})

test('the API is asked at most once per pace, a fault asked again in its turn, the first at once', async () => {
  const { client, register } = await world(PACE_MS)
  register.failing = 1
  const started = performance.now()
  const answer = await client.call('jar_search', { query: 'selan' })
  assert.equal(answer.isError, false, answer.text)
  const [first, ...rest] = register.arrived
  assert.equal(rest.length, 3, register.seen.join(' '))
  assert.ok((first ?? Number.POSITIVE_INFINITY) - started < PACE_MS, 'the first request waited')
  rest.forEach((at, i) => {
    // Held to the first call, not to the request before: one that arrives late shortens the gap after it, never this.
    const since = at - started
    assert.ok(
      since >= PACE_MS * (i + 1) - 1,
      `request ${i + 2} came ${since.toFixed(0)} ms after the first call`,
    )
  })
})

test('the API is paced at 250 ms: at 100 it answered 429 within a minute', () => {
  assert.equal(PACE_MS, 250)
  assert.equal(configFrom({}).pace, PACE_MS)
  assert.equal(configFrom({}).api, 'https://get.data.gov.lt')
})

// One agent's burst would otherwise book minutes of turns and queue every other call behind it.
test('a turn further off than the queue is refused at once and books nothing', async () => {
  const pacer = new Pacer(MAX_QUEUE_MS / 2 + 100)
  const waiting = new AbortController()
  const booked = [pacer.wait(waiting.signal), pacer.wait(waiting.signal)]
  const started = performance.now()
  await assert.rejects(pacer.wait(waiting.signal), BusyError)
  assert.ok(performance.now() - started < 50, 'refusing was not at once')
  await sleep(300)
  // Had the refused call booked its turn, this one's would be past the queue too.
  const next = pacer.wait(waiting.signal)
  const refused = await Promise.race([
    next.then(
      () => false,
      (error: unknown) => error instanceof BusyError,
    ),
    sleep(50, false),
  ])
  assert.equal(refused, false, 'the refused call booked a turn')
  waiting.abort()
  await Promise.allSettled([...booked, next])
})

test('the register is told who is asking, and who runs the server when someone hosts it', async () => {
  const own = await world()
  await own.client.call('jar_search', { query: '308105472' })
  assert.match(
    own.register.agents[0] ?? '',
    /^lietuva-mcp-jar\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/lietuva-mcp\/jar\)$/,
  )

  const hosted = await world(TEST_PACE_MS, { LIETUVA_MCP_OPERATOR: 'example.com' })
  await hosted.client.call('jar_search', { query: '308105472' })
  assert.match(
    hosted.register.agents[0] ?? '',
    /\(\+https:\/\/github\.com\/lietuva-mcp\/jar; operated by example\.com\)$/,
  )
})

test('an operator name that could forge the user agent stops the server at start', () => {
  for (const operator of ['', 'a b', 'x) Mozilla/5.0 (', 'x'.repeat(101)]) {
    assert.throws(() => configFrom({ LIETUVA_MCP_OPERATOR: operator }), /LIETUVA_MCP_OPERATOR/)
  }
})

test('a call the client cancels stops waiting for its turn', async () => {
  const { client } = await world(PACE_MS)
  await client.call('jar_search', { query: '308105472' })
  const pending = client.call('jar_search', { query: '308105472' })
  await sleep(20)
  client.notify('notifications/cancelled', { requestId: 3 })
  const started = performance.now()
  const answer = await pending
  assert.equal(answer.isError, true)
  assert.ok(performance.now() - started < PACE_MS / 2, 'the cancelled call still waited its turn')
})

test('what is not JSON-RPC, or a method nobody serves, is an error and the server keeps serving', async () => {
  const { client } = await world()
  const unknown = await client.request('resources/list', {})
  assert.equal((unknown.error as { code: number }).code, -32601)
  client.send('{not json')
  const ping = await client.request('ping', {})
  assert.deepEqual(ping.result, {})
})

test('the version the server answers with is the one package.json publishes', async () => {
  const { readFile } = await import('node:fs/promises')
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const { VERSION } = await import('#version')
  assert.equal(VERSION, pkg.version)
})
