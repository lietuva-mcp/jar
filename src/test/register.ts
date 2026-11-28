import assert from 'node:assert/strict'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { setTimeout as sleep } from 'node:timers/promises'
import { configFrom } from '#config'
import { serverFor } from '#serve'
import { Client } from '#test/client'
import { FakeSite, html, json, redirect } from '#test/fake-site'

export type Row = Record<string, unknown>

function ref(id: string): Row {
  return { _id: id }
}

/** Two entities the register holds, the second deregistered; Pikselana files its statements. */
export const selan: Row = {
  _id: 'id-selan',
  ja_kodas: 308105472,
  ja_pavadinimas: 'Selan, UAB',
  reg_data: '2026-08-18',
  isreg_data: null,
  forma: ref('form-uab'),
  statusas: ref('status-none'),
  stat_data: '2026-08-18',
}
const selana: Row = {
  _id: 'id-selana',
  ja_kodas: 302578671,
  ja_pavadinimas: 'UAB "Selana"',
  reg_data: '2011-01-04',
  isreg_data: '2023-10-10',
  forma: ref('form-uab'),
  statusas: ref('status-gone'),
  stat_data: '2023-10-10',
}
const big: Row = {
  _id: 'id-big',
  ja_kodas: 300000001,
  ja_pavadinimas: 'AB Didelė',
  reg_data: '1991-01-01',
  forma: ref('form-uab'),
  statusas: ref('status-none'),
}
const pikselana: Row = {
  _id: 'id-pikselana',
  ja_kodas: 304852466,
  ja_pavadinimas: 'UAB "Pikselana"',
  reg_data: '2018-06-01',
  isreg_data: null,
  forma: ref('form-uab'),
  statusas: ref('status-none'),
  stat_data: '2018-06-01',
}
/** An entity that moved office and changed its capital twice, the API listing the current of each in the middle. */
const moved: Row = {
  _id: 'id-moved',
  ja_kodas: 305000001,
  ja_pavadinimas: 'UAB "Persikėlusi"',
  reg_data: '2015-05-05',
  isreg_data: null,
  forma: ref('form-uab'),
  statusas: ref('status-none'),
  stat_data: '2015-05-05',
}

export const PROFIT = 'PELNO (NUOSTOLIŲ) ATASKAITA (Trumpa)'
export const BALANCE = 'BALANSAS (Sutrumpintas)'

/** One statement filed for one year. */
export type Filing = { standard: string; year: string; filed: string }

/** Pikselana's filings: its profit and loss for four years, 2023's filed twice, and one balance sheet. */
const PROFIT_2021: Filing = { standard: PROFIT, year: '2021', filed: '2022-05-27' }
const PROFIT_2022: Filing = { standard: PROFIT, year: '2022', filed: '2023-06-01' }
const PROFIT_2023: Filing = { standard: PROFIT, year: '2023', filed: '2024-05-01' }
const PROFIT_2023_REFILED: Filing = { standard: PROFIT, year: '2023', filed: '2024-07-24' }
const PROFIT_2024: Filing = { standard: PROFIT, year: '2024', filed: '2025-10-30' }
const BALANCE_2024: Filing = { standard: BALANCE, year: '2024', filed: '2025-10-30' }

/** One line of a statement filed for one year. */
function line(filing: Filing, name: string, value: unknown): Row {
  return {
    standard_name: filing.standard,
    line_name: name,
    reiksme: value,
    laikotarpis_nuo: `${filing.year}-01-01`,
    laikotarpis_iki: `${filing.year}-12-31`,
    reg_date: filing.filed,
  }
}

function rowsFor(model: string, query: string): Row[] {
  const has = (s: string) => query.includes(s)
  switch (model) {
    case 'jar/formos_statusai/Forma':
      return [{ _id: 'form-uab', pavadinimas: 'Uždaroji akcinė bendrovė' }]
    case 'jar/formos_statusai/Statusas':
      return [
        { _id: 'status-none', pavadinimas: 'Teisinis statusas neįregistruotas' },
        { _id: 'status-gone', pavadinimas: 'Išregistruotas' },
      ]
    case 'jar/iregistruoti/JuridinisAsmuo':
      return entities(has)
  }
  return companyParts(model, has)
}

function entities(has: (s: string) => boolean): Row[] {
  if (has('ja_kodas=308105472')) return [selan]
  if (has('ja_kodas=304852466')) return [pikselana]
  if (has('ja_kodas=300000001')) return [big]
  if (has('ja_kodas=305000001')) return [moved]
  if (has('ja_pavadinimas.lower().contains("selan")') && has('isreg_data=null')) return [selan]
  if (has('ja_pavadinimas.lower().contains("selan")')) return [selan, selana]
  return []
}

/**
 * What the register holds about Selan (an office in premises, its capital), Pikselana (a building in a village, late
 * with its statements, which it filed for four years and refiled once) and the others, out of order.
 */
