import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { aggiornaOrdine, cambiaStatoOrdine } from '../data/ordini'
import { oggiISO } from '../data/util'
import { formatData, residuoCent } from '../lib/calcoli'
import { ErroreRegola, puoCambiareStato } from '../lib/stati'
import type { Ordine, Spedizione } from '../lib/tipi'
import { linkSpedizione, linkWhatsApp } from '../lib/whatsapp'

const ERRORE = 'Non sono riuscito a salvare. Controlla la connessione e riprova.'

interface Props {
  ordine: Ordine
  indirizzo?: Spedizione
}

/** Per un ordine pronto: dati del corriere e "Segna come spedito". Su WhatsApp: richiesta del saldo se pronto, avviso di partenza se spedito. */
export function PannelloSpedizione({ ordine, indirizzo }: Props) {
  const [corriere, setCorriere] = useState(ordine.corriere ?? '')
  const [tracking, setTracking] = useState(ordine.tracking ?? '')
  const [errore, setErrore] = useState('')
  const [salvato, setSalvato] = useState(false)
  const spedito = ordine.stato === 'spedito'

  // corriere e codice possono arrivare dopo (da Spediamo o da un altro computer): il modulo li segue,
  // altrimenti salvando si riscriverebbero quelli vecchi
  const [visti, setVisti] = useState({ corriere: ordine.corriere, tracking: ordine.tracking })
  if (visti.corriere !== ordine.corriere || visti.tracking !== ordine.tracking) {
    setVisti({ corriere: ordine.corriere, tracking: ordine.tracking })
    if (visti.corriere !== ordine.corriere) setCorriere(ordine.corriere ?? '')
    if (visti.tracking !== ordine.tracking) setTracking(ordine.tracking ?? '')
  }

  async function salva(e: FormEvent) {
    e.preventDefault()
    setSalvato(false)
    const datiCorriere = { corriere: corriere.trim(), tracking: tracking.trim() }
    try {
      if (spedito) {
        await aggiornaOrdine(ordine.id, datiCorriere)
        setErrore('')
        setSalvato(true)
        return
      }
      const esito = puoCambiareStato(ordine, 'spedito')
      if (!esito.ok) return setErrore(esito.motivo)
      setErrore('')
      // in transazione: se nel frattempo l'ordine è passato al banco, non si segna spedito
      await cambiaStatoOrdine(ordine.id, 'spedito', { extra: { ...datiCorriere, dataSpedizione: ordine.dataSpedizione ?? oggiISO() } })
    } catch (err) {
      setErrore(err instanceof ErroreRegola ? err.message : ERRORE)
    }
  }

  const link = spedito ? linkSpedizione(ordine, indirizzo) : linkWhatsApp(ordine)
  const nomeAvviso = spedito
    ? 'Avvisa la spedizione su WhatsApp'
    : residuoCent(ordine) > 0
      ? 'Chiedi il saldo su WhatsApp'
      : 'Avvisa che è pronto su WhatsApp'
  const idc = `corriere-${ordine.id}`
  const idt = `tracking-${ordine.id}`

  return (
    <div aria-label="Spedizione">
      {spedito && (
        <p role="status">
          <strong>Spedito{ordine.dataSpedizione ? ` il ${formatData(ordine.dataSpedizione)}` : ''}.</strong> Ora avvisa il cliente:
        </p>
      )}
      <div className="azioni">
        {link ? (
          <a className="bottone" href={link} target="_blank" rel="noopener noreferrer">{nomeAvviso}</a>
        ) : (
          <>
            <button type="button" disabled>{nomeAvviso}</button>
            <small>Aggiungi il telefono del cliente</small>
          </>
        )}
        {spedito && (
          <Link
            className="bottone secondario-link"
            to={`/spese?categoria=Spedizioni&descrizione=${encodeURIComponent(`Spedizione ordine n. ${ordine.numero}`)}`}
          >
            Registra il costo della spedizione
          </Link>
        )}
      </div>
      <form onSubmit={(e) => void salva(e)} aria-label="Dati di spedizione dell'ordine">
        <div className="griglia2">
          <div>
            <label htmlFor={idc}>Corriere (facoltativo)</label>
            <input id={idc} value={corriere} onChange={(e) => setCorriere(e.target.value)} />
          </div>
          <div>
            <label htmlFor={idt}>Codice di tracciamento (facoltativo)</label>
            <input id={idt} value={tracking} onChange={(e) => setTracking(e.target.value)} />
          </div>
        </div>
        {errore && <p className="errore" role="alert">{errore}</p>}
        {salvato && <p role="status">Dati salvati. Il messaggio WhatsApp li usa.</p>}
        <p><button type="submit">{spedito ? 'Aggiorna i dati' : 'Segna come spedito'}</button></p>
      </form>
    </div>
  )
}
