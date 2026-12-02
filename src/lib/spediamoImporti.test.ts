/** Numeri scritti in modi diversi: quello che parte verso Spediamo deve essere quello che la persona intende. */
import { parseEuro } from './importi'
import { parametriSpedizione, validaDati, type DatiSpedizione } from './spediamo'

const base: DatiSpedizione = {
  mittente: { id: 5, nome: 'Bottega', referente: 'Gege', indirizzo: 'Via Uno 1', cap: '81031', citta: 'Aversa', provincia: 'CE', telefono: '', email: '' },
  destinatario: { nome: 'Anna', referente: '', indirizzo: 'Via Roma 1', cap: ' 80011 ', citta: 'Acerra', provincia: 'na', telefono: '', email: '' },
  colli: [{ quantita: '1', peso: '1,500', lunghezza: '20', larghezza: '15', altezza: '5' }],
  dataRitiro: '2026-12-01',
  orarioRitiro: 'MORNING',
  note: '',
  contrassegno: '1.234,50',
  assicurazione: '',
  sabato: false,
  riferimento: 'ORD-1-abcd',
  alPunto: false,
}

const conPeso = (peso: string) => ({ ...base, contrassegno: '', colli: [{ ...base.colli[0], peso }] })

it('gli importi con il punto delle migliaia si leggono giusti, quelli ambigui sono rifiutati', () => {
  expect(parseEuro('12.345,67')).toBe(1234567)
  expect(parseEuro('12.345')).toBeNull()
  expect(validaDati({ ...base, contrassegno: '12.345' })[0]).toContain('non valido')
  expect(parametriSpedizione({ ...base, contrassegno: '999,99' }).cashOnDeliveryAmount).toBe('999,99')
})

it('il peso: la virgola è il decimale, le forme con due separatori sono rifiutate', () => {
  expect(parametriSpedizione(conPeso('1,500')).packages).toBe('1:1.5:5:20:15:')
  expect(parametriSpedizione(conPeso('0.5')).packages).toBe('1:0.5:5:20:15:')
  for (const strano of ['12,345.67', '1.234,5', '1,2,3', '-1']) expect(validaDati(conPeso(strano))[0], strano).toContain('peso')
})

it('il CAP con spazi intorno si accetta e parte pulito; con spazi in mezzo è rifiutato', () => {
  const ok = { ...base, contrassegno: '' }
  expect(validaDati(ok)).toEqual([])
  expect(parametriSpedizione(ok)).toMatchObject({ recipientPostalCode: '80011', recipientProvince: 'NA' })
  expect(validaDati({ ...ok, destinatario: { ...ok.destinatario, cap: '800 11' } })[0]).toContain('CAP')
})
