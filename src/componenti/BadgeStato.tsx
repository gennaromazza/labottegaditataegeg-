import { etichettaStato } from '../lib/stati'
import type { Modalita, StatoOrdine } from '../lib/tipi'

const CLASSE: Record<StatoOrdine, string> = {
  'in attesa acconto': 'avviso',
  confermato: '',
  'in preparazione': '',
  pronto: 'info',
  spedito: 'info',
  consegnato: 'ok',
  annullato: 'spento',
}

export function BadgeStato({ stato, modalita }: { stato: StatoOrdine; modalita?: Modalita }) {
  return <span className={`badge ${CLASSE[stato]}`.trim()}>{etichettaStato(stato, { modalita })}</span>
}
