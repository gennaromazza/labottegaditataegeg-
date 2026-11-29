import { useEffect, useMemo, useState } from 'react'
import { ascoltaConfigSpediamo, type ConfigSpediamo } from '../data/spediamo'
import { creaClientSpediamo, ErroreSpediamo } from '../lib/spediamoApi'
import { ErroreRegola } from '../lib/stati'

/** La configurazione di Spediamo e il client pronto (null se non c'è ancora la chiave). `config` è undefined mentre si legge. */
export function useSpediamo() {
  const [config, setConfig] = useState<ConfigSpediamo | undefined>(undefined)
  useEffect(() => ascoltaConfigSpediamo(setConfig, () => setConfig({})), [])
  const chiave = config?.apiKey?.trim()
  const client = useMemo(() => (chiave ? creaClientSpediamo(chiave) : null), [chiave])
  return { config, client }
}

/** Il messaggio da mostrare: quelli di Spediamo e delle regole sono già scritti per le persone. */
export const messaggio = (e: unknown) =>
  e instanceof ErroreSpediamo || e instanceof ErroreRegola ? e.message : 'Non sono riuscito a completare. Controlla la connessione e riprova.'

export function scaricaFile(file: Blob, nome: string) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
