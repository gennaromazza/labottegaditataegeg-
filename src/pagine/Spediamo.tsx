import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Briciole } from '../componenti/Briciole'
import { MostraAltri, usePaginazione } from '../componenti/Paginazione'
import { Sezione } from '../componenti/Sezione'
import { TracciamentoSpediamo } from '../componenti/TracciamentoSpediamo'
import { messaggio, scaricaFile, useSpediamo } from '../componenti/useSpediamo'
import { ascoltaOrdini } from '../data/ordini'
import { collegaSpedizione, salvaConfigSpediamo, scollegaSpedizione, sincronizzaSpedizione, type ConfigSpediamo } from '../data/spediamo'
import { oggiISO } from '../data/util'
import { formatEuro } from '../lib/calcoli'
import {
  centDa,
  ELENCHI,
  etichettaStato,
  mittenteDaRubrica,
  nomeCorriere,
  PAGINA_PAGAMENTO,
  riassunto,
  riferimentoNostro,
  stessaSpedizione,
  type Elenco,
  type EventoSpediamo,
  type Mittente,
  type SpedizioneApi,
} from '../lib/spediamo'
import { creaClientSpediamo, ErroreSpediamo, type ClientSpediamo } from '../lib/spediamoApi'
import { eBanco } from '../lib/stati'
import type { Ordine, SpedizioneSpediamo } from '../lib/tipi'

/** Il campo della chiave: si salva solo se Spediamo la accetta; quella salvata non si mostra più. */
function ModuloChiave() {
  const [chiave, setChiave] = useState('')
  const [errore, setErrore] = useState('')
  const [occupato, setOccupato] = useState(false)

  async function salva(e: FormEvent) {
    e.preventDefault()
    const pulita = chiave.trim()
    if (!pulita) return setErrore('Incolla la chiave API.')
    setOccupato(true)
    setErrore('')
    try {
      await creaClientSpediamo(pulita).elenco('draft')
      await salvaConfigSpediamo({ apiKey: pulita })
      setChiave('')
    } catch (err) {
      setErrore(messaggio(err))
    } finally {
      setOccupato(false)
    }
  }

  return (
    <form className="scheda" onSubmit={(e) => void salva(e)} aria-label="Collegamento a Spediamo">
      <p>
        La chiave si crea su spediamo.it, in <strong>Impostazioni → API key</strong>. Si incolla qui una volta sola e vale per tutti
        gli account dell&apos;app.
      </p>
      <label htmlFor="sd-chiave">Chiave API di Spediamo</label>
      <input id="sd-chiave" type="password" autoComplete="off" value={chiave} onChange={(e) => setChiave(e.target.value)} />
      {errore && <p className="errore" role="alert">{errore}</p>}
      <p><button type="submit" disabled={occupato}>{occupato ? 'Controllo…' : 'Salva e prova'}</button></p>
    </form>
  )
}

function Preferenze({ config, client }: { config: ConfigSpediamo; client: ClientSpediamo }) {
  const [mittenti, setMittenti] = useState<Mittente[]>([])
  const [mittenteId, setMittenteId] = useState(config.mittenteId ?? 0)
  const [collo, setCollo] = useState(config.collo ?? { peso: '', lunghezza: '', larghezza: '', altezza: '' })
  const [errore, setErrore] = useState('')
  const [fatto, setFatto] = useState('')

  useEffect(() => {
    let vivo = true
    client
      .mittenti()
      .then((r) => vivo && setMittenti(r.map(mittenteDaRubrica)))
      .catch((e) => vivo && setErrore(messaggio(e)))
    return () => {
      vivo = false
    }
  }, [client])

  async function salva(e: FormEvent) {
    e.preventDefault()
    setFatto('')
    setErrore('')
    try {
      await salvaConfigSpediamo({ mittenteId, collo })
      setFatto('Preferenze salvate')
    } catch (err) {
      setErrore(messaggio(err))
    }
  }

  const misura = (nome: keyof typeof collo, etichetta: string) => (
    <div>
      <label htmlFor={`sd-${nome}`}>{etichetta}</label>
      <input id={`sd-${nome}`} inputMode="decimal" value={collo[nome]} onChange={(e) => setCollo({ ...collo, [nome]: e.target.value })} />
    </div>
  )

  function scollega() {
    if (!window.confirm('Scollegare Spediamo? La chiave viene tolta dall\'app; le spedizioni restano su spediamo.it.')) return
    void salvaConfigSpediamo({ apiKey: '' }).catch((e) => setErrore(messaggio(e)))
  }

  return (
    <form className="scheda" onSubmit={(e) => void salva(e)} aria-label="Preferenze di spedizione">
      <label htmlFor="sd-mitt">Mittente abituale</label>
      <select id="sd-mitt" value={mittenteId} onChange={(e) => setMittenteId(Number(e.target.value))}>
        <option value={0}>Quello preferito su Spediamo</option>
        {mittenti.map((m) => <option key={m.id} value={m.id}>{m.nome} · {m.indirizzo}, {m.citta}</option>)}
      </select>
      <p className="nota">Il pacco che usate di più: lo troverete già scritto nel modulo.</p>
      <div className="griglia2">
        {misura('peso', 'Peso (kg)')}
        {misura('lunghezza', 'Lunghezza (cm)')}
        {misura('larghezza', 'Larghezza (cm)')}
        {misura('altezza', 'Altezza (cm)')}
      </div>
      {errore && <p className="errore" role="alert">{errore}</p>}
      {fatto && <p role="status">{fatto}</p>}
      <div className="azioni">
        <button type="submit">Salva le preferenze</button>
        <button type="button" className="secondario" onClick={scollega}>Scollega Spediamo</button>
      </div>
    </form>
  )
}

