import { useId, useState, type FormEvent } from 'react'
import { formatEuro } from '../lib/calcoli'
import { centInEuroTesto } from '../lib/importi'
import { LIMITI, LIMITI_PUNTO, validaDati, type Collo, type DatiSpedizione, type Indirizzo, type Mittente } from '../lib/spediamo'

interface Props {
  iniziale: DatiSpedizione
  mittenti: Mittente[]
  /** L'account può portare i pacchi in un punto Poste: si propone la scelta. */
  puntiPoste: boolean
  /** Quanto resta da pagare: proposto come contrassegno. */
  residuoCent: number
  invio: string // testo del pulsante
  occupato: boolean
  onInvia: (d: DatiSpedizione) => void
  onAnnulla: () => void
}

const COLLO_VUOTO: Collo = { quantita: '1', peso: '', lunghezza: '', larghezza: '', altezza: '' }

/** Il modulo di una spedizione: serve sia per crearla sia per modificare una bozza. */
export function ModuloSpedizione({ iniziale, mittenti, puntiPoste, residuoCent, invio, occupato, onInvia, onAnnulla }: Props) {
  const [d, setD] = useState(iniziale)
  const [errori, setErrori] = useState<string[]>([])
  const id = useId()

  const metti = (patch: Partial<DatiSpedizione>) => setD((v) => ({ ...v, ...patch }))
  const mettiDestinatario = (campo: keyof Indirizzo, valore: string) => setD((v) => ({ ...v, destinatario: { ...v.destinatario, [campo]: valore } }))
  const mettiCollo = (i: number, campo: keyof Collo, valore: string) =>
    setD((v) => ({ ...v, colli: v.colli.map((c, n) => (n === i ? { ...c, [campo]: valore } : c)) }))

  function invia(e: FormEvent) {
    e.preventDefault()
    const problemi = validaDati(d)
    setErrori(problemi)
    if (problemi.length === 0) onInvia(d)
  }

  const campo = (nome: keyof Indirizzo, etichetta: string, max?: number, altro: { inputMode?: 'numeric' | 'tel' | 'email' } = {}) => (
    <div>
      <label htmlFor={`${id}-${nome}`}>{etichetta}</label>
      <input
        id={`${id}-${nome}`}
        maxLength={max}
        value={d.destinatario[nome]}
        onChange={(e) => mettiDestinatario(nome, e.target.value)}
        {...altro}
      />
    </div>
  )

  const misura = (i: number, nome: keyof Collo, etichetta: string) => (
    <div>
      <label htmlFor={`${id}-c${i}-${nome}`}>{etichetta}</label>
      <input
        id={`${id}-c${i}-${nome}`}
        inputMode={nome === 'peso' ? 'decimal' : 'numeric'}
        value={d.colli[i][nome]}
        onChange={(e) => mettiCollo(i, nome, e.target.value)}
      />
    </div>
  )

  return (
    <form className="scheda" onSubmit={invia} aria-label="Spedizione con Spediamo" noValidate>
      <h3>Da dove parte</h3>
      <label htmlFor={`${id}-mitt`}>Mittente (dalla rubrica di Spediamo)</label>
      <select
        id={`${id}-mitt`}
        value={d.mittente.id}
        onChange={(e) => {
          const scelto = mittenti.find((m) => m.id === Number(e.target.value))
          if (scelto) metti({ mittente: scelto })
        }}
      >
        {!mittenti.some((m) => m.id === d.mittente.id) && <option value={d.mittente.id}>{d.mittente.nome || 'Scegli il mittente'}</option>}
        {mittenti.map((m) => <option key={m.id} value={m.id}>{m.nome} · {m.indirizzo}, {m.citta}</option>)}
      </select>
      <label htmlFor={`${id}-ref`}>Referente del mittente</label>
      <input
        id={`${id}-ref`}
        maxLength={LIMITI.referente}
        value={d.mittente.referente}
        onChange={(e) => metti({ mittente: { ...d.mittente, referente: e.target.value } })}
      />
      {/* una bozza già "al punto" mostra la scelta anche se l'account non lo dice, per poterla togliere */}
      {(puntiPoste || d.alPunto) && (
        <fieldset>
          <legend>Chi porta il pacco al corriere</legend>
          <label>
            <input type="radio" name={`${id}-punto`} checked={!d.alPunto} onChange={() => metti({ alPunto: false })} /> Il corriere passa a ritirarlo
          </label>
          <label>
            <input type="radio" name={`${id}-punto`} checked={d.alPunto} onChange={() => metti({ alPunto: true })} /> Lo portiamo noi in un Ufficio
            Postale o Punto Poste (costa meno)
          </label>
          {d.alPunto && (
            <p className="nota">
              Va bene un Ufficio Postale o un Punto Poste qualsiasi. Un solo collo, al massimo {LIMITI_PUNTO.peso} kg, ogni lato fino a{' '}
              {LIMITI_PUNTO.lato} cm e lunghezza + larghezza + altezza fino a {LIMITI_PUNTO.sommaLati} cm. Nei Punti Poste (bar, tabaccherie,
              locker) al massimo 15 kg e 36 × 37 × 56 cm.
            </p>
          )}
        </fieldset>
      )}

      <h3>Dove arriva</h3>
      {campo('nome', 'Nome del destinatario', LIMITI.nome)}
      {campo('indirizzo', 'Indirizzo e numero civico', LIMITI.indirizzo)}
      <div className="griglia2">
        {campo('cap', 'CAP', 5, { inputMode: 'numeric' })}
        {campo('provincia', 'Provincia (2 lettere)', 2)}
      </div>
      {campo('citta', 'Città', LIMITI.citta)}
      <div className="griglia2">
        {campo('telefono', 'Telefono', 20, { inputMode: 'tel' })}
        {campo('email', 'Email (facoltativa)', 50, { inputMode: 'email' })}
      </div>
      {campo('referente', 'Referente (facoltativo)', LIMITI.referente)}

      <h3>Il pacco</h3>
      {d.colli.map((_, i) => (
        <fieldset key={i}>
          <legend>Collo {i + 1}</legend>
          <div className="griglia2">
            {misura(i, 'peso', 'Peso (kg)')}
            {misura(i, 'quantita', 'Quanti uguali')}
          </div>
          <div className="griglia2">
            {misura(i, 'lunghezza', 'Lunghezza (cm)')}
            {misura(i, 'larghezza', 'Larghezza (cm)')}
          </div>
          {misura(i, 'altezza', 'Altezza (cm)')}
          {d.colli.length > 1 && (
            <p>
              <button type="button" className="secondario" onClick={() => metti({ colli: d.colli.filter((__, n) => n !== i) })}>
                Togli il collo {i + 1}
              </button>
            </p>
          )}
        </fieldset>
      ))}
      <p><button type="button" className="secondario" onClick={() => metti({ colli: [...d.colli, { ...COLLO_VUOTO }] })}>+ Aggiungi un collo</button></p>

      <h3>{d.alPunto ? 'Servizi' : 'Ritiro e servizi'}</h3>
      {!d.alPunto && (
        <div className="griglia2">
          <div>
            <label htmlFor={`${id}-data`}>Data del ritiro</label>
            <input id={`${id}-data`} type="date" value={d.dataRitiro} onChange={(e) => metti({ dataRitiro: e.target.value })} />
          </div>
          <div>
            <label htmlFor={`${id}-ora`}>Quando</label>
            <select id={`${id}-ora`} value={d.orarioRitiro} onChange={(e) => metti({ orarioRitiro: e.target.value as DatiSpedizione['orarioRitiro'] })}>
              <option value="MORNING">Mattina</option>
              <option value="AFTERNOON">Pomeriggio</option>
            </select>
          </div>
        </div>
      )}
      <label htmlFor={`${id}-note`}>Note per il corriere (facoltative)</label>
      <input id={`${id}-note`} maxLength={LIMITI.note} value={d.note} onChange={(e) => metti({ note: e.target.value })} />
      <div className="griglia2">
        <div>
          <label htmlFor={`${id}-cod`}>Contrassegno (€)</label>
          <input id={`${id}-cod`} inputMode="decimal" value={d.contrassegno} onChange={(e) => metti({ contrassegno: e.target.value })} />
        </div>
        <div>
          <label htmlFor={`${id}-ass`}>Valore da assicurare (€)</label>
          <input id={`${id}-ass`} inputMode="decimal" value={d.assicurazione} onChange={(e) => metti({ assicurazione: e.target.value })} />
        </div>
      </div>
      <p className="nota">Contrassegno: il cliente paga al corriere. Lascia vuoto se non serve.</p>
      {residuoCent > 0 && (
        <p>
          <button type="button" className="secondario" onClick={() => metti({ contrassegno: centInEuroTesto(residuoCent) })}>
            Contrassegno di quanto resta da pagare ({formatEuro(residuoCent)})
          </button>
        </p>
      )}
      <label>
        <input type="checkbox" checked={d.sabato} onChange={(e) => metti({ sabato: e.target.checked })} /> Consegna di sabato
      </label>

      {errori.length > 0 && (
        <div className="errore" role="alert">
          {errori.map((e) => <div key={e}>{e}</div>)}
        </div>
      )}
      <div className="azioni">
        <button type="submit" disabled={occupato}>{occupato ? 'Attendi…' : invio}</button>
        <button type="button" className="secondario" onClick={onAnnulla}>Annulla</button>
      </div>
    </form>
  )
}
