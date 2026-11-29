import { azzera, inserisci, leggi } from '../test-utils/fakeFirestore'
import { cambiaModalitaOrdine, cambiaStatoOrdine, impostaCostoSpedizione, modificaOrdine, type DatiModifica } from './ordini'

vi.mock('firebase/firestore', async () => await import('../test-utils/fakeFirestore'))
vi.mock('../firebase', () => ({ db: {} }))

const righe = [{ descrizione: 'Candela', quantita: 1, prezzoUnitarioCent: 1000 }]
function ordine(extra: Record<string, unknown> = {}) {
  inserisci('ordini/o1', {
    numero: 7, clienteId: 'c1', clienteNome: 'Maria Rossi', canale: 'WhatsApp', righe,
    stato: 'pronto', creatoIl: '2026-11-01', pagamenti: [{ importoCent: 500, data: '2026-11-05' }], ...extra,
  })
}
const o = () => leggi('ordini/o1')!
const dati = (extra: Partial<DatiModifica> = {}): DatiModifica => ({ clienteId: 'c1', clienteNome: 'Maria Rossi', canale: 'WhatsApp', righe, ...extra })

beforeEach(() => azzera())

describe('cambio di tipo', () => {
  it('verso il banco toglie spedizione e corriere, lascia stato e pagamenti', async () => {
    ordine({ costoSpedizioneCent: 590, corriere: 'GLS', tracking: 'AB1', dataSpedizione: '2026-11-20' })
    await cambiaModalitaOrdine('o1', 'banco')
    expect(o()).toMatchObject({ modalita: 'banco', stato: 'pronto', numero: 7 })
    for (const campo of ['costoSpedizioneCent', 'corriere', 'tracking', 'dataSpedizione']) expect(campo in o()).toBe(false)
    expect(o().pagamenti).toHaveLength(1)
  })
  it('verso online cambia solo il tipo', async () => {
    ordine({ modalita: 'banco' })
    await cambiaModalitaOrdine('o1', 'online')
    expect(o()).toMatchObject({ modalita: 'online', stato: 'pronto' })
  })
  it('se si è già incassata anche la spedizione, il cambio è bloccato e non cambia nulla', async () => {
    ordine({ costoSpedizioneCent: 590, pagamenti: [{ importoCent: 1590, data: '2026-11-05' }] })
    await expect(cambiaModalitaOrdine('o1', 'banco')).rejects.toThrow(/5,90/)
    expect(o().costoSpedizioneCent).toBe(590)
    expect(o().modalita).toBeUndefined()
  })
  it.each(['spedito', 'consegnato', 'annullato'])('rifiutato su un ordine %s', async (stato) => {
    ordine({ stato })
    await expect(cambiaModalitaOrdine('o1', 'banco')).rejects.toThrow()
    expect(o().modalita).toBeUndefined()
  })
  it('dal modulo di modifica vale la stessa regola', async () => {
    ordine({ costoSpedizioneCent: 590 })
    await modificaOrdine('o1', dati({ modalita: 'banco', costoSpedizioneCent: 590 }))
    expect(o().modalita).toBe('banco')
    expect('costoSpedizioneCent' in o()).toBe(false)
    ordine({ stato: 'spedito' })
    await expect(modificaOrdine('o1', dati({ modalita: 'banco' }))).rejects.toThrow()
  })
  it('modificare un ordine senza indicare il tipo lo lascia al banco', async () => {
    ordine({ modalita: 'banco' })
    await modificaOrdine('o1', dati())
    expect(o().modalita).toBe('banco')
  })
})

describe('ordine al banco: protezioni', () => {
  it('"spedito" è rifiutato anche se richiesto da una pagina non aggiornata', async () => {
    ordine({ modalita: 'banco' })
    await expect(cambiaStatoOrdine('o1', 'spedito')).rejects.toThrow(/banco/)
    expect(o().stato).toBe('pronto')
  })
  it('non si può salvare un costo di spedizione', async () => {
    ordine({ modalita: 'banco' })
    await expect(impostaCostoSpedizione('o1', 590)).rejects.toThrow(/banco/)
    expect('costoSpedizioneCent' in o()).toBe(false)
  })
})
