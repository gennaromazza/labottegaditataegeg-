import { useState } from 'react'
import { formatEuro } from '../lib/calcoli'
import { ordinaArticoli, prezzoDiVendita, type ColonnaArticoli } from '../lib/magazzino'
import { ETICHETTE_TIPO, type Articolo } from '../lib/tipi'
import { formatQuantitaComoda } from '../lib/unita'
import { ModificaArticolo } from './ModificaArticolo'
import { MovimentoArticolo } from './MovimentoArticolo'
import { RicettaArticolo } from './RicettaArticolo'

const COLONNE: [ColonnaArticoli, string][] = [
  ['nome', 'Nome'],
  ['tipo', 'Tipo'],
  ['giacenza', 'Giacenza'],
  ['prezzo', 'Prezzo'],
]

interface PropsRiga {
  articolo: Articolo
  tutti: Articolo[]
  aperto: boolean
  onApriChiudi: () => void
}

/** Una riga della tabella e, se aperta, sotto le azioni dell'articolo (movimenti, ricetta, modifica). */
function RigaArticolo({ articolo, tutti, aperto, onApriChiudi }: PropsRiga) {
  const pannello = `pannello-${articolo.id}`
  const prezzo = prezzoDiVendita(articolo)
  return (
    <tbody aria-label={`Articolo ${articolo.nome}`}>
      <tr className={articolo.attivo ? undefined : 'spento-riga'}>
        <td>
          {articolo.nome}
          {!articolo.attivo && <> <span className="badge spento">Disattivato</span></>}
        </td>
        <td className="col-tipo">
          <span className={`badge ${articolo.tipo === 'prodotto' ? 'info' : ''}`.trim()}>{ETICHETTE_TIPO[articolo.tipo]}</span>
        </td>
        <td className="col-giacenza">{formatQuantitaComoda(articolo.giacenza, articolo.unita)}</td>
        <td className="col-prezzo">
          {prezzo === undefined ? '—' : `${formatEuro(prezzo)}${articolo.unita === 'pezzi' ? '' : ` al ${articolo.unita}`}`}
        </td>
        <td className="col-azioni">
          <button type="button" className="secondario" aria-expanded={aperto} aria-controls={pannello} onClick={onApriChiudi}>
            <span className="testo-pulsante">{aperto ? 'Chiudi' : 'Gestisci'}</span>
            <span className="freccia" aria-hidden="true">{aperto ? '▲' : '▼'}</span>{' '}
            <span className="solo-lettura">{articolo.nome}</span>
          </button>
        </td>
      </tr>
      {aperto && (
        <tr className="pannello">
          <td colSpan={COLONNE.length + 1} id={pannello}>
            <MovimentoArticolo articolo={articolo} />
            {articolo.tipo === 'prodotto' && <RicettaArticolo prodotto={articolo} tutti={tutti} />}
            <ModificaArticolo articolo={articolo} />
          </td>
        </tr>
      )}
    </tbody>
  )
}

interface Props {
  /** Gli articoli da elencare (già filtrati). */
  articoli: Articolo[]
  /** Tutto il magazzino: serve alle ricette. */
  tutti: Articolo[]
}

/** L'elenco del magazzino come un foglio di calcolo: si ordina toccando le intestazioni. */
export function TabellaArticoli({ articoli, tutti }: Props) {
  // sta qui e non sparisce quando la ricerca non trova nulla: l'ordine scelto resta
  const [ordine, setOrdine] = useState<{ colonna: ColonnaArticoli; crescente: boolean }>({ colonna: 'nome', crescente: true })
  // le righe aperte, con i valori che avevano all'apertura: si ordinano con quelli, così dopo un carico
  // la riga su cui stai lavorando non salta via (va al suo posto quando la chiudi o riordini)
  const [aperti, setAperti] = useState<ReadonlyMap<string, Articolo>>(new Map())
  if (articoli.length === 0) return null

  const attuali = new Map(articoli.map((a) => [a.id, a]))
  const righe = ordinaArticoli(articoli.map((a) => aperti.get(a.id) ?? a), ordine.colonna, ordine.crescente)

  function apriChiudi(articolo: Articolo) {
    const nuovi = new Map(aperti)
    if (!nuovi.delete(articolo.id)) nuovi.set(articolo.id, articolo)
    setAperti(nuovi)
  }

  function ordinaPer(colonna: ColonnaArticoli) {
    setOrdine({ colonna, crescente: ordine.colonna === colonna ? !ordine.crescente : true })
    setAperti(new Map([...aperti].map(([id, vecchio]) => [id, attuali.get(id) ?? vecchio])))
  }

  return (
    <table className="tabella" aria-label="Articoli del magazzino">
      <thead>
        <tr>
          {COLONNE.map(([colonna, etichetta]) => {
            const scelta = ordine.colonna === colonna
            return (
              <th
                key={colonna}
                scope="col"
                className={`col-${colonna}`}
                aria-sort={scelta ? (ordine.crescente ? 'ascending' : 'descending') : undefined}
              >
                <button type="button" onClick={() => ordinaPer(colonna)}>
                  {etichetta}
                  {scelta && <span aria-hidden="true">{ordine.crescente ? ' ▲' : ' ▼'}</span>}
                </button>
              </th>
            )
          })}
          <th scope="col" className="col-azioni">
            <span className="solo-lettura">Azioni</span>
          </th>
        </tr>
      </thead>
      {righe.map(({ id }) => {
        const a = attuali.get(id)!
        return <RigaArticolo key={id} articolo={a} tutti={tutti} aperto={aperti.has(id)} onApriChiudi={() => apriChiudi(a)} />
      })}
    </table>
  )
}
