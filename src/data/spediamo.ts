/** Su Firestore: la configurazione di Spediamo e il legame fra ordine e spedizione. */
import { deleteField, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase'
import { nomeCorriere, type Collo } from '../lib/spediamo'
import { eBanco, ErroreRegola } from '../lib/stati'
import type { Modalita, SpedizioneSpediamo } from '../lib/tipi'
import { senzaUndefined } from './util'

/** Documento meta/spediamo: lo leggono solo gli account autorizzati (vedi firestore.rules). */
export interface ConfigSpediamo {
  apiKey?: string
  mittenteId?: number
  collo?: Omit<Collo, 'quantita'> // il pacco abituale, già compilato nel modulo
}

const rifConfig = () => doc(db, 'meta', 'spediamo')

export function ascoltaConfigSpediamo(cb: (c: ConfigSpediamo) => void, errore?: () => void): () => void {
  return onSnapshot(rifConfig(), (d) => cb((d.exists() ? d.data() : {}) as ConfigSpediamo), errore)
}

export async function salvaConfigSpediamo(patch: ConfigSpediamo): Promise<void> {
  await runTransaction(db, async (tx) => {
    tx.set(rifConfig(), senzaUndefined(patch), { merge: true })
  })
}

/** Collega una spedizione appena creata. Fallisce se l'ordine ne ha già una (doppio tocco, due computer). */
export async function collegaSpedizione(ordineId: string, s: SpedizioneSpediamo): Promise<void> {
  const ref = doc(db, 'ordini', ordineId)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new ErroreRegola('Ordine non trovato: forse è stato eliminato.')
    if (eBanco({ modalita: snap.data()?.modalita as Modalita | undefined })) {
      throw new ErroreRegola('Un ordine al banco si consegna a mano: passalo prima a spedizione.')
    }
    if (snap.data()?.spediamo) throw new ErroreRegola('Questo ordine ha già una spedizione su Spediamo.')
    tx.update(ref, { spediamo: senzaUndefined(s) })
  })
}

/**
 * Scrive nell'ordine le novità lette da Spediamo. `idAttuale` è la spedizione che si pensava collegata:
 * se nel frattempo è cambiata non si scrive. Corriere e codice si copiano solo quando il codice c'è.
 */
export async function sincronizzaSpedizione(ordineId: string, idAttuale: string, s: SpedizioneSpediamo): Promise<void> {
  const ref = doc(db, 'ordini', ordineId)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const attuale = snap.data()?.spediamo as SpedizioneSpediamo | undefined
    if (attuale?.id !== idAttuale) return
    const banco = eBanco({ modalita: snap.data()?.modalita as Modalita | undefined })
    tx.update(ref, {
      spediamo: senzaUndefined(s),
      ...(s.tracking && !banco ? { tracking: s.tracking, ...(s.corriere ? { corriere: nomeCorriere(s.corriere) } : {}) } : {}),
    })
  })
}

/** Toglie il legame (bozza eliminata o spedizione sparita), con il codice di tracciamento se veniva da lì. */
export async function scollegaSpedizione(ordineId: string, id: string): Promise<void> {
  const ref = doc(db, 'ordini', ordineId)
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const attuale = snap.data()?.spediamo as SpedizioneSpediamo | undefined
    if (attuale?.id !== id) return
    const daLei = Boolean(attuale.tracking) && snap.data()?.tracking === attuale.tracking
    tx.update(ref, { spediamo: deleteField(), ...(daLei ? { tracking: deleteField(), corriere: deleteField() } : {}) })
  })
}
