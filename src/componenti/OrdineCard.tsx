import { Link } from 'react-router-dom'
import { BadgePagamento } from './BadgePagamento'
import { BadgeStato } from './BadgeStato'
import { formatData, formatEuro, residuoCent, totaleOrdineCent } from '../lib/calcoli'
import { eBanco } from '../lib/stati'
import type { Ordine } from '../lib/tipi'

export function OrdineCard({ ordine: o, mostraCliente = true }: { ordine: Ordine; mostraCliente?: boolean }) {
  return (
    <Link to={`/ordini/${o.id}`} className="scheda link-scheda">
      <div className="riga">
        <strong>n. {o.numero}{mostraCliente ? ` · ${o.clienteNome}` : ''}</strong>
        <BadgeStato stato={o.stato} modalita={o.modalita} />
      </div>
      <div className="riga">
        <span>
          <span className={`badge ${eBanco(o) ? 'banco' : 'online'}`}>{eBanco(o) ? '🏪 Banco' : '📦 Online'}</span>{' '}
          {o.canale}{o.dataConsegna ? ` · ${eBanco(o) ? 'ritiro' : 'consegna'} ${formatData(o.dataConsegna)}` : ''}
        </span>
        <BadgePagamento ordine={o} />
      </div>
      <div className="riga">
        <span>Totale {formatEuro(totaleOrdineCent(o))}</span>
        <strong>{o.stato !== 'annullato' && residuoCent(o) > 0 ? `Da incassare ${formatEuro(residuoCent(o))}` : ''}</strong>
      </div>
    </Link>
  )
}