function companyParts(model: string, has: (s: string) => boolean): Row[] {
  return model.startsWith('ar/') ? addressRows(model, has) : entityRows(model, has)
}

/** The entity's own rows, each asked by its row id: its offices, capital, lateness and statements. */
function entityRows(model: string, has: (s: string) => boolean): Row[] {
  const asked = (id: string) => has(`juridinis_asmuo._id="${id}"`)
  switch (true) {
    case model === 'jar/buveines/Buveine' && asked('id-selan'):
      return [
        { adresas: ref('address-before'), adresas_nuo: '2026-08-18' },
        { adresas: ref('address-selan'), adresas_nuo: '2026-10-01' },
      ]
    case model === 'jar/buveines/Buveine' && asked('id-pikselana'):
      return [{ adresas: ref('address-pikselana'), adresas_nuo: '2018-06-01' }]
    case model === 'jar/buveines/Buveine' && asked('id-moved'):
      return [
        { adresas: ref('address-old'), adresas_nuo: '2019-01-01' },
        { adresas: ref('address-moved'), adresas_nuo: '2024-03-01' },
        { adresas: ref('address-first'), adresas_nuo: '2015-05-05' },
      ]
    case model === 'jar/ja_kapitalas/JuridinisAsmuoKapitalas' && asked('id-selan'):
      return [
        { reiksme: 2500.0, valiuta: 'Eur', data_nuo: '2026-10-01' },
        { reiksme: 1000.0, valiuta: 'Eur', data_nuo: '2026-08-18' },
      ]
    case model === 'jar/ja_kapitalas/JuridinisAsmuoKapitalas' && asked('id-moved'):
      return [
        { reiksme: 1000, valiuta: 'Eur', data_nuo: '2015-05-05' },
        { reiksme: 9000, valiuta: 'Eur', data_nuo: '2024-03-01' },
        { reiksme: 4000, valiuta: 'Eur', data_nuo: '2019-01-01' },
      ]
    case model === 'jar/pelno_ataskaitos/PelnoAtaskaita' && asked('id-big'):
      return Array.from({ length: 1000 }, (_, i) =>
        line(
          { standard: PROFIT, year: String(1000 + i), filed: '2026-01-01' },
          'PARDAVIMO PAJAMOS',
          i,
        ),
      )
    case model === 'jar/fa_veluojantys/VeluojantisPateikti' &&
      asked('id-pikselana') &&
      has('veluojantis_iki=null'):
      return [{ veluojantis_iki: null }]
    case model === 'jar/balanso_ataskaitos/BalansoAtaskaita' && asked('id-pikselana'):
      return [
        line(BALANCE_2024, 'TRUMPALAIKIS TURTAS', 13532),
        line(BALANCE_2024, 'NUOSAVAS KAPITALAS', 8000),
      ]
    case model === 'jar/pelno_ataskaitos/PelnoAtaskaita' && asked('id-pikselana'):
      return [
        line(PROFIT_2021, 'PARDAVIMO PAJAMOS', 0),
        line(PROFIT_2023, 'PARDAVIMO PAJAMOS', 2000),
        line(PROFIT_2023_REFILED, 'PARDAVIMO PAJAMOS', 2400),
        line(PROFIT_2024, 'PARDAVIMO PAJAMOS', 62066),
        line(PROFIT_2023_REFILED, 'GRYNASIS PELNAS (NUOSTOLIAI)', 193),
        line(PROFIT_2023, 'GRYNASIS PELNAS (NUOSTOLIAI)', 100),
        line(PROFIT_2023, 'KITOS VEIKLOS PAJAMOS', 50),
        line(PROFIT_2024, 'GRYNASIS PELNAS (NUOSTOLIAI)', 4437),
        line(PROFIT_2023_REFILED, 'GRYNASIS PELNAS (NUOSTOLIAI)', 193),
        line(PROFIT_2022, 'PARDAVIMO PAJAMOS', 1000),
        line(PROFIT_2022, 'GRYNASIS PELNAS (NUOSTOLIAI)', -1687),
      ]
  }
  return []
}