const ordineDi = (s: SpedizioneApi, ordini: Ordine[]) =>
  ordini.find((o) => o.spediamo?.id === s.id) ??
  (riferimentoNostro(s.referenceNumber) ? ordini.find((o) => o.spediamo?.riferimento === s.referenceNumber) : undefined)

/** Quello che l'elenco sa in più di ciò che è salvato nell'ordine; null se non c'è niente di nuovo. */
function novita(o: Ordine, s: SpedizioneApi): SpedizioneSpediamo | null {
  const prima = o.spediamo!
  const dopo: SpedizioneSpediamo = { ...prima, ...riassunto(s, oggiISO()) }
  return stessaSpedizione(prima, dopo) ? null : dopo
}

function Scheda({
  s,
  ordine,
  liberi,
  client,
  onCambiata,
}: {
  s: SpedizioneApi
  ordine?: Ordine
  liberi: Ordine[]
  client: ClientSpediamo
  onCambiata: () => void
}) {
  const [eventi, setEventi] = useState<EventoSpediamo[] | null>(null)
  const [errore, setErrore] = useState('')
  const [occupato, setOccupato] = useState(false)
  const bozza = s.status === 'DRAFT'
  const totale = centDa(s.totalPrice)

  async function esegui(azione: () => Promise<void>) {
    setOccupato(true)
    setErrore('')
    try {
      await azione()
    } catch (e) {
      setErrore(messaggio(e))
    } finally {
      setOccupato(false)
    }
  }

  function elimina() {
    if (!window.confirm(`Eliminare la bozza per ${s.recipientName ?? 'questo destinatario'}? Non è ancora pagata.`)) return
    void esegui(async () => {
      try {
        await client.elimina(s.id)
      } catch (e) {
        if (!(e instanceof ErroreSpediamo && e.tipo === 'non-trovata')) throw e
      }
      if (ordine?.spediamo) await scollegaSpedizione(ordine.id, ordine.spediamo.id)
      onCambiata()
    })
  }

  function collega(ordineId: string) {
    if (!ordineId) return
    void esegui(async () => {
      const dati = riassunto(s, oggiISO())
      await collegaSpedizione(ordineId, dati)
      await sincronizzaSpedizione(ordineId, s.id, dati) // copia corriere e codice nell'ordine
    })
  }

  return (
    <article className="scheda" aria-label={`Spedizione per ${s.recipientName ?? 'destinatario sconosciuto'}`}>
      <div className="riga">
        <strong>{s.recipientName}{s.recipientTown ? ` · ${s.recipientTown}` : ''}</strong>
        <span className="badge">{etichettaStato(s.status)}</span>
      </div>
      <div className="riga">
        <span>{s.courier ? nomeCorriere(s.courier) : ''}{s.trackingNumber ? ` · ${s.trackingNumber}` : ''}</span>
        <strong>{totale !== undefined ? formatEuro(totale) : ''}</strong>
      </div>
      {ordine ? (
        <p><Link to={`/ordini/${ordine.id}`}>Ordine n. {ordine.numero}</Link></p>
      ) : (
        liberi.length > 0 && (
          <>
            <label htmlFor={`sd-ord-${s.id}`}>Collega a un ordine</label>
            <select id={`sd-ord-${s.id}`} value="" disabled={occupato} onChange={(e) => collega(e.target.value)}>
              <option value="">Nessun ordine</option>
              {liberi.map((o) => <option key={o.id} value={o.id}>n. {o.numero} · {o.clienteNome}</option>)}
            </select>
          </>
        )
      )}
      {errore && <p className="errore" role="alert">{errore}</p>}
      <div className="azioni">
        {bozza ? (
          <>
            <a className="bottone" href={PAGINA_PAGAMENTO} target="_blank" rel="noopener noreferrer">Paga su Spediamo.it</a>
            <button type="button" className="secondario" disabled={occupato} onClick={elimina}>Elimina bozza</button>
          </>
        ) : (
          <>
            {s.waybillAvailable && (
              <button
                type="button"
                disabled={occupato}
                onClick={() => void esegui(async () => scaricaFile(await client.etichetta(s.id), `etichetta-${ordine ? `ordine-${ordine.numero}` : (s.trackingNumber ?? 'spedizione')}.pdf`))}
              >
                Scarica etichetta (PDF)
              </button>
            )}
            <button
              type="button"
              className="secondario"
              disabled={occupato}
              onClick={() => (eventi ? setEventi(null) : void esegui(async () => setEventi((await client.leggi(s.id)).tracking ?? [])))}
            >
              Tracciamento
            </button>
          </>
        )}
      </div>
      {eventi && <TracciamentoSpediamo eventi={eventi} />}
    </article>
  )
}

