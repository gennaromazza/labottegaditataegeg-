/**
 * Client dell'API di Spediamo.it. Il browser la chiama direttamente (CORS aperto).
 * La chiave sta solo nell'intestazione: mai nell'indirizzo, nei messaggi o nei log.
 */
import type { Elenco, ImpostazioniApi, IndirizzoApi, SpedizioneApi } from './spediamo'

const BASE = 'https://api.spediamo.it/v1'
const ATTESA_MS = 45_000

export type TipoErrore = 'chiave' | 'dati' | 'non-trovata' | 'rete' | 'server'

export class ErroreSpediamo extends Error {
  readonly tipo: TipoErrore
  constructor(tipo: TipoErrore, messaggio: string) {
    super(messaggio)
    this.tipo = tipo
  }
}

const CAMPI: Record<string, string> = {
  Name: 'Nome',
  ContactName: 'Referente',
  Address: 'Indirizzo',
  PostalCode: 'CAP',
  Town: 'Città',
  Province: 'Provincia',
  Country: 'Paese',
  Mobile: 'Cellulare',
  Phone: 'Telefono',
  Email: 'Email',
}
const ALTRI: Record<string, string> = {
  requestedPickupDate: 'Data del ritiro',
  requestedPickupTime: 'Orario del ritiro',
  deliveryNotes: 'Note per il corriere',
  cashOnDelivery: 'Contrassegno',
  cashOnDeliveryAmount: 'Importo del contrassegno',
  iban: 'IBAN per il contrassegno (si imposta su spediamo.it)',
  bankAccountHolder: 'Intestatario del conto (si imposta su spediamo.it)',
  insurance: 'Assicurazione',
  insuranceAmount: 'Valore assicurato',
  saturdayDelivery: 'Consegna di sabato',
  packages: 'Colli',
  senderServicePointId: 'Pacco portato in un punto Poste',
}
const COLLO: Record<string, string> = { weight: 'Peso', length: 'Lunghezza', width: 'Larghezza', height: 'Altezza', quantity: 'Quantità' }

function nomeCampo(campo: string): string {
  if (ALTRI[campo]) return ALTRI[campo]
  const collo = /^packages\[(\d+)\]\.(\w+)$/.exec(campo)
  if (collo) return `${COLLO[collo[2]] ?? collo[2]} del collo ${Number(collo[1]) + 1}`
  const indirizzo = /^(sender|recipient)(\w+)$/.exec(campo)
  if (indirizzo && CAMPI[indirizzo[2]]) return `${CAMPI[indirizzo[2]]} del ${indirizzo[1] === 'sender' ? 'mittente' : 'destinatario'}`
  return campo
}

async function erroreDa(r: Response): Promise<ErroreSpediamo> {
  if (r.status === 401 || r.status === 403) {
    return new ErroreSpediamo('chiave', 'Spediamo non accetta la chiave API: controlla che sia giusta e non scaduta.')
  }
  if (r.status === 404) return new ErroreSpediamo('non-trovata', 'Su Spediamo questa spedizione non c\'è (più).')
  if (r.status === 406) return new ErroreSpediamo('dati', 'L\'etichetta non è ancora disponibile: si può scaricare dopo il pagamento.')
  let corpo: { errors?: { field?: string; message?: string }[] } = {}
  try {
    corpo = await r.json()
  } catch {
    // la risposta non è JSON: resta il messaggio generico
  }
  if (corpo.errors?.length) {
    const righe = corpo.errors.map((e) => `${nomeCampo(e.field ?? '')}: ${(e.message ?? 'non valido').toLowerCase()}`)
    return new ErroreSpediamo('dati', `Spediamo non accetta questi dati. ${righe.join('; ')}.`)
  }
  return new ErroreSpediamo('server', `Spediamo non ha risposto come previsto (errore ${r.status}). Riprova tra poco.`)
}

export function creaClientSpediamo(chiave: string, richiedi: typeof fetch = (...a) => fetch(...a)) {
  const token = chiave.trim()

  async function chiama(metodo: string, percorso: string, parametri?: Record<string, string>, accetta = 'application/json'): Promise<Response> {
    const query = parametri ? `?${new URLSearchParams(parametri)}` : ''
    let r: Response
    try {
      r = await richiedi(`${BASE}${percorso}${query}`, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: accetta,
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          ...(metodo === 'PATCH' || metodo === 'DELETE' ? { 'If-Match': '*' } : {}),
        },
        cache: 'no-store',
        signal: AbortSignal.timeout(ATTESA_MS),
      })
    } catch {
      throw new ErroreSpediamo(
        'rete',
        metodo === 'POST'
          ? 'Spediamo non risponde. La bozza potrebbe essere stata creata lo stesso: prima di riprovare guarda in «Spediamo» tra le spedizioni «Da pagare».'
          : 'Spediamo non risponde: controlla la connessione e riprova.',
      )
    }
    if (!r.ok) throw await erroreDa(r)
    return r
  }

  async function json<T>(metodo: string, percorso: string, parametri?: Record<string, string>): Promise<T> {
    const r = await chiama(metodo, percorso, parametri)
    try {
      return (await r.json()) as T
    } catch {
      throw new ErroreSpediamo('server', 'Spediamo ha dato una risposta che non si legge. Riprova tra poco.')
    }
  }

  const uno = (id: string) => `/shipments/${encodeURIComponent(id)}`

  return {
    impostazioni: () => json<ImpostazioniApi>('GET', '/shipments/settings', { type: 'DOMESTIC' }),
    mittenti: () => json<IndirizzoApi[]>('GET', '/addresses/stream', { type: 'DOMESTIC' }),
    elenco: (quale: Elenco) => json<SpedizioneApi[]>('GET', `/shipments/search/${quale}`),
    leggi: (id: string) => json<SpedizioneApi>('GET', uno(id)),
    crea: (parametri: Record<string, string>) => json<SpedizioneApi>('POST', '/shipments', parametri),
    modifica: (id: string, parametri: Record<string, string>) => json<SpedizioneApi>('PATCH', uno(id), parametri),
    /** Solo le bozze non pagate si possono eliminare. */
    elimina: async (id: string): Promise<void> => void (await chiama('DELETE', uno(id))),
    etichetta: async (id: string): Promise<Blob> =>
      (await chiama('GET', `/waybills/${encodeURIComponent(id)}/pdf`, { wholeOrder: 'false', includeManifest: 'true' }, 'application/pdf')).blob(),
  }
}

export type ClientSpediamo = ReturnType<typeof creaClientSpediamo>
