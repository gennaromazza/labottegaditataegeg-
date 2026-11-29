import type { Ordine } from '../lib/tipi'
import { linkPronto } from '../lib/whatsapp'

/** Per un ordine al banco pronto: avvisa il cliente che può passare a ritirarlo. */
export function PannelloRitiro({ ordine }: { ordine: Ordine }) {
  const link = linkPronto(ordine)
  return (
    <div className="azioni">
      {link ? (
        <a className="bottone" href={link} target="_blank" rel="noopener noreferrer">Avvisa che è pronto su WhatsApp</a>
      ) : (
        <>
          <button type="button" disabled>Avvisa che è pronto su WhatsApp</button>
          <small>Aggiungi il telefono del cliente</small>
        </>
      )}
    </div>
  )
}
