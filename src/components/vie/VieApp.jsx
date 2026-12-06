import { NavLink, Route, Routes } from 'react-router-dom';
import { OfferDossier } from './OfferDossier';
import { OfferList } from './OfferList';
import { VieSettings } from './VieSettings';
import { VIE_CSS } from './ui';

// Mes V.I.E. — coquille : en-tête, navigation, trois écrans.
export default function VieApp() {
  return (
    <div className="vie-root">
      <style>{VIE_CSS}</style>
      <div className="vie-wrap">
        <header className="vie-top">
          <h1 className="vie-title">Mes V.I.E.</h1>
          <nav className="vie-nav" aria-label="Mes V.I.E.">
            <NavLink to="/vie" end>Offres</NavLink>
            <NavLink to="/vie/reglages">Réglages</NavLink>
          </nav>
        </header>
        <Routes>
          <Route index element={<OfferList />} />
          <Route path="reglages" element={<VieSettings />} />
          <Route path=":id" element={<OfferDossier />} />
        </Routes>
      </div>
    </div>
  );
}
