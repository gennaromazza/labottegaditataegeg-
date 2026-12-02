/**
 * Spediamo.it: tipi, testi e conversioni, senza rete e senza database.
 * Il formato è quello verificato sull'API vera (vedi docs/superpowers/plans/2026-11-29-spediamo.md).
 */
import { centInEuroTesto, parseEuro } from './importi'
import type { Ordine, Spedizione, SpedizioneSpediamo } from './tipi'
import { normalizzaTelefono } from './whatsapp'

export const PAGINA_PAGAMENTO = 'https://spediamo.it/app/v1#/spedizioni/da-acquistare'

/** Limiti dell'API (GET /shipments/settings). */
export const LIMITI = {
  nome: 50,
  referente: 20,
  indirizzo: 50,
  citta: 35,
  telefono: 15,
  note: 30,
  peso: 70,
  misura: 280,
  contrassegnoCent: 99999,
  assicurazioneCent: 258228,
}

/**
 * Pacco portato da noi in un Ufficio Postale o Punto Poste (costa meno del ritiro in negozio).
 * Il codice 1 è il "punto qualsiasi": è quello che manda il sito di Spediamo. Limiti da spediamo.it/servizio-spediamo-point.
 */
export const PUNTO_QUALSIASI = '1'
export const LIMITI_PUNTO = { peso: 25, lato: 100, sommaLati: 150 }

export interface Indirizzo {
  nome: string
  referente: string
  indirizzo: string
  cap: string
  citta: string
  provincia: string
  telefono: string
  email: string
}

/** Il mittente è sempre un indirizzo della rubrica di Spediamo. */
export type Mittente = Indirizzo & { id: number }

/** Come lo scrive la persona nel modulo (testi). */
export interface Collo {
  quantita: string
  peso: string // kg
  lunghezza: string // cm
  larghezza: string
  altezza: string
}

export interface DatiSpedizione {
  mittente: Mittente
  destinatario: Indirizzo
  colli: Collo[]
  dataRitiro: string // YYYY-MM-DD
  orarioRitiro: 'MORNING' | 'AFTERNOON'
  note: string
  contrassegno: string // euro; vuoto = no
  assicurazione: string // valore assicurato in euro; vuoto = no
  sabato: boolean
  riferimento: string
  /** Lo portiamo noi in un punto Poste invece di farlo ritirare dal corriere: niente data di ritiro. */
  alPunto: boolean
}

// ---- quello che risponde l'API ----

type Busta<T> = T | { value: T; localizedValue?: string } | null | undefined

export interface EventoSpediamo {
  date?: Busta<string>
  status?: string | null
  description?: string | null
  site?: string | null
}

export interface SpedizioneApi {
  id: string
  status: string
  code?: string | null
  courier?: string | null
  trackingNumber?: string | null
  referenceNumber?: string | null
  totalPrice?: Busta<number>
  waybillAvailable?: boolean | null
  tmst?: Busta<number>
  senderId?: number | null
  senderName?: string | null
  senderContactName?: string | null
  senderAddress?: string | null
  senderPostalCode?: string | null
  senderTown?: string | null
  senderProvince?: string | null
  senderMobile?: string | null
  senderPhone?: string | null
  senderEmail?: string | null
  recipientName?: string | null
  recipientContactName?: string | null
  recipientAddress?: string | null
  recipientPostalCode?: string | null
  recipientTown?: string | null
  recipientProvince?: string | null
  recipientMobile?: string | null
  recipientPhone?: string | null
  recipientEmail?: string | null
  packages?: { quantity?: number | null; weight?: number | null; length?: number | null; width?: number | null; height?: number | null }[] | null
  requestedPickupDate?: Busta<string>
  requestedPickupTime?: string | null
  deliveryNotes?: string | null
  cashOnDelivery?: boolean | null
  cashOnDeliveryAmount?: Busta<number>
  insurance?: boolean | null
  insuranceAmount?: Busta<number>
  saturdayDelivery?: boolean | null
  tracking?: EventoSpediamo[] | null
  type?: string | null
  senderCountry?: string | null
  recipientCountry?: string | null
  senderServicePointId?: number | string | null
  recipientServicePointId?: number | string | null
  letters?: unknown[] | null
  suitcases?: unknown[] | null
  pallets?: unknown[] | null
}

export interface IndirizzoApi {
  id: number
  name?: string | null
  contactName?: string | null
  address?: string | null
  postalCode?: string | null
  town?: string | null
  province?: string | null
  mobile?: string | null
  phone?: string | null
  email?: string | null
}

