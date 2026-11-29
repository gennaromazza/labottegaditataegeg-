import type { ReactElement } from 'react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ordineDiProva } from '../lib/fixture'
import type { Ordine } from '../lib/tipi'
import NuovoOrdine from './NuovoOrdine'
import OrdineDettaglio from './OrdineDettaglio'
import OrdineForm from './OrdineForm'
import Ordini from './Ordini'
import Spedizioni from './Spedizioni'

const h = vi.hoisted(() => ({ ordini: [] as Ordine[], ordine: null as unknown as Ordine, crea: vi.fn(), modifica: vi.fn(), modalita: vi.fn(), cambia: vi.fn() }))

vi.mock('../data/ordini', () => ({
  ascoltaOrdini: (cb: (o: Ordine[]) => void) => (cb(h.ordini), () => {}),
  ascoltaOrdine: (_id: string, cb: (o: Ordine) => void) => (cb(h.ordine), () => {}),
  creaOrdine: (...a: unknown[]) => h.crea(...a),
  modificaOrdine: (...a: unknown[]) => h.modifica(...a),
  aggiornaOrdine: vi.fn(),
  cambiaStatoOrdine: (...a: unknown[]) => h.cambia(...a),
  cambiaModalitaOrdine: (...a: unknown[]) => h.modalita(...a),
  impostaCostoSpedizione: vi.fn(),
  aggiungiPagamento: vi.fn(),
  rimuoviPagamento: vi.fn(),
  eliminaOrdine: vi.fn(),
}))
vi.mock('../data/clienti', () => ({
  ascoltaClienti: (cb: (c: unknown[]) => void) => (cb([{ id: 'c1', nome: 'Maria Rossi', telefono: '333 1234567' }]), () => {}),
  ascoltaCliente: (_id: string, cb: (c: unknown) => void) => (cb({ id: 'c1', nome: 'Maria Rossi', telefono: '333 1234567' }), () => {}),
  creaCliente: vi.fn(),
}))
vi.mock('../data/magazzino', () => ({ ascoltaArticoli: (cb: (v: unknown[]) => void) => (cb([]), () => {}) }))

const pagamenti = [{ importoCent: 500, data: '2026-11-05' }]
const apri = (el: ReactElement, percorso = '/') => render(<MemoryRouter initialEntries={[percorso]}>{el}</MemoryRouter>)

beforeEach(() => {
  h.crea.mockReset().mockResolvedValue({ id: 'nuovo' })
  h.modifica.mockReset().mockResolvedValue(undefined)
  h.modalita.mockReset().mockResolvedValue(undefined)
  h.cambia.mockReset().mockResolvedValue(undefined)
})

