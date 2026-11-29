# Ordini online e al banco - piano

**Spec:** ../specs/2026-11-29-ordini-banco-design.md
**Esecuzione:** in questa sessione, test prima del codice. Nessun commit senza richiesta.
**Verifica:** `npm test`, `npm run lint`, `npx tsc -b`.

1. Regole e dati - `lib/tipi.ts` (`Modalita`, `Ordine.modalita?`), `lib/stati.ts` (`eBanco(o)`, `etichettaStato(stato, o)`, `motivoCambioModalita(stato): string | null`, passi del banco), `data/ordini.ts` (`cambiaModalitaOrdine(id, modalita)`, controlli in `cambiaStatoOrdine`, `modificaOrdine`, `impostaCostoSpedizione`).
2. Schermate ordine - `pagine/NuovoOrdine.tsx` (scelta, `?tipo=`), `OrdineForm` (prop `modalita`), `OrdineDettaglio` (cambio tipo), `AvanzamentoOrdine` + `PannelloRitiro`, `BadgeStato`.
3. Elenchi e documenti - `OrdineCard`, `Ordini` (`?tipo=`), `Spedizioni`, `lib/whatsapp.ts` (`messaggioPronto`, `linkPronto`), `lib/pdf.ts`.

## Casi da coprire con test
- Cambio verso banco con spedizione già pagata: bloccato, nulla cambia.
- Banco: stato "spedito" rifiutato anche se richiesto da una pagina non aggiornata.
- Costo di spedizione salvato su un ordine diventato banco: rifiutato.
- Ordini vecchi senza `modalita`: si comportano come online.
- Cambio tipo su ordine spedito, consegnato o annullato: rifiutato.
