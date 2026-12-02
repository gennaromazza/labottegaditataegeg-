import {
  centDa,
  dataDa,
  datiDaDettaglio,
  indirizzoDaCliente,
  mittenteDaRubrica,
  nomeCorriere,
  parametriSpedizione,
  pulisciTelefono,
  riassunto,
  modificabileDallApp,
  riferimentoNostro,
  riferimentoOrdine,
  etichettaStato,
  validaDati,
  type DatiSpedizione,
} from './spediamo'
import { ordineDiProva } from './fixture'

export const datiDiProva = (extra: Partial<DatiSpedizione> = {}): DatiSpedizione => ({
  mittente: { id: 5, nome: 'Bottega', referente: 'Gege', indirizzo: 'Via Uno 1', cap: '81031', citta: 'Aversa', provincia: 'CE', telefono: '3331112222', email: '' },
  destinatario: { nome: 'Anna Rossi', referente: '', indirizzo: 'Via Roma 1', cap: '80011', citta: 'Acerra', provincia: 'NA', telefono: '3334445555', email: '' },
  colli: [{ quantita: '1', peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' }],
  dataRitiro: '2026-12-01',
  orarioRitiro: 'MORNING',
  note: '',
  contrassegno: '',
  assicurazione: '',
  sabato: false,
  riferimento: 'ORD-7-ab12',
  alPunto: false,
  ...extra,
})

describe('portato da noi in un punto Poste', () => {
  const collo = { quantita: '1', peso: '2', lunghezza: '30', larghezza: '20', altezza: '10' }

  it('chiede un punto qualsiasi (codice 1) e lo toglie mandandolo vuoto', () => {
    expect(parametriSpedizione(datiDiProva({ alPunto: true })).senderServicePointId).toBe('1')
    expect(parametriSpedizione(datiDiProva()).senderServicePointId).toBe('')
  })

  it('il mittente resta il negozio', () => {
    expect(parametriSpedizione(datiDiProva({ alPunto: true }))).toMatchObject({ senderId: '5', senderName: 'Bottega', senderAddress: 'Via Uno 1' })
  })

  it('non serve la data del ritiro, e non si manda', () => {
    expect(validaDati(datiDiProva({ alPunto: true, dataRitiro: '' }))).toEqual([])
    const p = parametriSpedizione(datiDiProva({ alPunto: true }))
    expect(p).not.toHaveProperty('requestedPickupDate')
    expect(p).not.toHaveProperty('requestedPickupTime')
  })

  it('un solo collo, fino a 25 kg, lato fino a 100 cm e somma dei lati fino a 150 cm', () => {
    expect(validaDati(datiDiProva({ alPunto: true, colli: [collo] }))).toEqual([])
    expect(validaDati(datiDiProva({ alPunto: true, colli: [collo, collo] })).join()).toContain('un solo collo')
    expect(validaDati(datiDiProva({ alPunto: true, colli: [{ ...collo, quantita: '2' }] })).join()).toContain('un solo collo')
    expect(validaDati(datiDiProva({ alPunto: true, colli: [{ ...collo, peso: '26' }] })).join()).toContain('25 kg')
    expect(validaDati(datiDiProva({ alPunto: true, colli: [{ ...collo, lunghezza: '101' }] })).join()).toContain('100 cm')
    expect(validaDati(datiDiProva({ alPunto: true, colli: [{ ...collo, lunghezza: '80', larghezza: '40', altezza: '31' }] })).join()).toContain('150 cm')
    // a domicilio gli stessi colli vanno bene
    expect(validaDati(datiDiProva({ colli: [collo, { ...collo, peso: '26', lunghezza: '101' }] }))).toEqual([])
  })

  it('si riconosce rileggendo la bozza, e il riassunto nell\'ordine lo ricorda', () => {
    const base = { id: 'a', status: 'DRAFT', senderName: 'Bottega', packages: [] }
    expect(datiDaDettaglio({ ...base, senderServicePointId: 1 }).alPunto).toBe(true)
    expect(datiDaDettaglio({ ...base, senderServicePointId: '1' }).alPunto).toBe(true)
    expect(datiDaDettaglio({ ...base, senderServicePointId: null }).alPunto).toBe(false)
    expect(datiDaDettaglio({ ...base, senderServicePointId: '' }).alPunto).toBe(false)
    expect(riassunto({ ...base, senderServicePointId: 1 }, '2026-12-02')).toMatchObject({ alPunto: true })
    expect(riassunto(base, '2026-12-02')).not.toHaveProperty('alPunto')
  })

  it('dall\'app si modifica il punto qualsiasi, non un punto preciso scelto sul sito', () => {
    const base = { id: 'a', status: 'DRAFT', type: 'DOMESTIC', packages: [] }
    expect(modificabileDallApp({ ...base, senderServicePointId: 1 })).toBe(true)
    expect(modificabileDallApp({ ...base, senderServicePointId: '1' })).toBe(true)
    expect(modificabileDallApp({ ...base, senderServicePointId: 56925 })).toBe(false)
  })
})

describe('parametri della richiesta', () => {
  it('scrive i colli come quantità:peso:altezza:lunghezza:larghezza e li separa con la virgola', () => {
    const p = parametriSpedizione(
      datiDiProva({
        colli: [
          { quantita: '2', peso: '0,5', lunghezza: '20', larghezza: '15', altezza: '5' },
          { quantita: '1', peso: '1.5', lunghezza: '30', larghezza: '20', altezza: '10' },
        ],
      }),
    )
    expect(p.packages).toBe('2:0.5:5:20:15:,1:1.5:10:30:20:')
  })

  it('manda mittente, destinatario, ritiro e riferimento', () => {
    const p = parametriSpedizione(datiDiProva())
    expect(p).toMatchObject({
      type: 'DOMESTIC',
      allMandatory: 'true',
      senderId: '5',
      senderName: 'Bottega',
      senderContactName: 'Gege',
      senderCountry: 'IT',
      recipientName: 'Anna Rossi',
      recipientTown: 'Acerra',
      recipientProvince: 'NA',
      recipientPostalCode: '80011',
      recipientMobile: '3334445555',
      recipientCountry: 'IT',
      requestedPickupDate: '2026-12-01',
      requestedPickupTime: 'MORNING',
      referenceNumber: 'ORD-7-ab12',
    })
  })

  it('un mittente fuori rubrica non manda un identificativo inventato', () => {
    const d = datiDiProva()
    expect(parametriSpedizione({ ...d, mittente: { ...d.mittente, id: 0 } })).not.toHaveProperty('senderId')
  })

  it('i servizi non scelti vanno mandati come "false" e le note vuote come vuote, così una modifica li toglie', () => {
    const p = parametriSpedizione(datiDiProva())
    expect(p.cashOnDelivery).toBe('false')
    expect(p.insurance).toBe('false')
    expect(p.saturdayDelivery).toBe('false')
    expect(p.deliveryNotes).toBe('')
    expect(p.recipientEmail).toBe('')
  })

  it('contrassegno e assicurazione: importi con la virgola, e IBAN per il contrassegno', () => {
    const p = parametriSpedizione(datiDiProva({ contrassegno: '25,5', assicurazione: '100', sabato: true }), {
      iban: 'IT00X',
      intestatario: 'Mario',
    })
    expect(p).toMatchObject({
      cashOnDelivery: 'true',
      cashOnDeliveryAmount: '25,50',
      iban: 'IT00X',
      bankAccountHolder: 'Mario',
      insurance: 'true',
      insuranceAmount: '100,00',
      saturdayDelivery: 'true',
    })
  })
})

describe('controllo dei dati', () => {
  it('dati completi: nessun errore', () => {
    expect(validaDati(datiDiProva())).toEqual([])
  })

  it('segnala i campi obbligatori mancanti', () => {
    const d = datiDiProva()
    d.destinatario = { ...d.destinatario, nome: ' ', indirizzo: '', cap: '', citta: '', provincia: '' }
    const e = validaDati(d).join(' | ')
    for (const campo of ['nome del destinatario', 'indirizzo del destinatario', 'CAP del destinatario', 'città del destinatario', 'provincia del destinatario']) {
      expect(e).toContain(campo)
    }
  })

  it('segnala nomi, note e telefono troppo lunghi', () => {
    const d = datiDiProva({ note: 'x'.repeat(31) })
    d.destinatario = { ...d.destinatario, nome: 'n'.repeat(51), telefono: '1'.repeat(16), referente: 'r'.repeat(21) }
    const e = validaDati(d).join(' | ')
    expect(e).toContain('50')
    expect(e).toContain('30')
    expect(e).toContain('15')
    expect(e).toContain('20')
  })

  it('colli: servono, con peso fino a 70 kg e misure intere fino a 280 cm', () => {
    expect(validaDati(datiDiProva({ colli: [] }))).toContain('Aggiungi almeno un collo.')
    const collo = { quantita: '1', peso: '1', lunghezza: '10', larghezza: '10', altezza: '10' }
    expect(validaDati(datiDiProva({ colli: [{ ...collo, peso: '71' }] }))[0]).toContain('70 kg')
    expect(validaDati(datiDiProva({ colli: [{ ...collo, peso: '' }] }))[0]).toContain('peso')
    expect(validaDati(datiDiProva({ colli: [{ ...collo, altezza: '10,5' }] }))[0]).toContain('centimetri')
    expect(validaDati(datiDiProva({ colli: [{ ...collo, lunghezza: '281' }] }))[0]).toContain('280')
    expect(validaDati(datiDiProva({ colli: [{ ...collo, quantita: '0' }] }))[0]).toContain('quantità')
  })

  it('importi: contrassegno fino a 999,99 e assicurazione fino a 2582,28', () => {
    expect(validaDati(datiDiProva({ contrassegno: '1000' }))[0]).toContain('999,99')
    expect(validaDati(datiDiProva({ contrassegno: 'abc' }))[0]).toContain('contrassegno')
    expect(validaDati(datiDiProva({ assicurazione: '3000' }))[0]).toContain('2.582,28')
    expect(validaDati(datiDiProva({ contrassegno: '0' }))[0]).toContain('contrassegno')
  })

  it('serve la data del ritiro', () => {
    expect(validaDati(datiDiProva({ dataRitiro: '' }))[0]).toContain('data del ritiro')
  })
})

describe('lettura delle risposte', () => {
  it('importi e date arrivano in una busta {value, localizedValue}', () => {
    expect(centDa({ value: 6.78, localizedValue: '6,78' })).toBe(678)
    expect(centDa(8.49)).toBe(849)
    expect(centDa(null)).toBeUndefined()
    expect(dataDa({ value: '2026-11-30', localizedValue: '30/11/2026' })).toBe('2026-11-30')
    expect(dataDa(null)).toBeUndefined()
  })

  it('riassume una spedizione per salvarla nell\'ordine, senza campi vuoti', () => {
    const r = riassunto(
      { id: 'abc', status: 'DRAFT', courier: 'PDB', totalPrice: { value: 6.78 }, referenceNumber: 'ORD-7-x', waybillAvailable: null, code: null, trackingNumber: null },
      '2026-11-29',
    )
    expect(r).toEqual({ id: 'abc', stato: 'DRAFT', corriere: 'PDB', totaleCent: 678, riferimento: 'ORD-7-x', aggiornataIl: '2026-11-29' })
  })

  it('stati e corrieri in italiano, e quelli sconosciuti restano leggibili', () => {
    expect(etichettaStato('DRAFT')).toBe('Bozza, da pagare')
    expect(etichettaStato('DELIVERING')).toBe('In consegna')
    expect(etichettaStato('NUOVO_STATO')).toBe('NUOVO_STATO')
    expect(nomeCorriere('PDB')).toBe('Poste Italiane')
    expect(nomeCorriere('XYZ')).toBe('XYZ')
  })

  it('ricostruisce il modulo da una bozza esistente', () => {
    const d = datiDaDettaglio(
      {
        id: 'abc', status: 'DRAFT', senderId: 5, senderName: 'Bottega', senderContactName: null, senderAddress: 'Via Uno 1', senderPostalCode: '81031', senderTown: 'AVERSA', senderProvince: 'CE', senderMobile: '333', senderPhone: null, senderEmail: null,
        recipientName: 'Anna', recipientContactName: null, recipientAddress: 'Via Roma 1', recipientPostalCode: '80011', recipientTown: 'ACERRA', recipientProvince: 'NA', recipientMobile: null, recipientPhone: '0815', recipientEmail: null,
        packages: [{ quantity: 2, weight: 1.5, length: 30, width: 20, height: 10 }],
        requestedPickupDate: { value: '2026-12-02' }, requestedPickupTime: 'AFTERNOON', deliveryNotes: 'citofono', cashOnDelivery: true, cashOnDeliveryAmount: { value: 25.5 }, insurance: false, insuranceAmount: null, saturdayDelivery: true, referenceNumber: 'ORD-7-x',
      },
    )
    expect(d.colli).toEqual([{ quantita: '2', peso: '1,5', lunghezza: '30', larghezza: '20', altezza: '10' }])
    expect(d.destinatario.telefono).toBe('0815')
    expect(d).toMatchObject({ dataRitiro: '2026-12-02', orarioRitiro: 'AFTERNOON', note: 'citofono', contrassegno: '25,50', assicurazione: '', sabato: true, riferimento: 'ORD-7-x' })
    expect(d.mittente).toMatchObject({ id: 5, nome: 'Bottega', citta: 'AVERSA' })
  })
})

describe('cautele', () => {
  it('si fida solo dei riferimenti creati dall\'app: gli altri possono ripetersi', () => {
    expect(riferimentoNostro(riferimentoOrdine(12))).toBe(true)
    expect(riferimentoNostro('ordine')).toBe(false)
    expect(riferimentoNostro('ORD-12')).toBe(false)
    expect(riferimentoNostro(undefined)).toBe(false)
  })

  it('dall\'app si modificano solo le bozze nazionali di soli pacchi, senza punti di ritiro', () => {
    const base = { id: 'a', status: 'DRAFT', type: 'DOMESTIC', senderCountry: 'IT', recipientCountry: 'IT', packages: [] }
    expect(modificabileDallApp(base)).toBe(true)
    expect(modificabileDallApp({ ...base, type: 'EXPORT' })).toBe(false)
    expect(modificabileDallApp({ ...base, recipientCountry: 'FR' })).toBe(false)
    expect(modificabileDallApp({ ...base, pallets: [{ quantity: 1 }] })).toBe(false)
    expect(modificabileDallApp({ ...base, letters: [{ quantity: 1 }] })).toBe(false)
    expect(modificabileDallApp({ ...base, suitcases: [{ quantity: 1 }] })).toBe(false)
    expect(modificabileDallApp({ ...base, recipientServicePointId: 4 })).toBe(false)
  })

  it('un telefono con spazi e prefisso non blocca l\'invio', () => {
    expect(mittenteDaRubrica({ id: 1, name: 'B', phone: '+39 081 123 4567' }).telefono).toBe('0811234567')
    const d = datiDiProva()
    d.destinatario = { ...d.destinatario, telefono: '081 / 123.45.67 - 8' }
    expect(validaDati(d)).toEqual([])
    expect(parametriSpedizione(d).recipientMobile).toBe('08112345678')
  })
})

describe('indirizzi', () => {
  it('prende il destinatario dall\'indirizzo del cliente, con il nome del cliente se non c\'è un destinatario', () => {
    const d = indirizzoDaCliente(ordineDiProva(), { indirizzo: 'Via Roma 1', cap: '81031', citta: 'Aversa', provincia: 'ce' })
    expect(d).toMatchObject({ nome: 'Maria Rossi', indirizzo: 'Via Roma 1', cap: '81031', citta: 'Aversa', provincia: 'CE', telefono: '3331234567' })
    const altro = indirizzoDaCliente(ordineDiProva(), { destinatario: 'Anna', indirizzo: 'x', cap: '1', citta: 'y', provincia: 'NA' })
    expect(altro.nome).toBe('Anna')
  })

  it('senza indirizzo lascia i campi vuoti', () => {
    expect(indirizzoDaCliente(ordineDiProva({ clienteTelefono: undefined }))).toMatchObject({ nome: 'Maria Rossi', indirizzo: '', cap: '', telefono: '' })
  })

  it('pulisce il telefono: via spazi e prefisso italiano', () => {
    expect(pulisciTelefono('+39 333 123-4567')).toBe('3331234567')
    expect(pulisciTelefono('0039 081 123456')).toBe('081123456')
    expect(pulisciTelefono('393 1234567')).toBe('3931234567') // numero che inizia per 393: non è il prefisso
    expect(pulisciTelefono(undefined)).toBe('')
  })

  it('il mittente viene dalla rubrica di Spediamo, con il referente entro 20 caratteri', () => {
    const m = mittenteDaRubrica({ id: 9, name: 'Tratti di Bottega di Rossi Maria', contactName: null, address: 'Via 1', postalCode: '81031', town: 'Aversa', province: 'CE', mobile: '333', phone: null, email: null })
    expect(m).toMatchObject({ id: 9, nome: 'Tratti di Bottega di Rossi Maria', telefono: '333', referente: 'Tratti di Bottega di' })
  })

  it('il riferimento è breve, leggibile e diverso a ogni creazione', () => {
    const a = riferimentoOrdine(12, () => 0.1)
    const b = riferimentoOrdine(12, () => 0.9)
    expect(a).toMatch(/^ORD-12-[a-z0-9]{4}$/)
    expect(a).not.toBe(b)
  })
})