describe('nuovo ordine', () => {
  it('chiede prima il tipo, conservando il cliente del link', () => {
    apri(<NuovoOrdine />, '/ordini/nuovo?cliente=c1')
    expect(screen.getByRole('link', { name: /Online/ })).toHaveAttribute('href', '/ordini/nuovo?cliente=c1&tipo=online')
    expect(screen.getByRole('link', { name: /Al banco/ })).toHaveAttribute('href', '/ordini/nuovo?cliente=c1&tipo=banco')
    expect(screen.queryByRole('button', { name: 'Salva ordine' })).not.toBeInTheDocument()
  })
  it('al banco: niente costo di spedizione, data di ritiro, si salva il tipo', async () => {
    apri(<NuovoOrdine />, '/ordini/nuovo?cliente=c1&tipo=banco')
    expect(screen.queryByLabelText(/Costo di spedizione/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Data di ritiro')).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Prodotto 1'), 'Candela')
    await userEvent.type(screen.getByLabelText(/Prezzo unitario 1/), '8')
    await userEvent.click(screen.getByRole('button', { name: 'Salva ordine' }))
    expect(h.crea.mock.calls[0][0].modalita).toBe('banco')
    expect('costoSpedizioneCent' in h.crea.mock.calls[0][0]).toBe(false)
  })
  it('in modifica il tipo si invia solo se lo si è cambiato (un modulo vecchio non annulla il cambio fatto da un altro telefono)', async () => {
    const { unmount } = apri(<OrdineForm iniziale={ordineDiProva()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Salva modifiche' }))
    expect('modalita' in h.modifica.mock.calls[0][1]).toBe(false)
    unmount()
    apri(<OrdineForm iniziale={ordineDiProva()} />)
    await userEvent.selectOptions(screen.getByLabelText('Tipo di ordine'), 'banco')
    await userEvent.click(screen.getByRole('button', { name: 'Salva modifiche' }))
    expect(h.modifica.mock.calls[1][1].modalita).toBe('banco')
  })
  it('in modifica il tipo non si cambia dopo la spedizione', () => {
    apri(<OrdineForm iniziale={ordineDiProva({ stato: 'spedito', pagamenti })} />)
    expect(screen.getByLabelText('Tipo di ordine')).toBeDisabled()
  })
})

describe("pagina dell'ordine", () => {
  it('al banco: nessun indirizzo né costo di spedizione, avviso di ritiro e consegna a mano', async () => {
    h.ordine = ordineDiProva({ modalita: 'banco', stato: 'pronto', pagamenti })
    h.ordini = [h.ordine]
    apri(<OrdineDettaglio />)
    expect(screen.queryByText(/indirizzo di spedizione/i)).not.toBeInTheDocument()
    expect(screen.queryByText('Costo di spedizione')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/Corriere/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Avvisa che è pronto su WhatsApp' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Segna come consegnato a mano' }))
    expect(h.cambia).toHaveBeenCalledWith('o1', 'consegnato', { procediComunque: false, extra: undefined })
  })
  it('si passa a spedizione dopo conferma; annullando non succede nulla', async () => {
    h.ordine = ordineDiProva({ modalita: 'banco', stato: 'confermato', pagamenti })
    h.ordini = [h.ordine]
    const conferma = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    apri(<OrdineDettaglio />)
    await userEvent.click(screen.getByRole('button', { name: 'Passa a spedizione' }))
    expect(h.modalita).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Passa a spedizione' }))
    expect(h.modalita).toHaveBeenCalledWith('o1', 'online')
    conferma.mockRestore()
  })
})

describe('elenchi', () => {
  beforeEach(() => {
    h.ordini = [
      ordineDiProva({ id: 'a', numero: 1, stato: 'pronto', pagamenti }),
      ordineDiProva({ id: 'b', numero: 2, stato: 'pronto', modalita: 'banco', pagamenti }),
    ]
  })
  it('la lista etichetta i due tipi e li filtra', async () => {
    apri(<Ordini />)
    expect(screen.getByRole('link', { name: /n\. 1/ })).toHaveTextContent('Online')
    expect(screen.getByRole('link', { name: /n\. 2/ })).toHaveTextContent('Banco')
    const gruppo = screen.getByRole('group', { name: 'Tipo di ordine' })
    await userEvent.click(within(gruppo).getByRole('button', { name: 'Al banco (1)' }))
    expect(screen.queryByRole('link', { name: /n\. 1/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /n\. 2/ })).toBeInTheDocument()
  })
  it('nelle Spedizioni i pronti al banco stanno in un gruppo a parte, senza corriere', () => {
    apri(<Spedizioni />)
    expect(screen.getByRole('button', { name: /Pronti da spedire \(1\)/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Al banco: pronti per il ritiro \(1\)/ })).toBeInTheDocument()
    const scheda = screen.getByRole('article', { name: 'Ordine 2' })
    expect(within(scheda).queryByText(/Indirizzo|Spedire a/)).not.toBeInTheDocument()
    expect(within(scheda).queryByLabelText(/Corriere/)).not.toBeInTheDocument()
  })
})
