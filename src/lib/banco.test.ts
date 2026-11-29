import { ordineDiProva } from './fixture'
import { eBanco, etichettaStato, motivoCambioModalita, prossimaAzione, puoCambiareStato, rimozionePermessa, statiSceglibili } from './stati'
import { linkPronto, messaggioOrdine, messaggioPronto } from './whatsapp'

const pagamenti = [{ importoCent: 500, data: '2026-11-05' }]
const banco = (extra = {}) => ordineDiProva({ modalita: 'banco', pagamenti, ...extra })

describe('ordine al banco: regole', () => {
  it('un ordine vecchio senza tipo è online', () => {
    expect(eBanco(ordineDiProva())).toBe(false)
    expect(eBanco(banco())).toBe(true)
  })
  it('da pronto passa direttamente a consegnato a mano', () => {
    expect(prossimaAzione(banco({ stato: 'pronto' }))).toEqual({ stato: 'consegnato', etichetta: 'Segna come consegnato a mano' })
    expect(prossimaAzione(ordineDiProva({ stato: 'pronto', pagamenti }))?.stato).toBe('spedito')
  })
  it('lo stato "spedito" non esiste', () => {
    expect(statiSceglibili(banco({ stato: 'pronto' }))).not.toContain('spedito')
    expect(puoCambiareStato(banco({ stato: 'pronto' }), 'spedito').ok).toBe(false)
  })
  it('le etichette parlano di ritiro', () => {
    expect(etichettaStato('pronto', banco())).toBe('Pronto per il ritiro')
    expect(etichettaStato('consegnato', banco())).toBe('Consegnato a mano')
    expect(etichettaStato('pronto', ordineDiProva())).toBe('Pronto da spedire')
  })
  it('il tipo si cambia solo prima che la merce esca', () => {
    for (const s of ['in attesa acconto', 'confermato', 'in preparazione', 'pronto'] as const) expect(motivoCambioModalita(s)).toBeNull()
    for (const s of ['spedito', 'consegnato', 'annullato'] as const) expect(motivoCambioModalita(s)).toBeTruthy()
  })
  it("l'unico pagamento di un banco consegnato non si toglie, e il messaggio non parla di partenza", () => {
    const r = rimozionePermessa('consegnato', 0, 'banco')
    expect(r.ok === false && r.motivo).toMatch(/consegnato a mano/)
  })
})

describe('ordine al banco: WhatsApp', () => {
  it('il riepilogo dice "Ritiro al banco" e non parla di spedizione', () => {
    const t = messaggioOrdine(banco({ dataConsegna: '2026-12-20' }))
    expect(t).toContain('Ritiro al banco')
    expect(t).toContain('Ritiro previsto: 20/12/2026')
    expect(t).not.toMatch(/Spedizione|Consegna prevista/)
  })
  it('avvisa che è pronto, con quanto resta da saldare', () => {
    const t = messaggioPronto(banco({ stato: 'pronto' }))
    expect(t).toContain('è pronto')
    expect(t).toContain('12,50')
    expect(linkPronto(banco({ stato: 'pronto' }))).toMatch(/^https:\/\/wa\.me\/393331234567/)
    expect(linkPronto(banco({ clienteTelefono: undefined }))).toBeNull()
  })
})
