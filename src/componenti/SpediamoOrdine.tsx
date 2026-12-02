import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { collegaSpedizione, scollegaSpedizione, sincronizzaSpedizione } from '../data/spediamo'
import { oggiISO } from '../data/util'
import { formatData, formatEuro, residuoCent } from '../lib/calcoli'
import { centInEuroTesto } from '../lib/importi'
import {
  dataDa,
  datiDaDettaglio,
  ELENCHI,
  etichettaStato,
  IN_VIAGGIO,
  indirizzoDaCliente,
  mittenteDaRubrica,
  modificabileDallApp,
  nomeCorriere,
  PAGINA_PAGAMENTO,
  parametriSpedizione,
  riassunto,
  riferimentoNostro,
  riferimentoOrdine,
  STATI_FINALI,
  stessaSpedizione,
  type DatiSpedizione,
  type EventoSpediamo,
  type ImpostazioniApi,
  type Mittente,
  type SpedizioneApi,
} from '../lib/spediamo'
import { ErroreSpediamo, type ClientSpediamo } from '../lib/spediamoApi'
import { eBanco } from '../lib/stati'
import type { Ordine, Spedizione, SpedizioneSpediamo } from '../lib/tipi'
import { ModuloSpedizione } from './ModuloSpedizione'
import { TracciamentoSpediamo } from './TracciamentoSpediamo'
import { messaggio, scaricaFile, useSpediamo } from './useSpediamo'

interface Props {
  ordine: Ordine
  indirizzo?: Spedizione
}

interface Modulo {
  dati: DatiSpedizione
  mittenti: Mittente[]
  conto: ImpostazioniApi
  modificaDi?: string // id della bozza che si sta modificando
}

/** Se l'identificativo non risponde (per esempio dopo il pagamento), la spedizione si ritrova dal riferimento. */
async function cercaPerRiferimento(client: ClientSpediamo, riferimento: string): Promise<SpedizioneApi | undefined> {
  let guasto: unknown
  for (const { chiave } of ELENCHI) {
    try {
      const trovata = (await client.elenco(chiave)).find((s) => s.referenceNumber === riferimento)
      if (trovata) return trovata
    } catch (e) {
      guasto = e // gli altri elenchi si guardano lo stesso
    }
  }
  // non trovata, ma non si è potuto guardare dappertutto: non si può dire che è sparita
  if (guasto) throw guasto
  return undefined
}

