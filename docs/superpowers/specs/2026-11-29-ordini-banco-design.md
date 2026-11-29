# Ordini online e al banco (approvato il 29/11/2026)

## Scopo
Gestire anche gli ordini consegnati a mano. Il cliente prenota e ritira più avanti (nessuna vendita immediata).

## Approcci considerati
1. **Campo `modalita` sull'ordine, stessi stati (scelto):** liste, incassi e magazzino restano unici.
2. Stati separati per il banco: raddoppia le regole sugli stati.
3. Archivio separato: raddoppia liste, incassi e magazzino.

## Regole
- `modalita`: `online` | `banco`. Assente = `online` (ordini esistenti).
- "Nuovo ordine" chiede prima il tipo; il modulo è quello di sempre.
- Al banco: niente costo di spedizione, indirizzo, corriere, tracciamento, stato "Spedito". "Data di ritiro".
- Percorso: in attesa acconto → confermato → in preparazione → pronto per il ritiro → consegnato a mano.
- Acconto obbligatorio come per gli online.
- Il tipo si cambia nei due sensi (pulsante nella pagina ordine o "Modifica ordine") se l'ordine non è spedito, consegnato o annullato.
  - Verso banco: si tolgono costo di spedizione, corriere, tracciamento, data di spedizione. Se l'incassato supera il nuovo totale, il cambio è bloccato.
  - Verso online: il costo si può aggiungere dopo.
  - Numero, cliente, prodotti, pagamenti, note, stato e magazzino non cambiano.
- Lista ordini: etichetta Banco/Online e filtro Tutti / Online / Al banco.
- Spedizioni: i banco restano tra quelli da preparare; da pronti stanno in "Al banco: pronti per il ritiro".
- PDF e WhatsApp: "Ritiro al banco", nessuna spedizione. Sull'ordine pronto: "Avvisa che è pronto".
