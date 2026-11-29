import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import Spediamo from './Spediamo'
import { ordineDiProva } from '../lib/fixture'
import { ErroreSpediamo } from '../lib/spediamoApi'
import type { Ordine } from '../lib/tipi'

const h = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  ordini: [] as Ordine[],
  ascolta: undefined as ((cb: (o: Ordine[]) => void) => void) | undefined,
  client: { impostazioni: vi.fn(), mittenti: vi.fn(), elenco: vi.fn(), leggi: vi.fn(), elimina: vi.fn(), etichetta: vi.fn() },
  creaClient: vi.fn(),
  salva: vi.fn(),
  collega: vi.fn(),
  sincronizza: vi.fn(),
  scollega: vi.fn(),
}))

vi.mock('../data/spediamo', () => ({
  ascoltaConfigSpediamo: (cb: (c: unknown) => void) => {
    cb(h.config)
    return () => {}
  },
  salvaConfigSpediamo: (...a: unknown[]) => h.salva(...a),
  collegaSpedizione: (...a: unknown[]) => h.collega(...a),
  sincronizzaSpedizione: (...a: unknown[]) => h.sincronizza(...a),
  scollegaSpedizione: (...a: unknown[]) => h.scollega(...a),
}))
vi.mock('../data/ordini', () => ({
  ascoltaOrdini: (cb: (o: Ordine[]) => void) => {
    h.ascolta?.(cb)
    cb(h.ordini)
    return () => {}
  },
}))
vi.mock('../lib/spediamoApi', async (originale) => ({
  ...(await originale<typeof import('../lib/spediamoApi')>()),
  creaClientSpediamo: (chiave: string) => {
    h.creaClient(chiave)
    return h.client
  },
}))

const bozza = { id: 's1', status: 'DRAFT', recipientName: 'Anna Rossi', recipientTown: 'ACERRA', totalPrice: { value: 6.78 }, referenceNumber: 'ORD-7-ab12' }
const pagata = { id: 's2', status: 'BOOKED', recipientName: 'Luca Bianchi', recipientTown: 'AVERSA', courier: 'SDA', trackingNumber: 'AB123', waybillAvailable: true, totalPrice: { value: 8.49 }, referenceNumber: null }

beforeEach(() => {
  h.config = { apiKey: 'k' }
  h.ordini = [ordineDiProva({ id: 'o1', numero: 7, stato: 'pronto' })]
  h.ascolta = undefined
  h.creaClient.mockReset()
  Object.values(h.client).forEach((f) => f.mockReset())
  for (const f of [h.salva, h.collega, h.sincronizza, h.scollega]) {
    f.mockReset()
    f.mockResolvedValue(undefined)
  }
  h.client.elenco.mockImplementation(async (quale: string) => (quale === 'draft' ? [bozza] : quale === 'booked' ? [pagata] : []))
  h.client.mittenti.mockResolvedValue([{ id: 5, name: 'Bottega', address: 'Via Uno 1', town: 'Aversa', province: 'CE', postalCode: '81031' }])
  h.client.elimina.mockResolvedValue(undefined)
  h.client.leggi.mockResolvedValue({ ...pagata, tracking: [{ date: { value: '2026-11-29' }, description: 'Pagata e prenotata' }] })
})

const apri = () =>
  render(
    <MemoryRouter>
      <Spediamo />
    </MemoryRouter>,
  )
const tocca = (nome: RegExp | string) => userEvent.click(screen.getByRole('button', { name: nome }))

