import { formatData } from '../lib/calcoli'
import { dataDa, etichettaStato, type EventoSpediamo } from '../lib/spediamo'

/** I passaggi del pacco, dal più recente (così li manda Spediamo). */
export function TracciamentoSpediamo({ eventi }: { eventi: EventoSpediamo[] }) {
  if (eventi.length === 0) return <p className="nota">Il corriere non ha ancora registrato passaggi.</p>
  return (
    <ul aria-label="Tracciamento" style={{ margin: '.5rem 0', paddingLeft: '1.1rem' }}>
      {eventi.map((e, i) => {
        const data = dataDa(e.date)
        return (
          <li key={i}>
            {data ? `${formatData(data)} · ` : ''}
            {e.description || etichettaStato(e.status ?? '')}
            {e.site ? ` (${e.site})` : ''}
          </li>
        )
      })}
    </ul>
  )
}
