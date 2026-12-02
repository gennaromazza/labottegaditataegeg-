import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { SpediamoOrdine } from './SpediamoOrdine'
import { ordineDiProva } from '../lib/fixture'
import { ErroreSpediamo } from '../lib/spediamoApi'
import { ErroreRegola } from '../lib/stati'
import type { Ordine, Spedizione, SpedizioneSpediamo } from '../lib/tipi'

const h = vi.hoisted(() => ({
  config: {} as Record<string, unknown>,
  client: {
    impostazioni: vi.fn(),
    mittenti: vi.fn(),
    elenco: vi.fn(),
    leggi: vi.fn(),
    crea: vi.fn(),
    modifica: vi.fn(),
    elimina: vi.fn(),
    etichetta: vi.fn(),
  },
  collega: vi.fn(),
  sincronizza: vi.fn(),
  scollega: vi.fn(),
}))

vi.mock('../data/spediamo', () => ({
  ascoltaConfigSpediamo: (cb: (c: unknown) => void) => {
    cb(h.config)
    return () => {}
  },
  collegaSpedizione: (...a: unknown[]) => h.collega(...a),
  sincronizzaSpedizione: (...a: unknown[]) => h.sincronizza(...a),
  scollegaSpedizione: (...a: unknown[]) => h.scollega(...a),
}))
vi.mock('../lib/spediamoApi', async (originale) => ({
  ...(await originale<typeof import('../lib/spediamoApi')>()),
  creaClientSpediamo: () => h.client,
}))

const indirizzo: Spedizione = { destinatario: 'Anna Rossi', indirizzo: 'Via Roma 1', cap: '81031', citta: 'Aversa', provincia: 'CE' }
const mittente = { id: 5, name: 'Bottega', contactName: 'Gege', address: 'Via Uno 1', postalCode: '81031', town: 'Aversa', province: 'CE', mobile: '3331112222' }
const bozzaApi = { id: 's1', status: 'DRAFT', courier: 'PDB', totalPrice: { value: 6.78 }, referenceNumber: 'ORD-7-ab12' }
const bozza: SpedizioneSpediamo = { id: 's1', stato: 'DRAFT', corriere: 'PDB', totaleCent: 678, riferimento: 'ORD-7-ab12', aggiornataIl: '2026-11-29' }
const pag = [{ importoCent: 500, data: '2026-11-05' }]