export interface ImpostazioniApi {
  pickupDate?: Busta<string>
  preferredSenderId?: number | null
  iban?: string | null
  bankAccountHolder?: string | null
  /** Sull'account si può portare il pacco in un punto (assente se l'API non lo dice). */
  pickupPointsEnabled?: boolean | null
}

const spacchetta = <T>(b: Busta<T>): T | undefined => {
  if (b === null || b === undefined) return undefined
  if (typeof b === 'object' && 'value' in (b as object)) return (b as { value: T }).value ?? undefined
  return b as T
}

export function centDa(b: Busta<number>): number | undefined {
  const v = spacchetta(b)
  return typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : undefined
}

export const dataDa = (b: Busta<string>): string | undefined => spacchetta(b)?.slice(0, 10)

// ---- testi ----

const STATI_SPEDIAMO: Record<string, string> = {
  DRAFT: 'Bozza, da pagare',
  BOOKING: 'Prenotazione in corso',
  BOOKED: 'Pagata',
  PICKUP_SCHEDULED: 'Ritiro programmato',
  PICKED_UP: 'Ritirata',
  ONGOING: 'In viaggio',
  STARTED: 'Partita',
  DELIVERING: 'In consegna',
  DELIVERING_2: 'In consegna (nuovo tentativo)',
  DELIVERY_DELAYED: 'Consegna in ritardo',
  DELIVERY_FAILED: 'Consegna non riuscita',
  COMING_BACK: 'Sta tornando al mittente',
  IN_STOCK: 'In giacenza',
  CLEARED: 'Giacenza svincolata',
  NO_RECIPIENT: 'Destinatario assente',
  WRONG_RECIPIENT: 'Indirizzo errato',
  DELIVERED: 'Consegnata',
  DELIVERED_BACK: 'Tornata al mittente',
  UNCLAIMED: 'Non ritirata dal destinatario',
  PICKUP_FAILED: 'Ritiro non riuscito',
  PROBLEM: 'Problema',
  FAILED: 'Non riuscita',
  CANCELLED: 'Annullata',
  TECH_PROBLEM: 'Problema tecnico',
}

export const etichettaStato = (s: string) => STATI_SPEDIAMO[s] ?? s

const CORRIERI: Record<string, string> = { PDB: 'Poste Italiane', SDA: 'SDA', BRT: 'BRT', UPS: 'UPS', Nexive: 'Nexive', AWS: 'AWS', Hermes: 'Hermes' }

export const nomeCorriere = (c: string) => CORRIERI[c] ?? c

/** Gli elenchi dell'API: GET /shipments/search/{chiave}. */
export const ELENCHI = [
  { chiave: 'draft', nome: 'Da pagare' },
  { chiave: 'booked', nome: 'Pagate' },
  { chiave: 'ready', nome: 'In ritiro' },
  { chiave: 'current', nome: 'In viaggio' },
  { chiave: 'on_hold', nome: 'In giacenza' },
  { chiave: 'underpaid', nome: 'Da integrare' },
  { chiave: 'failed', nome: 'Con problemi' },
  { chiave: 'delivered', nome: 'Consegnate' },
] as const

export type Elenco = (typeof ELENCHI)[number]['chiave']

/** Stati da cui non ci si aspetta più niente: non serve richiederli di continuo. */
export const STATI_FINALI = ['DELIVERED', 'DELIVERED_BACK', 'CANCELLED']

/** La merce è in mano al corriere (l'ordine si può segnare come spedito). */
export const IN_VIAGGIO = ['PICKED_UP', 'ONGOING', 'STARTED', 'DELIVERING', 'DELIVERING_2', 'DELIVERY_DELAYED', 'DELIVERED']

// ---- indirizzi ----

export function pulisciTelefono(raw: string | null | undefined): string {
  if (!raw) return ''
  const n = normalizzaTelefono(raw)
  if (!n) return raw.replace(/\D/g, '')
  return n.startsWith('39') && n.length >= 11 ? n.slice(2) : n
}

export function indirizzoDaCliente(o: Ordine, s?: Spedizione): Indirizzo {
  return {
    nome: s?.destinatario || o.clienteNome,
    referente: '',
    indirizzo: s?.indirizzo ?? '',
    cap: s?.cap ?? '',
    citta: s?.citta ?? '',
    provincia: (s?.provincia ?? '').toUpperCase(),
    telefono: pulisciTelefono(o.clienteTelefono),
    email: '',
  }
}

