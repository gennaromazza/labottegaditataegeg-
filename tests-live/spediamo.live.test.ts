/**
 * Prova dal vivo: il codice dell'app contro l'API vera di Spediamo.
 * La chiave si passa SOLO come variabile d'ambiente SPEDIAMO_API_KEY (mai scritta nei file).
 * Crea bozze di prova (destinatario "TEST NON SPEDIRE") e le elimina: non paga e non spedisce niente.
 */
import {
  centDa,
  dataDa,
  datiDaDettaglio,
  mittenteDaRubrica,
  parametriSpedizione,
  riassunto,
  riferimentoOrdine,
  modificabileDallApp,
  riferimentoNostro,
  validaDati,
  ELENCHI,
  type DatiSpedizione,
  type ImpostazioniApi,
} from '../src/lib/spediamo'
import { creaClientSpediamo, ErroreSpediamo } from '../src/lib/spediamoApi'

const chiave = process.env.SPEDIAMO_API_KEY
if (!chiave) throw new Error('Imposta SPEDIAMO_API_KEY per la prova dal vivo.')
const client = creaClientSpediamo(chiave)

let conto: ImpostazioniApi
let dati: DatiSpedizione
const create: string[] = []

beforeAll(async () => {
  conto = await client.impostazioni()
  const mittenti = (await client.mittenti()).map(mittenteDaRubrica)
  const mittente = mittenti.find((m) => m.id === conto.preferredSenderId) ?? mittenti[0]
  dati = {
    mittente,
    destinatario: { nome: 'TEST NON SPEDIRE', referente: '', indirizzo: 'Via di Prova 1', cap: '81031', citta: 'Aversa', provincia: 'CE', telefono: '3330000000', email: '' },
    colli: [{ quantita: '1', peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' }],
    dataRitiro: dataDa(conto.pickupDate)!,
    orarioRitiro: 'MORNING',
    note: 'prova',
    contrassegno: '',
    assicurazione: '',
    sabato: false,
    riferimento: riferimentoOrdine(0),
    alPunto: false,
  }
})

afterAll(async () => {
  // pulizia: nessuna bozza di prova deve restare, anche se un test è fallito
  const rimaste = (await client.elenco('draft')).filter((s) => s.recipientName === 'TEST NON SPEDIRE')
  for (const s of rimaste) await client.elimina(s.id)
  expect((await client.elenco('draft')).filter((s) => s.recipientName === 'TEST NON SPEDIRE')).toEqual([])
})

const spedizioneIo = () => parametriSpedizione(dati, { iban: conto.iban, intestatario: conto.bankAccountHolder })

it('collegamento: impostazioni, mittente e tutti gli elenchi', async () => {
  expect(conto.pickupDate).toBeTruthy()
  expect(dati.mittente.id).toBeGreaterThan(0)
  for (const { chiave: quale } of ELENCHI) expect(Array.isArray(await client.elenco(quale)), quale).toBe(true)
  expect(validaDati(dati)).toEqual([])
})

it('crea una bozza con prezzo, la rilegge e ricostruisce il modulo', async () => {
  const creata = await client.crea(spedizioneIo())
  create.push(creata.id)
  const r = riassunto(creata, '2026-11-29')
  expect(r.stato).toBe('DRAFT')
  expect(r.totaleCent).toBeGreaterThan(0)
  expect(r.riferimento).toBe(dati.riferimento)

  const letta = await client.leggi(creata.id)
  expect(modificabileDallApp(letta)).toBe(true) // una bozza normale si deve poter modificare dall'app
  expect(riferimentoNostro(letta.referenceNumber)).toBe(true)
  const ricostruiti = datiDaDettaglio(letta)
  expect(ricostruiti.colli).toEqual(dati.colli)
  expect(ricostruiti).toMatchObject({ dataRitiro: dati.dataRitiro, note: 'prova', riferimento: dati.riferimento, contrassegno: '', sabato: false, alPunto: false })
  expect(ricostruiti.destinatario.cap).toBe('81031')
  expect(validaDati(ricostruiti)).toEqual([])
  expect((await client.elenco('draft')).map((s) => s.id)).toContain(creata.id)
})

it('modifica: peso, due colli, contrassegno e assicurazione cambiano il prezzo; poi si tolgono', async () => {
  const id = create[0]
  const prima = centDa((await client.leggi(id)).totalPrice)!
  const conServizi = parametriSpedizione(
    {
      ...dati,
      note: '',
      contrassegno: '25,50',
      assicurazione: '100',
      colli: [
        { quantita: '1', peso: '3', lunghezza: '30', larghezza: '20', altezza: '10' },
        { quantita: '2', peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' },
      ],
    },
    { iban: conto.iban, intestatario: conto.bankAccountHolder },
  )
  const modificata = await client.modifica(id, conServizi)
  expect(centDa(modificata.totalPrice)).toBeGreaterThan(prima)
  const dopo = datiDaDettaglio(await client.leggi(id))
  expect(dopo).toMatchObject({ contrassegno: '25,50', assicurazione: '100,00', note: '' })
  expect(dopo.colli.map((c) => [c.quantita, c.peso])).toEqual([['1', '3'], ['2', '0,5']])

  await client.modifica(id, spedizioneIo())
  expect(datiDaDettaglio(await client.leggi(id))).toMatchObject({ contrassegno: '', assicurazione: '', note: 'prova' })
  expect(centDa((await client.leggi(id)).totalPrice)).toBe(prima)
})

it('portato da noi in un punto Poste: costa meno, il mittente resta il negozio, e si torna indietro', async () => {
  // non stampa niente delle impostazioni: contengono l'IBAN
  console.info(`Punti Poste attivi sull'account: ${String(conto.pickupPointsEnabled)}`)
  const id = create[0]
  const aDomicilio = centDa((await client.leggi(id)).totalPrice)!

  const alPunto = await client.modifica(id, parametriSpedizione({ ...dati, alPunto: true }, { iban: conto.iban, intestatario: conto.bankAccountHolder }))
  console.info(`Prezzo con ritiro in negozio: ${aDomicilio} cent; portato al punto: ${centDa(alPunto.totalPrice)} cent`)
  expect(centDa(alPunto.totalPrice)).toBeLessThan(aDomicilio)

  const letta = await client.leggi(id)
  console.info(`senderServicePointId riletto: ${JSON.stringify(letta.senderServicePointId)}`)
  expect(modificabileDallApp(letta)).toBe(true)
  expect(riassunto(letta, '2026-12-02').alPunto).toBe(true)
  const ricostruiti = datiDaDettaglio(letta)
  expect(ricostruiti.alPunto).toBe(true)
  expect(ricostruiti.mittente).toMatchObject({ id: dati.mittente.id, nome: dati.mittente.nome, indirizzo: dati.mittente.indirizzo })

  await client.modifica(id, spedizioneIo())
  const tornata = await client.leggi(id)
  expect(datiDaDettaglio(tornata).alPunto).toBe(false)
  expect(centDa(tornata.totalPrice)).toBe(aDomicilio)
})

it('un CAP sbagliato è rifiutato con il campo in italiano, e non crea niente', async () => {
  const quante = (await client.elenco('draft')).length
  const sbagliati = parametriSpedizione({ ...dati, destinatario: { ...dati.destinatario, cap: '20121' } })
  await expect(client.crea(sbagliati)).rejects.toThrow('CAP del destinatario')
  expect((await client.elenco('draft')).length).toBe(quante)
})

it('una bozza non ha ancora l\'etichetta', async () => {
  await expect(client.etichetta(create[0])).rejects.toThrow('etichetta')
})

it('elimina la bozza: dopo non c\'è più', async () => {
  const id = create[0]
  await client.elimina(id)
  const errore = await client.leggi(id).catch((e) => e)
  expect(errore).toBeInstanceOf(ErroreSpediamo)
  expect(errore.tipo).toBe('non-trovata')
})

it('su una spedizione già pagata: etichetta PDF e tracciamento (sola lettura)', async () => {
  let pagata
  for (const quale of ['booked', 'ready', 'current', 'delivered'] as const) {
    pagata = (await client.elenco(quale)).find((s) => s.waybillAvailable)
    if (pagata) break
  }
  if (!pagata) return // account senza spedizioni pagate
  const pdf = await client.etichetta(pagata.id)
  expect((await pdf.slice(0, 5).text())).toBe('%PDF-')
  const dettaglio = await client.leggi(pagata.id)
  expect(riassunto(dettaglio, '2026-11-29')).toMatchObject({ etichetta: true, tracking: expect.any(String) })
  expect(Array.isArray(dettaglio.tracking)).toBe(true)
})

it('una chiave sbagliata dà un messaggio chiaro', async () => {
  const errore = await creaClientSpediamo('chiave-sbagliata').elenco('draft').catch((e) => e)
  expect(errore.tipo).toBe('chiave')
})