/** La spedizione di un ordine con Spediamo.it: crearla, pagarla, seguirla, stampare l'etichetta. */
export function SpediamoOrdine({ ordine, indirizzo }: Props) {
  const { config, client } = useSpediamo()
  const collegata = ordine.spediamo
  const [modulo, setModulo] = useState<Modulo | null>(null)
  const [eventi, setEventi] = useState<EventoSpediamo[] | null>(null)
  const [sparita, setSparita] = useState(false)
  const [errore, setErrore] = useState('')
  const [occupato, setOccupato] = useState(false)
  const inCorso = useRef(false) // un secondo tocco mentre il primo è in corso non deve partire

  // l'ultima versione nota, per confrontare senza far ripartire gli effetti a ogni modifica
  const nota = useRef(collegata)
  useEffect(() => {
    nota.current = collegata
  }, [collegata])

  async function esegui(azione: () => Promise<void>) {
    if (inCorso.current) return
    inCorso.current = true
    setOccupato(true)
    setErrore('')
    try {
      await azione()
    } catch (e) {
      setErrore(messaggio(e))
    } finally {
      inCorso.current = false
      setOccupato(false)
    }
  }

  const idCollegata = collegata?.id
  const aggiorna = useCallback(async () => {
    const prima = nota.current
    if (!client || !prima) return
    try {
      let attuale: SpedizioneApi
      try {
        attuale = await client.leggi(prima.id)
      } catch (e) {
        if (!(e instanceof ErroreSpediamo && e.tipo === 'non-trovata')) throw e
        const ritrovata = riferimentoNostro(prima.riferimento) ? await cercaPerRiferimento(client, prima.riferimento!) : undefined
        if (!ritrovata) {
          setSparita(true)
          return
        }
        attuale = await client.leggi(ritrovata.id).catch(() => ritrovata)
      }
      setSparita(false)
      setErrore('')
      setEventi(attuale.tracking ?? [])
      const nuova = riassunto(attuale, oggiISO())
      // gli elenchi e il dettaglio non hanno sempre gli stessi campi: non si perde quello che si sapeva
      const unita: SpedizioneSpediamo = { ...(prima.id === nuova.id ? prima : {}), ...nuova }
      // il dettaglio dice se il punto è stato tolto (per esempio sul sito): allora non si tiene quello di prima
      if (!nuova.alPunto && attuale.senderServicePointId !== undefined) delete unita.alPunto
      if (!stessaSpedizione(prima, unita)) await sincronizzaSpedizione(ordine.id, prima.id, unita)
    } catch (e) {
      setErrore(messaggio(e))
    }
  }, [client, ordine.id])

  // all'apertura, e quando si torna sull'app (per esempio dopo aver pagato sul sito)
  useEffect(() => {
    if (!idCollegata || !client) return
    if (nota.current && STATI_FINALI.includes(nota.current.stato)) return
    void aggiorna()
    const alRitorno = () => document.visibilityState === 'visible' && void aggiorna()
    document.addEventListener('visibilitychange', alRitorno)
    return () => document.removeEventListener('visibilitychange', alRitorno)
  }, [idCollegata, client, aggiorna])

  function apriModulo(modificaDi?: string) {
    void esegui(async () => {
      const [conto, rubrica] = await Promise.all([client!.impostazioni(), client!.mittenti()])
      const mittenti = rubrica.map(mittenteDaRubrica)
      if (modificaDi) {
        const attuale = await client!.leggi(modificaDi)
        if (!modificabileDallApp(attuale)) {
          throw new ErroreSpediamo(
            'dati',
            'Questa bozza ha opzioni che l\'app non gestisce (estero, buste, valigie, pallet, consegna in un punto o un punto di ritiro preciso): modificala su spediamo.it.',
          )
        }
        const dati = datiDaDettaglio(attuale)
        return setModulo({ dati, mittenti, conto, modificaDi })
      }
      const mittente =
        mittenti.find((m) => m.id === config?.mittenteId) ?? mittenti.find((m) => m.id === conto.preferredSenderId) ?? mittenti[0]
      if (!mittente) throw new ErroreSpediamo('dati', 'Nella rubrica di Spediamo non c\'è un indirizzo mittente: aggiungilo su spediamo.it.')
      const collo = config?.collo ?? { peso: '', lunghezza: '', larghezza: '', altezza: '' }
      setModulo({
        mittenti,
        conto,
        dati: {
          mittente,
          destinatario: indirizzoDaCliente(ordine, indirizzo),
          colli: [{ quantita: '1', ...collo }],
          dataRitiro: dataDa(conto.pickupDate) ?? oggiISO(),
          orarioRitiro: 'MORNING',
          note: '',
          contrassegno: '',
          assicurazione: '',
          sabato: false,
          riferimento: riferimentoOrdine(ordine.numero),
          alPunto: false,
        },
      })
    })
  }

  function invia(dati: DatiSpedizione) {
    const m = modulo!
    void esegui(async () => {
      const parametri = parametriSpedizione(dati, { iban: m.conto.iban, intestatario: m.conto.bankAccountHolder })
      if (m.modificaDi) {
        const modificata = await client!.modifica(m.modificaDi, parametri)
        await sincronizzaSpedizione(ordine.id, m.modificaDi, riassunto(modificata, oggiISO()))
        setModulo(null)
        return
      }
      const creata = await client!.crea(parametri)
      try {
        await collegaSpedizione(ordine.id, riassunto(creata, oggiISO()))
      } catch (e) {
        // non si lasciano bozze orfane su Spediamo
        try {
          await client!.elimina(creata.id)
        } catch {
          throw new ErroreSpediamo('rete', 'La bozza è stata creata ma non sono riuscito a legarla all\'ordine: la trovi in «Spediamo» tra le spedizioni «Da pagare».')
        }
        throw e
      }
      setModulo(null)
    })
  }

  function eliminaBozza() {
    const s = collegata!
    if (!window.confirm('Eliminare la bozza di spedizione su Spediamo? Non è ancora pagata.')) return
    void esegui(async () => {
      try {
        await client!.elimina(s.id)
      } catch (e) {
        if (!(e instanceof ErroreSpediamo && e.tipo === 'non-trovata')) throw e
      }
      await scollegaSpedizione(ordine.id, s.id)
    })
  }

  function scollega() {
    if (!window.confirm('Scollegare la spedizione da questo ordine? Su Spediamo resta com\'è.')) return
    void esegui(() => scollegaSpedizione(ordine.id, collegata!.id))
  }

  function etichetta() {
    void esegui(async () => scaricaFile(await client!.etichetta(collegata!.id), `etichetta-ordine-${ordine.numero}.pdf`))
  }

  if (config === undefined) return null
  if (!client) {
    return (
      <p className="nota">
        <Link to="/spediamo">Collega Spediamo.it</Link> per creare le spedizioni direttamente da qui.
      </p>
    )
  }

  const avviso = errore && <p className="errore" role="alert">{errore}</p>

  if (modulo) {
    return (
      <div>
        {avviso}
        <ModuloSpedizione
          iniziale={modulo.dati}
          mittenti={modulo.mittenti}
          // se l'API non dice niente si propone lo stesso: in caso Spediamo risponde con il motivo
          puntiPoste={modulo.conto.pickupPointsEnabled !== false}
          residuoCent={residuoCent(ordine)}
          invio={modulo.modificaDi ? 'Salva le modifiche' : 'Crea la bozza e vedi il prezzo'}
          occupato={occupato}
          onInvia={invia}
          onAnnulla={() => {
            setErrore('')
            setModulo(null)
          }}
        />
      </div>
    )
  }

  if (!collegata) {
    if (eBanco(ordine) || ordine.stato === 'annullato' || ordine.stato === 'consegnato') return null
    return (
      <div>
        {avviso}
        <p><button type="button" disabled={occupato} onClick={() => apriModulo()}>Crea spedizione con Spediamo</button></p>
      </div>
    )
  }

  const bozza = collegata.stato === 'DRAFT'
  const spesa = new URLSearchParams({ categoria: 'Spedizioni' }).toString()
  const descrizione = encodeURIComponent(`Spedizione ordine n. ${ordine.numero}`)

  return (
    <div className="scheda" aria-label="Spedizione Spediamo" role="group">
      <div className="riga">
        <strong>Spediamo.it{collegata.corriere ? ` · ${nomeCorriere(collegata.corriere)}` : ''}</strong>
        <span className="badge">{etichettaStato(collegata.stato)}</span>
      </div>
      {collegata.totaleCent !== undefined && <p>Prezzo della spedizione: <strong>{formatEuro(collegata.totaleCent)}</strong></p>}
      {collegata.tracking && <p>Codice di tracciamento: <strong>{collegata.tracking}</strong></p>}
      {ordine.stato === 'annullato' && (
        <p className="avviso" role="status">L&apos;ordine è annullato ma c&apos;è questa spedizione: {bozza ? 'elimina la bozza.' : 'chiedi l\'annullamento su spediamo.it.'}</p>
      )}
      {eBanco(ordine) && (
        <p className="avviso" role="status">Questo ordine ora si consegna a mano, ma c&apos;è questa spedizione: {bozza ? 'elimina la bozza.' : 'chiedi l\'annullamento su spediamo.it o scollegala.'}</p>
      )}
      {!eBanco(ordine) && ordine.stato === 'pronto' && IN_VIAGGIO.includes(collegata.stato) && (
        <p className="avviso" role="status">Il corriere ha il pacco: segna l&apos;ordine come spedito e avvisa il cliente.</p>
      )}
      {ordine.stato === 'spedito' && collegata.stato === 'DELIVERED' && (
        <p className="avviso" role="status">Il corriere l&apos;ha consegnato: puoi segnare l&apos;ordine come consegnato.</p>
      )}
      {collegata.alPunto && !bozza && !IN_VIAGGIO.includes(collegata.stato) && !STATI_FINALI.includes(collegata.stato) && (
        <p className="avviso" role="status">Stampa l&apos;etichetta, attaccala al pacco e porta il pacco in un Ufficio Postale o Punto Poste.</p>
      )}
      {sparita && (
        <p className="avviso" role="status">Su Spediamo questa spedizione non c&apos;è più (forse è stata eliminata dal sito).</p>
      )}
      {avviso}
      {bozza && !sparita && <p className="nota">Il pagamento si fa su spediamo.it; l&apos;etichetta e il codice compaiono qui subito dopo.</p>}
      {bozza && !sparita && collegata.alPunto && <p className="nota">Il pacco lo portate voi in un Ufficio Postale o Punto Poste.</p>}
      <div className="azioni">
        {sparita ? (
          <button type="button" disabled={occupato} onClick={() => void esegui(() => scollegaSpedizione(ordine.id, collegata.id))}>
            Scollega dall&apos;ordine
          </button>
        ) : (
          <>
            {bozza && (
              <>
                <a className="bottone" href={PAGINA_PAGAMENTO} target="_blank" rel="noopener noreferrer">Paga su Spediamo.it</a>
                <button type="button" className="secondario" disabled={occupato} onClick={() => apriModulo(collegata.id)}>Modifica</button>
                <button type="button" className="secondario" disabled={occupato} onClick={eliminaBozza}>Elimina bozza</button>
              </>
            )}
            {collegata.etichetta && <button type="button" disabled={occupato} onClick={etichetta}>Scarica etichetta (PDF)</button>}
            <button type="button" className="secondario" disabled={occupato} onClick={() => void esegui(aggiorna)}>Aggiorna</button>
            <button type="button" className="secondario" disabled={occupato} onClick={scollega}>Scollega dall&apos;ordine</button>
          </>
        )}
        {!bozza && collegata.totaleCent !== undefined && (
          <Link
            className="bottone secondario-link"
            to={`/spese?${spesa}&descrizione=${descrizione}&importo=${encodeURIComponent(centInEuroTesto(collegata.totaleCent))}`}
          >
            Registra il costo di questa spedizione
          </Link>
        )}
      </div>
      {!bozza && eventi && <TracciamentoSpediamo eventi={eventi} />}
      <p className="nota">Aggiornata il {formatData(collegata.aggiornataIl)}</p>
    </div>
  )
}