export function mittenteDaRubrica(a: IndirizzoApi): Mittente {
  const nome = a.name ?? ''
  return {
    id: a.id,
    nome,
    // il corriere a volte pretende un referente: se la rubrica non ce l'ha si usa il nome, accorciato
    referente: (a.contactName || nome).slice(0, LIMITI.referente).trim(),
    indirizzo: a.address ?? '',
    cap: a.postalCode ?? '',
    citta: a.town ?? '',
    provincia: a.province ?? '',
    telefono: pulisciTelefono(a.mobile || a.phone),
    email: a.email ?? '',
  }
}

export function riferimentoOrdine(numero: number, caso: () => number = Math.random): string {
  const coda = Math.floor(caso() * 36 ** 4).toString(36).padStart(4, '0')
  return `ORD-${numero}-${coda}`
}

const soloNumero = (t: string) => t.replace(/[\s./-]/g, '')

/** I riferimenti creati dall'app sono unici; quelli scritti a mano sul sito possono ripetersi. */
export const riferimentoNostro = (r: string | null | undefined): boolean => /^ORD-\d+-[a-z0-9]{4}$/.test(r ?? '')

const conPunto = (id: number | string | null | undefined) => id !== null && id !== undefined && String(id) !== '' && String(id) !== '0'

/**
 * Il modulo dell'app conosce pacchi nazionali consegnati a domicilio, ritirati in negozio o portati da noi in un punto qualsiasi:
 * il resto (anche un punto preciso scelto sul sito, che prende il posto del mittente) si modifica sul sito, per non snaturarlo.
 */
export function modificabileDallApp(s: SpedizioneApi): boolean {
  const italia = (p: string | null | undefined) => !p || p === 'IT'
  return (
    (!s.type || s.type === 'DOMESTIC') &&
    italia(s.senderCountry) &&
    italia(s.recipientCountry) &&
    (!conPunto(s.senderServicePointId) || String(s.senderServicePointId) === PUNTO_QUALSIASI) &&
    !s.recipientServicePointId &&
    !s.letters?.length &&
    !s.suitcases?.length &&
    !s.pallets?.length
  )
}

// ---- controllo e invio ----

const numero = (t: string) => (/^\d+([.,]\d+)?$/.test(t.trim()) ? Number(t.trim().replace(',', '.')) : NaN)
const intero = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t.trim()) : NaN)

function controllaIndirizzo(i: Indirizzo, chi: 'mittente' | 'destinatario'): string[] {
  const e: string[] = []
  const obbligatori: [string, string][] = [
    [i.nome, `il nome del ${chi}`],
    [i.indirizzo, `l'indirizzo del ${chi}`],
    [i.cap, `il CAP del ${chi}`],
    [i.citta, `la città del ${chi}`],
    [i.provincia, `la provincia del ${chi}`],
  ]
  for (const [valore, cosa] of obbligatori) if (!valore.trim()) e.push(`Manca ${cosa}.`)
  if (i.cap.trim() && !/^\d{5}$/.test(i.cap.trim())) e.push(`Il CAP del ${chi} deve avere 5 cifre.`)
  if (i.provincia.trim() && !/^[A-Za-z]{2}$/.test(i.provincia.trim())) e.push(`La provincia del ${chi} deve avere 2 lettere.`)
  const massimi: [string, number, string][] = [
    [i.nome, LIMITI.nome, `Il nome del ${chi}`],
    [i.referente, LIMITI.referente, `Il referente del ${chi}`],
    [i.indirizzo, LIMITI.indirizzo, `L'indirizzo del ${chi}`],
    [i.citta, LIMITI.citta, `La città del ${chi}`],
    [soloNumero(i.telefono), LIMITI.telefono, `Il telefono del ${chi}`],
  ]
  for (const [valore, max, cosa] of massimi) if (valore.trim().length > max) e.push(`${cosa}: al massimo ${max} caratteri.`)
  return e
}

function controllaImporto(testo: string, massimo: number, cosa: string): string | null {
  if (!testo.trim()) return null
  const cent = parseEuro(testo)
  if (cent === null || cent <= 0) return `Importo del ${cosa} non valido: scrivi per esempio 25,00 oppure lascia vuoto.`
  if (cent > massimo) return `Il ${cosa} può arrivare al massimo a ${new Intl.NumberFormat('it-IT', { minimumFractionDigits: 2, useGrouping: true }).format(massimo / 100)} €.`
  return null
}