/** The address register's rows: the premises, buildings, streets and places the offices are at. */
function addressRows(model: string, has: (s: string) => boolean): Row[] {
  switch (true) {
    case model === 'ar/patalpa/Patalpa' && has('aob_kodas._id="address-selan"'):
      return [{ pastatas: ref('building-selan'), patalpos_nr: '3' }]
    case model === 'ar/pastatas/Pastatas' && has('_id="building-selan"'):
      return [
        {
          gatve: ref('street'),
          gyvenamoji_vietove: ref('vilnius'),
          nr: '41',
          korpuso_nr: null,
          pasto_kodas: 'LT-06235',
        },
      ]
    case model === 'ar/pastatas/Pastatas' && has('aob_kodas._id="address-pikselana"'):
      return [
        {
          gatve: null,
          gyvenamoji_vietove: ref('village'),
          nr: '5',
          korpuso_nr: '2',
          pasto_kodas: 'LT-14001',
        },
      ]
    case model === 'ar/pastatas/Pastatas' && has('aob_kodas._id="address-moved"'):
      return [
        {
          gatve: ref('street'),
          gyvenamoji_vietove: ref('vilnius'),
          nr: '7',
          korpuso_nr: null,
          pasto_kodas: 'LT-01100',
        },
      ]
    case model === 'ar/gatve/Gatve' && has('_id="street"'):
      return [{ pavadinimas: 'Įsruties', tipo_santrumpa: 'g.' }]
    case model === 'ar/gyvenamojivietove/GyvenamojiVietove' && has('_id="vilnius"'):
      return [{ pavadinimas: 'Vilnius', pavadinimas_k: 'Vilniaus', tipo_santrumpa: 'm.' }]
    case model === 'ar/gyvenamojivietove/GyvenamojiVietove' && has('_id="village"'):
      return [{ pavadinimas: 'Pikeliškės', pavadinimas_k: 'Pikeliškių', tipo_santrumpa: 'k.' }]
  }
  return []
}

/** data.gov.lt's API on 127.0.0.1: each model's rows for the filter asked, every query recorded. */
export class FakeRegister {
  /** Each query as model?filter, its escapes decoded. */
  readonly seen: string[] = []
  /** Each query as sent, before its escapes are decoded. */
  readonly raw: string[] = []
  /** When each request arrived, by performance.now(). */
  readonly arrived: number[] = []
  /** The status every request is answered with instead of rows, when not 0. */
  refusing = 0
  /** How many requests in a row are answered fault before rows are, as the real API does now and then. */
  failing = 0
  fault = 500
  /** The status answered once failing runs out, instead of rows, when not 0. */
  thenRefusing = 0
  /** A body answered to every request in place of rows: an outage page, or an API that changed its shape. */
  answering: string | null = null
  /** Where every request is redirected to, when set. */
  redirecting: string | null = null
  /** While set, every request is held until it settles: an API that hangs. */
  holding: Promise<void> | null = null
  private site: FakeSite | null = null

  static async start(): Promise<FakeRegister> {
    const register = new FakeRegister()
    register.site = await FakeSite.start((request, response) => register.serve(request, response))
    return register
  }

  get origin(): string {
    return this.site?.origin ?? ''
  }

  get agents(): string[] {
    return this.site?.agents ?? []
  }

  /** Once a request has arrived; past two seconds without one, the test fails rather than hangs. */
  async firstRequest(): Promise<void> {
    const until = performance.now() + 2_000
    while (this.seen.length === 0) {
      if (performance.now() > until) assert.fail('the register was never asked')
      await sleep(5)
    }
  }

  /** How many queries held fragment, decoded. */
  asked(fragment: string): number {
    return this.seen.filter((q) => q.includes(fragment)).length
  }

  close(): Promise<void> {
    return this.site?.close() ?? Promise.resolve()
  }

  private serve(request: IncomingMessage, response: ServerResponse): void {
    const target = request.url ?? '/'
    const at = target.indexOf('?')
    const raw = at < 0 ? '' : target.slice(at + 1)
    const model = (at < 0 ? target : target.slice(0, at)).replace(/^\/datasets\/gov\/rc\//, '')
    let query: string
    try {
      query = decodeURIComponent(raw.replaceAll('+', ' '))
    } catch {
      html(response, '', 400)
      return
    }
    this.seen.push(`${model}?${query}`)
    this.raw.push(raw)
    this.arrived.push(performance.now())
    if (this.holding === null) {
      this.answer(response, model, query)
      return
    }
    void this.holding.then(() => {
      if (!response.destroyed) this.answer(response, model, query)
    })
  }

  private answer(response: ServerResponse, model: string, query: string): void {
    if (this.redirecting !== null) redirect(response, this.redirecting)
    else if (this.refusing !== 0) html(response, '', this.refusing)
    // Counted down only once past a refusal, so a fault's count is the faults answered.
    else if (this.failing-- > 0) html(response, '', this.fault)
    else if (this.thenRefusing !== 0) html(response, '', this.thenRefusing)
    else if (this.answering !== null) html(response, this.answering)
    else json(response, { _data: rowsFor(model, query) })
  }
}

export type World = { client: Client; register: FakeRegister }

/** The pace a test's server keeps: short, so a suite of ten-request calls stays quick. */
export const TEST_PACE_MS = 1

const worlds: World[] = []

/** The server under test over a fake of the register's API; closeWorlds ends it. */
export async function world(pace = TEST_PACE_MS, env: Record<string, string> = {}): Promise<World> {
  const register = await FakeRegister.start()
  const client = new Client(serverFor({ ...configFrom(env), api: register.origin, pace }))
  await client.request('initialize', { protocolVersion: '2025-06-18', capabilities: {} })
  const made = { client, register }
  worlds.push(made)
  return made
}

export async function closeWorlds(): Promise<void> {
  for (const made of worlds.splice(0)) {
    await made.client.close()
    await made.register.close()
  }
}
