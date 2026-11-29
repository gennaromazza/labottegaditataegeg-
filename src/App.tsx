import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { RottaProtetta } from './auth/RottaProtetta'
import { Guscio } from './componenti/Guscio'
import Login from './pagine/Login'
import Ordini from './pagine/Ordini'
import NuovoOrdine from './pagine/NuovoOrdine'
import OrdineDettaglio from './pagine/OrdineDettaglio'
import ModificaOrdine from './pagine/ModificaOrdine'
import Clienti from './pagine/Clienti'
import ClienteScheda from './pagine/ClienteScheda'
import Incassi from './pagine/Incassi'
import Spese from './pagine/Spese'
import Account from './pagine/Account'
import Spedizioni from './pagine/Spedizioni'
import Spediamo from './pagine/Spediamo'
import Altro from './pagine/Altro'
import Magazzino from './pagine/Magazzino'

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<RottaProtetta />}>
          <Route element={<Guscio />}>
            <Route path="/ordini" element={<Ordini />} />
            <Route path="/ordini/nuovo" element={<NuovoOrdine />} />
            <Route path="/ordini/:id" element={<OrdineDettaglio />} />
            <Route path="/ordini/:id/modifica" element={<ModificaOrdine />} />
            <Route path="/clienti" element={<Clienti />} />
            <Route path="/clienti/:id" element={<ClienteScheda />} />
            <Route path="/incassi" element={<Incassi />} />
            <Route path="/spese" element={<Spese />} />
            <Route path="/account" element={<Account />} />
            <Route path="/spedizioni" element={<Spedizioni />} />
            <Route path="/spediamo" element={<Spediamo />} />
            <Route path="/altro" element={<Altro />} />
            <Route path="/magazzino" element={<Magazzino />} />
            <Route path="/listino" element={<Navigate to="/magazzino" replace />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/ordini" replace />} />
      </Routes>
    </AuthProvider>
  )
}