/** I limiti del pacco portato in un punto (le misure malformate le segnala già il controllo dei colli). */
function controllaPunto(colli: Collo[]): string[] {
  if (colli.length !== 1 || intero(colli[0].quantita) > 1) return ['Portandolo in un punto Poste si spedisce un solo collo.']
  const c = colli[0]
  const e: string[] = []
  if (numero(c.peso) > LIMITI_PUNTO.peso) e.push(`Portandolo in un punto Poste il pacco può pesare al massimo ${LIMITI_PUNTO.peso} kg.`)
  const lati = [c.lunghezza, c.larghezza, c.altezza].map(intero)
  if (lati.some((l) => l > LIMITI_PUNTO.lato)) e.push(`Portandolo in un punto Poste ogni lato può essere al massimo ${LIMITI_PUNTO.lato} cm.`)
  else if (lati.reduce((a, b) => a + b, 0) > LIMITI_PUNTO.sommaLati) {
    e.push(`Portandolo in un punto Poste lunghezza + larghezza + altezza possono arrivare al massimo a ${LIMITI_PUNTO.sommaLati} cm.`)
  }
  return e
}

export function validaDati(d: DatiSpedizione): string[] {
  const e = [...controllaIndirizzo(d.mittente, 'mittente'), ...controllaIndirizzo(d.destinatario, 'destinatario')]
  if (d.colli.length === 0) e.push('Aggiungi almeno un collo.')
  d.colli.forEach((c, i) => {
    const chi = d.colli.length > 1 ? `Collo ${i + 1}: ` : 'Collo: '
    if (!(intero(c.quantita) >= 1)) e.push(`${chi}la quantità deve essere almeno 1.`)
    const peso = numero(c.peso)
    if (!(peso > 0)) e.push(`${chi}scrivi il peso in kg (per esempio 0,5).`)
    else if (peso > LIMITI.peso) e.push(`${chi}il peso può essere al massimo ${LIMITI.peso} kg.`)
    const misure = [c.lunghezza, c.larghezza, c.altezza].map(intero)
    if (misure.some((m) => !(m >= 1))) e.push(`${chi}scrivi lunghezza, larghezza e altezza in centimetri interi.`)
    else if (misure.some((m) => m > LIMITI.misura)) e.push(`${chi}ogni misura può essere al massimo ${LIMITI.misura} cm.`)
  })
  if (d.alPunto) e.push(...controllaPunto(d.colli))
  else if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dataRitiro)) e.push('Scegli la data del ritiro.')
  if (d.note.trim().length > LIMITI.note) e.push(`Le note per il corriere: al massimo ${LIMITI.note} caratteri.`)
  const cod = controllaImporto(d.contrassegno, LIMITI.contrassegnoCent, 'contrassegno')
  if (cod) e.push(cod)
  const ass = controllaImporto(d.assicurazione, LIMITI.assicurazioneCent, 'valore assicurato')
  if (ass) e.push(ass)
  return e
}

function campiIndirizzo(prefisso: 'sender' | 'recipient', i: Indirizzo): Record<string, string> {
  return {
    [`${prefisso}Name`]: i.nome.trim(),
    [`${prefisso}ContactName`]: i.referente.trim(),
    [`${prefisso}Country`]: 'IT',
    [`${prefisso}Province`]: i.provincia.trim().toUpperCase(),
    [`${prefisso}Town`]: i.citta.trim(),
    [`${prefisso}PostalCode`]: i.cap.trim(),
    [`${prefisso}Address`]: i.indirizzo.trim(),
    [`${prefisso}Mobile`]: soloNumero(i.telefono),
    [`${prefisso}Email`]: i.email.trim(),
  }
}

/**
 * I parametri di POST e PATCH /shipments. Si mandano sempre tutti i campi, anche vuoti o "false",
 * così modificando una bozza si possono togliere le note o i servizi.
 */
