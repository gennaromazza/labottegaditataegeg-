import { Link, useSearchParams } from 'react-router-dom'
import { Briciole } from '../componenti/Briciole'
import OrdineForm from './OrdineForm'

const SCELTE = [
  { tipo: 'online', titolo: '📦 Online', testo: 'Con spedizione' },
  { tipo: 'banco', titolo: '🏪 Al banco', testo: 'Consegna a mano' },
] as const

/** /ordini/nuovo: prima si sceglie il tipo (?tipo=online|banco), poi si apre il modulo. */
export default function NuovoOrdine() {
  const [params] = useSearchParams()
  const tipo = params.get('tipo')
  if (tipo === 'online' || tipo === 'banco') return <OrdineForm key={tipo} modalita={tipo} />

  // gli altri parametri (per esempio ?cliente=) restano per il modulo
  const indirizzo = (scelto: string) => {
    const nuovi = new URLSearchParams(params)
    nuovi.set('tipo', scelto)
    return `/ordini/nuovo?${nuovi}`
  }

  return (
    <main className="pagina">
      <Briciole voci={[{ testo: 'Ordini', a: '/ordini' }, { testo: 'Nuovo ordine' }]} />
      <h1>Che ordine è?</h1>
      {SCELTE.map((s) => (
        <Link key={s.tipo} to={indirizzo(s.tipo)} className="scheda link-scheda">
          <h2>{s.titolo}</h2>
          <p>{s.testo}</p>
        </Link>
      ))}
    </main>
  )
}
