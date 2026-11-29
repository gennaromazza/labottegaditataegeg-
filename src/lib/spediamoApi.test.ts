import { creaClientSpediamo, ErroreSpediamo } from './spediamoApi'

const CHIAVE = 'chiave-finta-di-prova'

function risposta(status: number, corpo: unknown, tipo = 'application/json') {
  return new Response(typeof corpo === 'string' ? corpo : JSON.stringify(corpo), { status, headers: { 'Content-Type': tipo } })
}

function conRisposta(r: Response | (() => never)) {
  const chiamate: { url: URL; init: RequestInit }[] = []
  const finto = (async (url: string, init: RequestInit) => {
    chiamate.push({ url: new URL(url), init })
    if (typeof r === 'function') return r()
    return r.clone() // il corpo si legge una volta sola
  }) as unknown as typeof fetch
  return { client: creaClientSpediamo(CHIAVE, finto), chiamate }
}

const intestazione = (init: RequestInit, nome: string) => (init.headers as Record<string, string>)[nome]

async function errore(p: Promise<unknown>): Promise<ErroreSpediamo> {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(ErroreSpediamo)
    return e as ErroreSpediamo
  }
  throw new Error('doveva fallire')
}

describe('richieste', () => {
  it('crea: POST con i parametri nell\'indirizzo, chiave nell\'intestazione Bearer e mai nell\'indirizzo', async () => {
    const { client, chiamate } = conRisposta(risposta(201, { id: 'a', status: 'DRAFT' }))
    const s = await client.crea({ recipientName: 'Anna & Co', packages: '1:0.5:5:20:15:' })
    expect(s.id).toBe('a')
    const { url, init } = chiamate[0]
    expect(init.method).toBe('POST')
    expect(url.origin + url.pathname).toBe('https://api.spediamo.it/v1/shipments')
    expect(url.searchParams.get('recipientName')).toBe('Anna & Co')
    expect(url.searchParams.get('packages')).toBe('1:0.5:5:20:15:')
    expect(url.href).not.toContain(CHIAVE)
    expect(intestazione(init, 'Authorization')).toBe(`Bearer ${CHIAVE}`)
    expect(intestazione(init, 'Content-Type')).toContain('application/x-www-form-urlencoded')
    expect(intestazione(init, 'If-Match')).toBeUndefined()
  })

  it('modifica ed elimina: PATCH e DELETE con If-Match', async () => {
    const { client, chiamate } = conRisposta(risposta(200, { id: 'a', status: 'DRAFT' }))
    await client.modifica('a/b', { type: 'DOMESTIC' })
    await client.elimina('a/b')
    expect(chiamate.map((c) => c.init.method)).toEqual(['PATCH', 'DELETE'])
    expect(chiamate[0].url.pathname).toBe('/v1/shipments/a%2Fb')
    expect(chiamate.map((c) => intestazione(c.init, 'If-Match'))).toEqual(['*', '*'])
  })

  it('letture: dettaglio, elenco, impostazioni e mittenti', async () => {
    const { client, chiamate } = conRisposta(risposta(200, []))
    await client.elenco('booked')
    await client.mittenti()
    expect(chiamate.map((c) => c.url.pathname + c.url.search)).toEqual([
      '/v1/shipments/search/booked',
      '/v1/addresses/stream?type=DOMESTIC',
    ])
    const dettaglio = conRisposta(risposta(200, { id: 'a', status: 'BOOKED' }))
    await dettaglio.client.leggi('a')
    await dettaglio.client.impostazioni()
    expect(dettaglio.chiamate.map((c) => c.url.pathname + c.url.search)).toEqual(['/v1/shipments/a', '/v1/shipments/settings?type=DOMESTIC'])
  })

  it('etichetta: chiede un PDF e restituisce il file', async () => {
    const { client, chiamate } = conRisposta(risposta(200, '%PDF-1.4', 'application/pdf'))
    const file = await client.etichetta('a')
    expect(await file.text()).toBe('%PDF-1.4')
    expect(chiamate[0].url.pathname).toBe('/v1/waybills/a/pdf')
    expect(chiamate[0].url.searchParams.get('includeManifest')).toBe('true')
    expect(intestazione(chiamate[0].init, 'Accept')).toBe('application/pdf')
  })

  it('toglie spazi e a capo incollati insieme alla chiave', async () => {
    const chiamate: RequestInit[] = []
    const client = creaClientSpediamo(`  ${CHIAVE}\n`, (async (_u: string, init: RequestInit) => {
      chiamate.push(init)
      return risposta(200, [])
    }) as unknown as typeof fetch)
    await client.elenco('draft')
    expect(intestazione(chiamate[0], 'Authorization')).toBe(`Bearer ${CHIAVE}`)
  })
})

describe('errori', () => {
  it('chiave sbagliata o revocata', async () => {
    const { client } = conRisposta(risposta(401, { error: 401, message: 'Unauthorized' }))
    const e = await errore(client.elenco('draft'))
    expect(e.tipo).toBe('chiave')
    expect(e.message).toContain('chiave')
    expect(e.message).not.toContain(CHIAVE)
  })

  it('dati rifiutati: dice in italiano quale campo', async () => {
    const { client } = conRisposta(
      risposta(400, {
        errors: [
          { field: 'recipientPostalCode', code: 'invalid', message: 'Non valido' },
          { field: 'packages[0].weight', code: 'invalid', message: 'Non valido' },
          { field: 'senderContactName', code: 'required', message: 'Obbligatorio' },
          { field: 'campoNuovo', code: 'x', message: 'Boh' },
        ],
      }),
    )
    const e = await errore(client.crea({}))
    expect(e.tipo).toBe('dati')
    expect(e.message).toContain('CAP del destinatario: non valido')
    expect(e.message).toContain('Peso del collo 1: non valido')
    expect(e.message).toContain('Referente del mittente: obbligatorio')
    expect(e.message).toContain('campoNuovo: boh')
  })

  it('spedizione che non c\'è più', async () => {
    const { client } = conRisposta(risposta(404, { error: 404, message: 'Not Found' }))
    expect((await errore(client.leggi('a'))).tipo).toBe('non-trovata')
  })

  it('senza rete, per una creazione avvisa di controllare le bozze prima di riprovare', async () => {
    const { client } = conRisposta(() => {
      throw new TypeError('Failed to fetch')
    })
    const e = await errore(client.crea({}))
    expect(e.tipo).toBe('rete')
    expect(e.message).toContain('Da pagare')
    expect((await errore(client.leggi('a'))).message).not.toContain('Da pagare')
  })

  it('errore del server o risposta che non è JSON', async () => {
    expect((await errore(conRisposta(risposta(500, '<html>', 'text/html')).client.leggi('a'))).tipo).toBe('server')
    expect((await errore(conRisposta(risposta(200, '<html>', 'text/html')).client.leggi('a'))).tipo).toBe('server')
  })

  it('etichetta non ancora disponibile', async () => {
    const e = await errore(conRisposta(risposta(406, '<html>', 'text/html')).client.etichetta('a'))
    expect(e.message).toContain('etichetta')
  })
})