export function parametriSpedizione(d: DatiSpedizione, conto: { iban?: string | null; intestatario?: string | null } = {}): Record<string, string> {
  const cod = d.contrassegno.trim() ? parseEuro(d.contrassegno) : null
  const ass = d.assicurazione.trim() ? parseEuro(d.assicurazione) : null
  return {
    type: 'DOMESTIC',
    allMandatory: 'true',
    // portato al punto non c'è ritiro: la data (nascosta nel modulo, magari vecchia) non si manda
    ...(d.alPunto ? {} : { requestedPickupDate: d.dataRitiro, requestedPickupTime: d.orarioRitiro }),
    // una bozza creata sul sito può avere un mittente fuori rubrica (id 0): allora bastano i campi
    ...(d.mittente.id ? { senderId: String(d.mittente.id) } : {}),
    ...campiIndirizzo('sender', d.mittente),
    // vuoto = ritiro in negozio: così una modifica lo toglie
    senderServicePointId: d.alPunto ? PUNTO_QUALSIASI : '',
    ...campiIndirizzo('recipient', d.destinatario),
    deliveryNotes: d.note.trim(),
    cashOnDelivery: String(cod !== null),
    ...(cod !== null
      ? { cashOnDeliveryAmount: centInEuroTesto(cod), iban: conto.iban ?? '', bankAccountHolder: conto.intestatario ?? '' }
      : {}),
    insurance: String(ass !== null),
    ...(ass !== null ? { insuranceAmount: centInEuroTesto(ass) } : {}),
    saturdayDelivery: String(d.sabato),
    referenceNumber: d.riferimento,
    packages: d.colli
      .map((c) => `${intero(c.quantita)}:${numero(c.peso)}:${intero(c.altezza)}:${intero(c.lunghezza)}:${intero(c.larghezza)}:`)
      .join(','),
  }
}

const testoNumero = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','))
const testoImporto = (b: Busta<number>) => {
  const c = centDa(b)
  return c === undefined ? '' : centInEuroTesto(c)
}

/** Il modulo compilato a partire da una bozza che esiste già su Spediamo. */
export function datiDaDettaglio(s: SpedizioneApi): DatiSpedizione {
  const indirizzo = (p: 'sender' | 'recipient'): Indirizzo => ({
    nome: s[`${p}Name`] ?? '',
    referente: s[`${p}ContactName`] ?? '',
    indirizzo: s[`${p}Address`] ?? '',
    cap: s[`${p}PostalCode`] ?? '',
    citta: s[`${p}Town`] ?? '',
    provincia: s[`${p}Province`] ?? '',
    telefono: s[`${p}Mobile`] || s[`${p}Phone`] || '',
    email: s[`${p}Email`] ?? '',
  })
  return {
    mittente: { id: s.senderId ?? 0, ...indirizzo('sender') },
    destinatario: indirizzo('recipient'),
    colli: (s.packages ?? []).map((c) => ({
      quantita: testoNumero(c.quantity ?? 1),
      peso: testoNumero(c.weight),
      lunghezza: testoNumero(c.length),
      larghezza: testoNumero(c.width),
      altezza: testoNumero(c.height),
    })),
    dataRitiro: dataDa(s.requestedPickupDate) ?? '',
    orarioRitiro: s.requestedPickupTime === 'AFTERNOON' ? 'AFTERNOON' : 'MORNING',
    note: s.deliveryNotes ?? '',
    contrassegno: s.cashOnDelivery ? testoImporto(s.cashOnDeliveryAmount) : '',
    assicurazione: s.insurance ? testoImporto(s.insuranceAmount) : '',
    sabato: Boolean(s.saturdayDelivery),
    riferimento: s.referenceNumber ?? '',
    alPunto: conPunto(s.senderServicePointId),
  }
}

/** Due riassunti dicono la stessa cosa? (la data di lettura non conta) */
export function stessaSpedizione(a: SpedizioneSpediamo, b: SpedizioneSpediamo): boolean {
  const chiavi = new Set([...Object.keys(a), ...Object.keys(b)] as (keyof SpedizioneSpediamo)[])
  chiavi.delete('aggiornataIl')
  return [...chiavi].every((k) => a[k] === b[k])
}

/** Il riassunto salvato nell'ordine (senza campi vuoti: Firestore non accetta undefined). */
export function riassunto(s: SpedizioneApi, oggi: string): SpedizioneSpediamo {
  const totale = centDa(s.totalPrice)
  return {
    id: s.id,
    stato: s.status,
    ...(s.code ? { codice: s.code } : {}),
    ...(s.courier ? { corriere: s.courier } : {}),
    ...(s.trackingNumber ? { tracking: s.trackingNumber } : {}),
    ...(totale !== undefined ? { totaleCent: totale } : {}),
    ...(s.referenceNumber ? { riferimento: s.referenceNumber } : {}),
    ...(s.waybillAvailable ? { etichetta: true } : {}),
    ...(conPunto(s.senderServicePointId) ? { alPunto: true } : {}),
    aggiornataIl: oggi,
  }
}