describe('collegamento', () => {
  it('senza chiave chiede di incollarla, in un campo nascosto, e non carica niente', () => {
    h.config = {}
    apri()
    expect(screen.getByLabelText('Chiave API di Spediamo')).toHaveAttribute('type', 'password')
    expect(h.client.elenco).not.toHaveBeenCalled()
  })

  it('salva la chiave solo dopo che Spediamo l\'ha accettata', async () => {
    h.config = {}
    apri()
    await userEvent.type(screen.getByLabelText('Chiave API di Spediamo'), '  nuova-chiave  ')
    await tocca('Salva e prova')
    await waitFor(() => expect(h.salva).toHaveBeenCalledWith({ apiKey: 'nuova-chiave' }))
    expect(h.creaClient).toHaveBeenCalledWith('nuova-chiave')
    expect(h.client.elenco).toHaveBeenCalledWith('draft')
  })

  it('una chiave rifiutata non si salva', async () => {
    h.config = {}
    h.client.elenco.mockRejectedValue(new ErroreSpediamo('chiave', 'Spediamo non accetta la chiave API.'))
    apri()
    await userEvent.type(screen.getByLabelText('Chiave API di Spediamo'), 'sbagliata')
    await tocca('Salva e prova')
    expect(await screen.findByRole('alert')).toHaveTextContent('non accetta la chiave')
    expect(h.salva).not.toHaveBeenCalled()
  })

  it('collegato: la chiave salvata non si rivede, e si può scollegare', async () => {
    const conferma = vi.spyOn(window, 'confirm').mockReturnValue(true)
    apri()
    expect(screen.queryByDisplayValue('k')).not.toBeInTheDocument()
    await tocca(/Impostazioni di Spediamo/)
    await tocca('Scollega Spediamo')
    expect(h.salva).toHaveBeenCalledWith({ apiKey: '' })
    conferma.mockRestore()
  })

  it('salva mittente abituale e pacco abituale', async () => {
    apri()
    await tocca(/Impostazioni di Spediamo/)
    await screen.findByRole('option', { name: /Bottega/ })
    await userEvent.selectOptions(screen.getByLabelText('Mittente abituale'), '5')
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '0,5')
    await userEvent.type(screen.getByLabelText('Lunghezza (cm)'), '20')
    await userEvent.type(screen.getByLabelText('Larghezza (cm)'), '15')
    await userEvent.type(screen.getByLabelText('Altezza (cm)'), '5')
    await tocca('Salva le preferenze')
    await waitFor(() =>
      expect(h.salva).toHaveBeenCalledWith({ mittenteId: 5, collo: { peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' } }),
    )
  })
})

describe('le spedizioni', () => {
  it('parte da quelle da pagare, con prezzo e pagamento', async () => {
    apri()
    const scheda = await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    expect(within(scheda).getByText(/6,78/)).toBeInTheDocument()
    expect(within(scheda).getByRole('link', { name: 'Paga su Spediamo.it' })).toBeInTheDocument()
    expect(within(scheda).getByRole('button', { name: 'Elimina bozza' })).toBeInTheDocument()
  })

  it('cambiando elenco mostra le pagate, con etichetta e tracciamento', async () => {
    apri()
    await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    await tocca('Pagate')
    const scheda = await screen.findByRole('article', { name: 'Spedizione per Luca Bianchi' })
    expect(within(scheda).getByText(/AB123/)).toBeInTheDocument()
    expect(within(scheda).getByRole('button', { name: 'Scarica etichetta (PDF)' })).toBeInTheDocument()
    expect(within(scheda).queryByRole('button', { name: 'Elimina bozza' })).not.toBeInTheDocument()
    await userEvent.click(within(scheda).getByRole('button', { name: 'Tracciamento' }))
    expect(await within(scheda).findByText(/Pagata e prenotata/)).toBeInTheDocument()
    expect(h.client.leggi).toHaveBeenCalledWith('s2')
  })

  it('riconosce l\'ordine collegato (dal riferimento) e lo aggiorna', async () => {
    h.ordini = [ordineDiProva({ id: 'o1', numero: 7, stato: 'pronto', spediamo: { id: 'vecchio', stato: 'BOOKING', riferimento: 'ORD-7-ab12', aggiornataIl: '2026-11-01' } })]
    apri()
    const scheda = await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    expect(within(scheda).getByRole('link', { name: 'Ordine n. 7' })).toHaveAttribute('href', '/ordini/o1')
    await waitFor(() => expect(h.sincronizza).toHaveBeenCalledWith('o1', 'vecchio', expect.objectContaining({ id: 's1', stato: 'DRAFT' })))
  })

  it('un elenco già letto non riscrive nell\'ordine uno stato più vecchio quando l\'ordine cambia altrove', async () => {
    const legata = { id: 's1', stato: 'DRAFT', totaleCent: 678, riferimento: 'ORD-7-ab12', aggiornataIl: '2026-11-29' }
    h.ordini = [ordineDiProva({ id: 'o1', numero: 7, spediamo: legata })]
    let avvisa!: (o: Ordine[]) => void
    h.ascolta = (cb) => (avvisa = cb)
    apri()
    await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    expect(h.sincronizza).not.toHaveBeenCalled()
    act(() => avvisa([ordineDiProva({ id: 'o1', numero: 7, spediamo: { ...legata, stato: 'BOOKED', tracking: 'NUOVO' } })]))
    expect(h.sincronizza).not.toHaveBeenCalled()
  })

  it('una spedizione non collegata si può legare a un ordine', async () => {
    apri()
    await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    await tocca('Pagate')
    const scheda = await screen.findByRole('article', { name: 'Spedizione per Luca Bianchi' })
    await userEvent.selectOptions(within(scheda).getByLabelText('Collega a un ordine'), 'o1')
    await waitFor(() => expect(h.collega).toHaveBeenCalledWith('o1', expect.objectContaining({ id: 's2', tracking: 'AB123' })))
    expect(h.sincronizza).toHaveBeenCalledWith('o1', 's2', expect.objectContaining({ id: 's2' }))
  })

  it('gli ordini al banco non si propongono per il collegamento', async () => {
    h.ordini = [ordineDiProva({ id: 'o1', numero: 7, stato: 'pronto' }), ordineDiProva({ id: 'o2', numero: 8, stato: 'pronto', modalita: 'banco' })]
    apri()
    const scheda = await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    expect(within(scheda).getByRole('option', { name: /n\. 7/ })).toBeInTheDocument()
    expect(within(scheda).queryByRole('option', { name: /n\. 8/ })).not.toBeInTheDocument()
  })

  it('eliminando una bozza collegata la toglie anche dall\'ordine', async () => {
    const conferma = vi.spyOn(window, 'confirm').mockReturnValue(true)
    h.ordini = [ordineDiProva({ id: 'o1', numero: 7, spediamo: { id: 's1', stato: 'DRAFT', aggiornataIl: '2026-11-29' } })]
    apri()
    const scheda = await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    await userEvent.click(within(scheda).getByRole('button', { name: 'Elimina bozza' }))
    await waitFor(() => expect(h.scollega).toHaveBeenCalledWith('o1', 's1'))
    expect(h.client.elimina).toHaveBeenCalledWith('s1')
    conferma.mockRestore()
  })

  it('elenco vuoto ed errore di rete', async () => {
    apri()
    await screen.findByRole('article', { name: 'Spedizione per Anna Rossi' })
    await tocca('In viaggio')
    expect(await screen.findByText('Nessuna spedizione in questo elenco.')).toBeInTheDocument()
    h.client.elenco.mockRejectedValue(new ErroreSpediamo('rete', 'Spediamo non risponde: controlla la connessione e riprova.'))
    await tocca('Consegnate')
    expect(await screen.findByRole('alert')).toHaveTextContent('non risponde')
    expect(screen.queryByText('Nessuna spedizione in questo elenco.')).not.toBeInTheDocument()
  })

  it('mostra al massimo 20 spedizioni alla volta', async () => {
    h.client.elenco.mockResolvedValue(Array.from({ length: 45 }, (_, i) => ({ ...bozza, id: `x${i}` })))
    apri()
    await screen.findAllByRole('article')
    expect(screen.getAllByRole('article')).toHaveLength(20)
    await tocca(/Mostra altri/)
    expect(screen.getAllByRole('article')).toHaveLength(40)
  })
})