beforeEach(() => {
  h.config = { apiKey: 'k', collo: { peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' } }
  Object.values(h.client).forEach((f) => f.mockReset())
  for (const f of [h.collega, h.sincronizza, h.scollega]) {
    f.mockReset()
    f.mockResolvedValue(undefined)
  }
  h.client.impostazioni.mockResolvedValue({ pickupDate: { value: '2026-12-01' }, preferredSenderId: 5, iban: 'IT00', bankAccountHolder: 'G' })
  h.client.mittenti.mockResolvedValue([mittente])
  h.client.crea.mockResolvedValue(bozzaApi)
  h.client.leggi.mockResolvedValue(bozzaApi)
  h.client.elimina.mockResolvedValue(undefined)
  h.client.modifica.mockResolvedValue(bozzaApi)
  h.client.elenco.mockResolvedValue([])
})

const apri = (extra: Partial<Ordine> = {}, dove: Spedizione | null = indirizzo) =>
  render(
    <MemoryRouter>
      <SpediamoOrdine ordine={ordineDiProva({ id: 'o1', stato: 'pronto', pagamenti: pag, ...extra })} indirizzo={dove ?? undefined} />
    </MemoryRouter>,
  )

const tocca = (nome: RegExp | string) => userEvent.click(screen.getByRole('button', { name: nome }))

describe('senza collegamento', () => {
  it('invita a collegare Spediamo', () => {
    h.config = {}
    apri()
    expect(screen.getByRole('link', { name: /Collega Spediamo/ })).toHaveAttribute('href', '/spediamo')
    expect(screen.queryByRole('button', { name: /Crea spedizione/ })).not.toBeInTheDocument()
  })
})

describe('creazione', () => {
  it('compila il modulo con cliente, pacco abituale e data del ritiro, crea la bozza e la collega', async () => {
    apri()
    await tocca('Crea spedizione con Spediamo')
    expect(await screen.findByLabelText('Nome del destinatario')).toHaveValue('Anna Rossi')
    expect(screen.getByLabelText('CAP')).toHaveValue('81031')
    expect(screen.getByLabelText('Telefono')).toHaveValue('3331234567')
    expect(screen.getByLabelText('Peso (kg)')).toHaveValue('0,5')
    expect(screen.getByLabelText('Data del ritiro')).toHaveValue('2026-12-01')

    await tocca('Crea la bozza e vedi il prezzo')
    await waitFor(() => expect(h.collega).toHaveBeenCalled())
    expect(h.client.crea.mock.calls[0][0]).toMatchObject({ senderId: '5', recipientName: 'Anna Rossi', packages: '1:0.5:5:20:15:' })
    expect(h.client.crea.mock.calls[0][0].referenceNumber).toMatch(/^ORD-7-/)
    expect(h.collega).toHaveBeenCalledWith('o1', expect.objectContaining({ id: 's1', stato: 'DRAFT', totaleCent: 678 }))
  })

  it('si può scegliere di portarlo noi in un punto Poste: niente data di ritiro, punto qualsiasi', async () => {
    apri()
    await tocca('Crea spedizione con Spediamo')
    expect(await screen.findByRole('radio', { name: /corriere passa a ritirarlo/ })).toBeChecked()
    await userEvent.click(screen.getByRole('radio', { name: /portiamo noi/ }))
    expect(screen.queryByLabelText('Data del ritiro')).not.toBeInTheDocument()
    expect(screen.getByText(/Un solo collo/)).toBeInTheDocument()

    await tocca('Crea la bozza e vedi il prezzo')
    await waitFor(() => expect(h.collega).toHaveBeenCalled())
    expect(h.client.crea.mock.calls[0][0]).toMatchObject({ senderServicePointId: '1', senderId: '5', senderName: 'Bottega' })
  })

  it('se l\'account non ha i punti attivi non propone la scelta', async () => {
    h.client.impostazioni.mockResolvedValue({ pickupDate: { value: '2026-12-01' }, preferredSenderId: 5, pickupPointsEnabled: false })
    apri()
    await tocca('Crea spedizione con Spediamo')
    await screen.findByLabelText('Nome del destinatario')
    expect(screen.queryByRole('radio', { name: /portiamo noi/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Data del ritiro')).toBeInTheDocument()
  })

  it('con dati mancanti non chiama Spediamo e dice cosa manca', async () => {
    apri({}, null)
    await tocca('Crea spedizione con Spediamo')
    await screen.findByLabelText('Nome del destinatario')
    await tocca('Crea la bozza e vedi il prezzo')
    expect(screen.getByRole('alert')).toHaveTextContent('Manca il CAP del destinatario.')
    expect(h.client.crea).not.toHaveBeenCalled()
  })

  it('mostra il motivo se Spediamo rifiuta i dati, e il modulo resta compilato', async () => {
    h.client.crea.mockRejectedValue(new ErroreSpediamo('dati', 'Spediamo non accetta questi dati. CAP del destinatario: non valido.'))
    apri()
    await tocca('Crea spedizione con Spediamo')
    await screen.findByLabelText('Nome del destinatario')
    await tocca('Crea la bozza e vedi il prezzo')
    expect(await screen.findByRole('alert')).toHaveTextContent('CAP del destinatario: non valido')
    expect(screen.getByLabelText('Nome del destinatario')).toHaveValue('Anna Rossi')
    expect(h.collega).not.toHaveBeenCalled()
  })

  it('due tocchi veloci creano una sola bozza', async () => {
    let finisci!: (v: unknown) => void
    h.client.crea.mockReturnValue(new Promise((ok) => (finisci = ok)))
    apri()
    await tocca('Crea spedizione con Spediamo')
    await screen.findByLabelText('Nome del destinatario')
    const invia = screen.getByRole('button', { name: 'Crea la bozza e vedi il prezzo' })
    await userEvent.dblClick(invia)
    await act(async () => finisci(bozzaApi))
    expect(h.client.crea).toHaveBeenCalledTimes(1)
  })

  it('se non riesce a salvarla nell\'ordine, elimina la bozza appena creata', async () => {
    h.collega.mockRejectedValue(new ErroreRegola('Questo ordine ha già una spedizione su Spediamo.'))
    apri()
    await tocca('Crea spedizione con Spediamo')
    await screen.findByLabelText('Nome del destinatario')
    await tocca('Crea la bozza e vedi il prezzo')
    expect(await screen.findByRole('alert')).toHaveTextContent('ha già una spedizione')
    expect(h.client.elimina).toHaveBeenCalledWith('s1')
  })

  it('se non riesce né a salvarla né a eliminarla, dice di controllare le bozze', async () => {
    h.collega.mockRejectedValue(new Error('offline'))
    h.client.elimina.mockRejectedValue(new ErroreSpediamo('rete', 'no'))
    apri()
    await tocca('Crea spedizione con Spediamo')
    await screen.findByLabelText('Nome del destinatario')
    await tocca('Crea la bozza e vedi il prezzo')
    expect(await screen.findByRole('alert')).toHaveTextContent('Da pagare')
  })
})

describe('bozza da pagare', () => {
  it('mostra prezzo e pagamento sul sito, senza etichetta, e si aggiorna da sola', async () => {
    h.client.leggi.mockResolvedValue({ ...bozzaApi, totalPrice: { value: 8.49 } })
    apri({ spediamo: bozza })
    expect(screen.getByText('Bozza, da pagare')).toBeInTheDocument()
    expect(screen.getByText(/6,78/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Paga su Spediamo.it' })).toHaveAttribute('href', 'https://spediamo.it/app/v1#/spedizioni/da-acquistare')
    expect(screen.queryByRole('button', { name: /etichetta/i })).not.toBeInTheDocument()
    await waitFor(() => expect(h.sincronizza).toHaveBeenCalledWith('o1', 's1', expect.objectContaining({ totaleCent: 849 })))
  })

  it('se non è cambiato niente non riscrive l\'ordine', async () => {
    apri({ spediamo: bozza })
    await waitFor(() => expect(h.client.leggi).toHaveBeenCalled())
    await act(async () => {})
    expect(h.sincronizza).not.toHaveBeenCalled()
  })

  it('si modifica: il modulo parte dai dati su Spediamo e manda una modifica, non una nuova bozza', async () => {
    h.client.leggi.mockResolvedValue({
      ...bozzaApi, senderId: 5, senderName: 'Bottega', senderContactName: 'Gege', senderAddress: 'Via Uno 1', senderPostalCode: '81031', senderTown: 'AVERSA', senderProvince: 'CE',
      recipientName: 'Anna', recipientAddress: 'Via Roma 1', recipientPostalCode: '80011', recipientTown: 'ACERRA', recipientProvince: 'NA', recipientMobile: '333',
      packages: [{ quantity: 1, weight: 3, length: 30, width: 20, height: 10 }], requestedPickupDate: { value: '2026-12-03' }, requestedPickupTime: 'MORNING',
    })
    apri({ spediamo: bozza })
    await tocca('Modifica')
    expect(await screen.findByLabelText('Peso (kg)')).toHaveValue('3')
    await userEvent.clear(screen.getByLabelText('Peso (kg)'))
    await userEvent.type(screen.getByLabelText('Peso (kg)'), '4')
    await tocca('Salva le modifiche')
    await waitFor(() => expect(h.client.modifica).toHaveBeenCalled())
    expect(h.client.modifica.mock.calls[0][0]).toBe('s1')
    expect(h.client.modifica.mock.calls[0][1]).toMatchObject({ packages: '1:4:10:30:20:', referenceNumber: 'ORD-7-ab12' })
    expect(h.client.crea).not.toHaveBeenCalled()
  })

  it('si elimina dopo conferma, su Spediamo e nell\'ordine', async () => {
    const conferma = vi.spyOn(window, 'confirm').mockReturnValue(true)
    apri({ spediamo: bozza })
    await tocca('Elimina bozza')
    await waitFor(() => expect(h.scollega).toHaveBeenCalledWith('o1', 's1'))
    expect(h.client.elimina).toHaveBeenCalledWith('s1')
    conferma.mockRestore()
  })

  it('senza conferma non elimina niente', async () => {
    const conferma = vi.spyOn(window, 'confirm').mockReturnValue(false)
    apri({ spediamo: bozza })
    await tocca('Elimina bozza')
    expect(h.client.elimina).not.toHaveBeenCalled()
    conferma.mockRestore()
  })

  it('sparita da Spediamo: propone di scollegarla', async () => {
    h.client.leggi.mockRejectedValue(new ErroreSpediamo('non-trovata', 'non c\'è'))
    apri({ spediamo: bozza })
    expect(await screen.findByText(/non c'è più/)).toBeInTheDocument()
    await tocca('Scollega dall\'ordine')
    expect(h.scollega).toHaveBeenCalledWith('o1', 's1')
  })

  it('se dopo il pagamento cambia identificativo, la ritrova dal riferimento', async () => {
    h.client.leggi.mockRejectedValue(new ErroreSpediamo('non-trovata', 'x'))
    h.client.elenco.mockImplementation(async (quale: string) =>
      quale === 'booked' ? [{ ...bozzaApi, id: 'nuovo', status: 'BOOKED', trackingNumber: 'AB1' }] : [],
    )
    apri({ spediamo: bozza })
    await waitFor(() => expect(h.sincronizza).toHaveBeenCalledWith('o1', 's1', expect.objectContaining({ id: 'nuovo', stato: 'BOOKED', tracking: 'AB1' })))
  })
})

describe('cautele', () => {
  it('una bozza internazionale o con pallet si modifica solo sul sito', async () => {
    h.client.leggi.mockResolvedValue({ ...bozzaApi, type: 'EXPORT' })
    apri({ spediamo: bozza })
    await tocca('Modifica')
    expect(await screen.findByRole('alert')).toHaveTextContent('spediamo.it')
    expect(screen.queryByRole('form', { name: 'Spedizione con Spediamo' })).not.toBeInTheDocument()
  })

  it('non aggancia una spedizione per un riferimento che non ha creato l\'app', async () => {
    h.client.leggi.mockRejectedValue(new ErroreSpediamo('non-trovata', 'x'))
    h.client.elenco.mockResolvedValue([{ ...bozzaApi, id: 'altra', referenceNumber: 'ordine' }])
    apri({ spediamo: { ...bozza, riferimento: 'ordine' } })
    expect(await screen.findByText(/non c'è più/)).toBeInTheDocument()
    expect(h.sincronizza).not.toHaveBeenCalled()
  })

  it('un collegamento sbagliato si può togliere, senza eliminare niente su Spediamo', async () => {
    const conferma = vi.spyOn(window, 'confirm').mockReturnValue(true)
    apri({ spediamo: { ...bozza, stato: 'BOOKED' } })
    await tocca('Scollega dall\'ordine')
    expect(h.scollega).toHaveBeenCalledWith('o1', 's1')
    expect(h.client.elimina).not.toHaveBeenCalled()
    conferma.mockRestore()
  })
})

describe('ricerca e collegamento fallito', () => {
  it('se un elenco non risponde cerca negli altri', async () => {
    h.client.leggi.mockRejectedValue(new ErroreSpediamo('non-trovata', 'x'))
    h.client.elenco.mockImplementation(async (quale: string) => {
      if (quale === 'draft') throw new ErroreSpediamo('rete', 'giù')
      return quale === 'booked' ? [{ ...bozzaApi, id: 'nuovo', status: 'BOOKED' }] : []
    })
    apri({ spediamo: bozza })
    await waitFor(() => expect(h.sincronizza).toHaveBeenCalledWith('o1', 's1', expect.objectContaining({ id: 'nuovo' })))
  })

  it('se non la trova e un elenco non ha risposto, non la dà per sparita', async () => {
    h.client.leggi.mockRejectedValue(new ErroreSpediamo('non-trovata', 'x'))
    h.client.elenco.mockImplementation(async (quale: string) => {
      if (quale === 'booked') throw new ErroreSpediamo('rete', 'Spediamo non risponde')
      return []
    })
    apri({ spediamo: bozza })
    expect(await screen.findByRole('alert')).toHaveTextContent('non risponde')
    expect(screen.queryByText(/non c'è più/)).not.toBeInTheDocument()
  })
})

describe('ordine al banco', () => {
  it('con una spedizione rimasta lo segnala e non invita a spedire', () => {
    apri({ modalita: 'banco', spediamo: { ...bozza, stato: 'PICKED_UP' } })
    expect(screen.getByText(/si consegna a mano/)).toBeInTheDocument()
    expect(screen.queryByText(/segna l'ordine come spedito/)).not.toBeInTheDocument()
  })

  it('senza spedizione non propone di crearne una', () => {
    apri({ modalita: 'banco' })
    expect(screen.queryByRole('button', { name: /Crea spedizione/ })).not.toBeInTheDocument()
  })
})

describe('spedizione pagata', () => {
  const pagata: SpedizioneSpediamo = { ...bozza, stato: 'PICKED_UP', tracking: 'AB123', etichetta: true }
  const pagataApi = {
    ...bozzaApi,
    status: 'PICKED_UP',
    trackingNumber: 'AB123',
    waybillAvailable: true,
    tracking: [{ date: { value: '2026-11-11' }, status: 'PICKED_UP', description: 'La spedizione è stata ritirata' }],
  }

  beforeEach(() => {
    // tra graffe: se restituisse il mock, Vitest lo richiamerebbe come pulizia
    h.client.leggi.mockResolvedValue(pagataApi)
  })

  it('mostra tracciamento ed etichetta, senza modifica né eliminazione', async () => {
    apri({ spediamo: pagata })
    expect(screen.getByText('Ritirata')).toBeInTheDocument()
    expect(screen.getByText(/AB123/)).toBeInTheDocument()
    expect(await screen.findByText(/La spedizione è stata ritirata/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Scarica etichetta (PDF)' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Elimina bozza' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Modifica' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Registra il costo di questa spedizione' })).toHaveAttribute(
      'href',
      '/spese?categoria=Spedizioni&descrizione=Spedizione%20ordine%20n.%207&importo=6%2C78',
    )
  })

  it('con il pacco in viaggio e l\'ordine ancora pronto, ricorda di segnarlo spedito', () => {
    apri({ spediamo: pagata })
    expect(screen.getByText(/segna l'ordine come spedito/)).toBeInTheDocument()
  })

  it('pagata e da portare al punto: ricorda di portarla in posta con l\'etichetta', () => {
    h.client.leggi.mockResolvedValue({ ...pagataApi, status: 'BOOKED', senderServicePointId: 1 })
    apri({ spediamo: { ...pagata, stato: 'BOOKED', alPunto: true } })
    expect(screen.getByText(/porta il pacco in un Ufficio Postale o Punto Poste/)).toBeInTheDocument()
  })

  it('se sul sito il punto è stato tolto, l\'ordine non lo ricorda più', async () => {
    h.client.leggi.mockResolvedValue({ ...bozzaApi, senderServicePointId: null })
    apri({ spediamo: { ...bozza, alPunto: true } })
    await waitFor(() => expect(h.sincronizza).toHaveBeenCalled())
    expect(h.sincronizza.mock.calls[0][2]).not.toHaveProperty('alPunto')
  })

  it('un ordine annullato con una spedizione lo dice chiaramente', () => {
    apri({ stato: 'annullato', spediamo: pagata })
    expect(screen.getByText(/ordine è annullato/)).toBeInTheDocument()
  })

  it('senza rete mostra quello che sa e il motivo', async () => {
    h.client.leggi.mockRejectedValue(new ErroreSpediamo('rete', 'Spediamo non risponde: controlla la connessione e riprova.'))
    apri({ spediamo: pagata })
    expect(await screen.findByRole('alert')).toHaveTextContent('non risponde')
    expect(screen.getByText('Ritirata')).toBeInTheDocument()
    expect(h.scollega).not.toHaveBeenCalled()
  })
})
