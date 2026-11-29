import { normalizza } from './testo'
import { ETICHETTE_MOVIMENTO, ETICHETTE_TIPO, type Articolo, type IngredienteRicetta, type Movimento, type TipoArticolo, type TipoMovimento } from './tipi'
import { DIMENSIONE, formatQuantita, formatQuantitaComoda, UNITA, type Famiglia, type Unita } from './unita'

/** La ricetta salvata: si tengono solo gli ingredienti validi (id e quantità intera positiva). */
function leggiRicetta(v: unknown): IngredienteRicetta[] | undefined {
  if (!Array.isArray(v)) return undefined
  const ok = v
    .filter((x): x is { articoloId: string; quantita: number } => !!x && typeof x.articoloId === 'string' && Number.isInteger(x.quantita) && x.quantita > 0)
    .map((x) => ({ articoloId: x.articoloId, quantita: x.quantita }))
  return ok.length > 0 ? ok : undefined
}

/** Gli articoli creati quando c'era solo il listino non hanno tipo, unità e giacenza: si leggono come Prodotti in pezzi, giacenza 0. */
export function daArticolo(id: string, d: Record<string, unknown>): Articolo {
  const ricetta = leggiRicetta(d.ricetta)
  return {
    id,
    nome: String(d.nome ?? ''),
    tipo: d.tipo === 'materiale' ? 'materiale' : 'prodotto',
    unita: UNITA.includes(d.unita as Unita) ? (d.unita as Unita) : 'pezzi',
    giacenza: Number.isInteger(d.giacenza) && (d.giacenza as number) >= 0 ? (d.giacenza as number) : 0,
    ...(typeof d.prezzoCent === 'number' ? { prezzoCent: d.prezzoCent } : {}),
    attivo: d.attivo !== false,
    ...(typeof d.note === 'string' && d.note ? { note: d.note } : {}),
    ...(ricetta ? { ricetta } : {}),
  }
}

export type EsitoMovimento = { ok: true; nuova: number; delta: number } | { ok: false; motivo: string }

/**
 * Calcola la nuova giacenza (in unità base) per un carico, uno scarico o una correzione.
 * La giacenza non diventa mai negativa: uno scarico oltre quello che c'è viene rifiutato.
 */
export function calcolaMovimento(giacenza: number, tipo: TipoMovimento, quantita: number, unita: Unita): EsitoMovimento {
  if (!Number.isInteger(quantita) || quantita < 0) return { ok: false, motivo: 'La quantità non è valida.' }

  if (tipo === 'rettifica') {
    if (quantita === giacenza) return { ok: false, motivo: 'La giacenza è già questa.' }
    return { ok: true, nuova: quantita, delta: quantita - giacenza }
  }

  if (quantita === 0) return { ok: false, motivo: 'Scrivi una quantità maggiore di zero.' }
  if (tipo === 'carico') return { ok: true, nuova: giacenza + quantita, delta: quantita }
  if (quantita > giacenza) return { ok: false, motivo: `Non basta: ne restano ${formatQuantita(giacenza, unita)}.` }
  return { ok: true, nuova: giacenza - quantita, delta: -quantita }
}

/** Riga dello storico: "Carico +2 kg → ora 2,5 kg". */
export function testoMovimento(m: Movimento): string {
  const variazione = m.delta < 0 ? formatQuantitaComoda(m.delta, m.unita) : `+${formatQuantitaComoda(m.delta, m.unita)}`
  return `${ETICHETTE_MOVIMENTO[m.tipo]} ${variazione} → ora ${formatQuantitaComoda(m.giacenzaDopo, m.unita)}`
}

/** Cerca per nome (senza badare a maiuscole e accenti) e, se serve, per tipo. */
export function filtraArticoli(articoli: Articolo[], ricerca: string, tipo: TipoArticolo | ''): Articolo[] {
  const q = normalizza(ricerca)
  return articoli.filter((a) => (!tipo || a.tipo === tipo) && (!q || normalizza(a.nome).includes(q)))
}

export type ColonnaArticoli = 'nome' | 'tipo' | 'giacenza' | 'prezzo'

/** Il prezzo che conta: solo i Prodotti ne hanno uno (su un Materiale può restare quello di quando era un Prodotto). */
export const prezzoDiVendita = (a: Articolo): number | undefined => (a.tipo === 'prodotto' ? a.prezzoCent : undefined)

const alfabeto = new Intl.Collator('it', { sensitivity: 'base', numeric: true })
const FAMIGLIE: Famiglia[] = ['conteggio', 'massa', 'volume', 'lunghezza']

const CONFRONTI: Record<ColonnaArticoli, (a: Articolo, b: Articolo) => number> = {
  nome: (a, b) => alfabeto.compare(a.nome, b.nome),
  tipo: (a, b) => alfabeto.compare(ETICHETTE_TIPO[a.tipo], ETICHETTE_TIPO[b.tipo]),
  // prima i finiti; poi pezzi, peso, volume e lunghezza restano separati: 20 g e 5 pezzi non si confrontano
  giacenza: (a, b) =>
    Number(a.giacenza > 0) - Number(b.giacenza > 0) ||
    FAMIGLIE.indexOf(DIMENSIONE[a.unita]) - FAMIGLIE.indexOf(DIMENSIONE[b.unita]) ||
    a.giacenza - b.giacenza,
  prezzo: (a, b) => (prezzoDiVendita(a) ?? 0) - (prezzoDiVendita(b) ?? 0),
}

/**
 * Una copia della lista ordinata per colonna. A parità di valore si va per nome (A→Z);
 * ordinando per prezzo, chi non ne ha resta in fondo in tutti e due i versi.
 */
export function ordinaArticoli(articoli: Articolo[], colonna: ColonnaArticoli, crescente: boolean): Articolo[] {
  const verso = crescente ? 1 : -1
  const senzaPrezzo = (a: Articolo) => Number(colonna === 'prezzo' && prezzoDiVendita(a) === undefined)
  return [...articoli].sort(
    (a, b) => senzaPrezzo(a) - senzaPrezzo(b) || verso * CONFRONTI[colonna](a, b) || CONFRONTI.nome(a, b),
  )
}
