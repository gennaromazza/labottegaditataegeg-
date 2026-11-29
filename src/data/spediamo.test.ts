import { archivio, azzera, inserisci, leggi } from '../test-utils/fakeFirestore'
import { ascoltaConfigSpediamo, collegaSpedizione, salvaConfigSpediamo, scollegaSpedizione, sincronizzaSpedizione } from './spediamo'
import type { SpedizioneSpediamo } from '../lib/tipi'

vi.mock('firebase/firestore', () => import('../test-utils/fakeFirestore'))
vi.mock('../firebase', () => ({ db: {} }))

const bozza: SpedizioneSpediamo = { id: 's1', stato: 'DRAFT', totaleCent: 678, riferimento: 'ORD-7-ab12', aggiornataIl: '2026-11-29' }

beforeEach(() => {
  azzera()
  inserisci('ordini/o1', { numero: 7, stato: 'pronto', pagamenti: [] })
})

it('la configurazione sta in meta/spediamo e si aggiorna un pezzo alla volta', async () => {
  const viste: unknown[] = []
  ascoltaConfigSpediamo((c) => viste.push(c))
  expect(viste.at(-1)).toEqual({})
  await salvaConfigSpediamo({ apiKey: 'k', mittenteId: 5 })
  await salvaConfigSpediamo({ collo: { peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' } })
  expect(leggi('meta/spediamo')).toMatchObject({ apiKey: 'k', mittenteId: 5, collo: { peso: '0,5' } })
  expect(viste.at(-1)).toMatchObject({ apiKey: 'k' })
})

it('collega la spedizione all\'ordine', async () => {
  await collegaSpedizione('o1', bozza)
  expect(leggi('ordini/o1')).toMatchObject({ spediamo: bozza })
})

it('mai due spedizioni sullo stesso ordine', async () => {
  await collegaSpedizione('o1', bozza)
  await expect(collegaSpedizione('o1', { ...bozza, id: 's2' })).rejects.toThrow('ha già una spedizione')
  expect(leggi('ordini/o1')).toMatchObject({ spediamo: { id: 's1' } })
})

it('non crea ordini che non esistono', async () => {
  await expect(collegaSpedizione('manca', bozza)).rejects.toThrow('Ordine non trovato')
  expect(archivio.has('ordini/manca')).toBe(false)
})

it('un ordine al banco non riceve spedizioni, né corriere e codice da una già collegata', async () => {
  inserisci('ordini/o1', { numero: 7, stato: 'pronto', modalita: 'banco', pagamenti: [] })
  await expect(collegaSpedizione('o1', bozza)).rejects.toThrow('al banco')
  expect(leggi('ordini/o1')).not.toHaveProperty('spediamo')

  inserisci('ordini/o1', { numero: 7, stato: 'pronto', modalita: 'banco', pagamenti: [], spediamo: bozza })
  await sincronizzaSpedizione('o1', 's1', { ...bozza, stato: 'BOOKED', corriere: 'PDB', tracking: 'AB123' })
  expect(leggi('ordini/o1')).toMatchObject({ spediamo: { stato: 'BOOKED' } })
  expect(leggi('ordini/o1')).not.toHaveProperty('tracking')
  expect(leggi('ordini/o1')).not.toHaveProperty('corriere')
})

it('aggiorna il riassunto e copia corriere e tracciamento nell\'ordine quando ci sono', async () => {
  await collegaSpedizione('o1', bozza)
  await sincronizzaSpedizione('o1', 's1', { ...bozza, stato: 'BOOKED', corriere: 'PDB', tracking: 'AB123', etichetta: true })
  expect(leggi('ordini/o1')).toMatchObject({ corriere: 'Poste Italiane', tracking: 'AB123', spediamo: { stato: 'BOOKED', etichetta: true } })
})

it('una bozza senza tracciamento non cancella corriere e codice scritti a mano', async () => {
  inserisci('ordini/o1', { numero: 7, stato: 'pronto', pagamenti: [], corriere: 'GLS', tracking: 'MIO' })
  await collegaSpedizione('o1', bozza)
  await sincronizzaSpedizione('o1', 's1', { ...bozza, corriere: 'PDB' })
  expect(leggi('ordini/o1')).toMatchObject({ corriere: 'GLS', tracking: 'MIO' })
})

it('se nel frattempo l\'ordine ha un\'altra spedizione (o nessuna), non scrive', async () => {
  await sincronizzaSpedizione('o1', 's1', bozza)
  expect(leggi('ordini/o1')).not.toHaveProperty('spediamo')
  await collegaSpedizione('o1', { ...bozza, id: 's2' })
  await sincronizzaSpedizione('o1', 's1', { ...bozza, stato: 'BOOKED' })
  expect(leggi('ordini/o1')).toMatchObject({ spediamo: { id: 's2', stato: 'DRAFT' } })
})

it('scollega: toglie la spedizione e il tracciamento che veniva da lei, non quello scritto a mano', async () => {
  await collegaSpedizione('o1', bozza)
  await sincronizzaSpedizione('o1', 's1', { ...bozza, stato: 'BOOKED', corriere: 'PDB', tracking: 'AB123' })
  await scollegaSpedizione('o1', 's1')
  expect(leggi('ordini/o1')).not.toHaveProperty('spediamo')
  expect(leggi('ordini/o1')).not.toHaveProperty('tracking')
  expect(leggi('ordini/o1')).not.toHaveProperty('corriere')

  inserisci('ordini/o1', { numero: 7, stato: 'pronto', pagamenti: [], corriere: 'GLS', tracking: 'MIO', spediamo: bozza })
  await scollegaSpedizione('o1', 's1')
  expect(leggi('ordini/o1')).toMatchObject({ corriere: 'GLS', tracking: 'MIO' })
})