function Elenchi({ client, ordini }: { client: ClientSpediamo; ordini: Ordine[] }) {
  const [quale, setQuale] = useState<Elenco>('draft')
  const [giro, setGiro] = useState(0)
  const [letto, setLetto] = useState<{ di: string; righe: SpedizioneApi[] } | null>(null)
  const [guasto, setGuasto] = useState<{ di: string; testo: string } | null>(null)
  const chiesto = `${quale}:${giro}`
  const errore = guasto?.di === chiesto ? guasto.testo : ''

  useEffect(() => {
    let vivo = true // una risposta in ritardo non deve coprire l'elenco scelto dopo
    client
      .elenco(quale)
      .then((righe) => vivo && setLetto({ di: chiesto, righe }))
      .catch((e) => vivo && setGuasto({ di: chiesto, testo: messaggio(e) }))
    return () => {
      vivo = false
    }
  }, [client, quale, chiesto])

  const righe = letto?.di === chiesto ? letto.righe : null

  // gli ordini collegati si aggiornano con quello che si è appena letto, una volta per lettura:
  // dopo, l'elenco invecchia e non deve riscrivere uno stato più vecchio di quello nell'ordine
  const portato = useRef('')
  useEffect(() => {
    if (!righe || ordini.length === 0 || portato.current === chiesto) return
    portato.current = chiesto
    for (const s of righe) {
      const o = ordineDi(s, ordini)
      const dati = o ? novita(o, s) : null
      if (o && dati) void sincronizzaSpedizione(o.id, o.spediamo!.id, dati).catch(() => {})
    }
  }, [righe, ordini, chiesto])

  const { visibili, resto, mostraAltri } = usePaginazione(righe ?? [], 20, chiesto)
  const ricarica = useCallback(() => setGiro((g) => g + 1), [])
  const liberi = ordini.filter((o) => !o.spediamo && !eBanco(o) && o.stato !== 'annullato' && o.stato !== 'in attesa acconto').slice(0, 50)

  return (
    <section>
      <div className="linguette" role="group" aria-label="Quali spedizioni">
        {ELENCHI.map((e) => (
          <button key={e.chiave} type="button" aria-pressed={quale === e.chiave} onClick={() => setQuale(e.chiave)}>{e.nome}</button>
        ))}
      </div>
      <p><button type="button" className="secondario" onClick={ricarica}>Aggiorna l&apos;elenco</button></p>
      {errore && <p className="errore" role="alert">{errore}</p>}
      {!righe && !errore && <p role="status">Leggo da Spediamo…</p>}
      {righe && !errore && righe.length === 0 && <p>Nessuna spedizione in questo elenco.</p>}
      {!errore && visibili.map((s) => <Scheda key={s.id} s={s} ordine={ordineDi(s, ordini)} liberi={liberi} client={client} onCambiata={ricarica} />)}
      {!errore && <MostraAltri resto={resto} passo={20} onClick={mostraAltri} />}
    </section>
  )
}

export default function Spediamo() {
  const { config, client } = useSpediamo()
  const [ordini, setOrdini] = useState<Ordine[]>([])
  useEffect(() => ascoltaOrdini(setOrdini), [])

  return (
    <main className="pagina">
      <Briciole voci={[{ testo: 'Spedizioni', a: '/spedizioni' }, { testo: 'Spediamo.it' }]} />
      <h1>Spediamo.it</h1>
      {config === undefined ? (
        <p>Caricamento…</p>
      ) : !client ? (
        <ModuloChiave />
      ) : (
        <>
          <p className="nota">
            Qui ci sono tutte le spedizioni del vostro account. Per crearne una, apri l&apos;ordine pronto. Il pagamento si fa su spediamo.it.
          </p>
          <Elenchi client={client} ordini={ordini} />
          <Sezione titolo="Impostazioni di Spediamo">
            <Preferenze config={config} client={client} />
          </Sezione>
        </>
      )}
    </main>
  )
}
