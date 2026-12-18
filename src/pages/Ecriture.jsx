import { Route, Routes } from 'react-router-dom';
import { CharacterPage } from '../components/writing/CharacterPage';
import { EcritureLibrary } from '../components/writing/EcritureLibrary';
import { ProjectPage } from '../components/writing/ProjectPage';
import { Reader } from '../components/writing/Reader';
import { SiteFrame } from '../site/SiteFrame';

// Public writing space, mounted at /projets/ecriture/* :
//   index                        → project index (universes)
//   :project                     → project landing (books + characters + glossary)
//   :project/personnages/:slug   → character sheet
//   :project/:work               → reading mode for one book
// One site frame for the whole space (it stays mounted between its pages);
// the writing pages are still drawn for the night theme, hence forceTheme.
export default function Ecriture() {
  return (
    <SiteFrame page="creations" forceTheme="night" mood="ecriture">
      <Routes>
        <Route index element={<EcritureLibrary />} />
        <Route path=":project" element={<ProjectPage />} />
        <Route path=":project/personnages/:slug" element={<CharacterPage />} />
        <Route path=":project/:work" element={<Reader />} />
      </Routes>
    </SiteFrame>
  );
}
