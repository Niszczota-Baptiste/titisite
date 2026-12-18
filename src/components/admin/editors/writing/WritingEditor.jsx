import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ACC, ACC_RGB } from '../../ui';
import { ProjectsEditor } from './ProjectsEditor';
import { ProjectWorkspace } from './ProjectWorkspace';
import { VisionEditor } from './VisionEditor';

// Sous-pages de l'onglet Écriture, chacune à son adresse
// (/admin/writing, /admin/writing/vision) : un rechargement garde la sous-page.
const SUBPAGES = [
  { key: '', label: 'Univers et livres', to: '/admin/writing' },
  { key: 'vision', label: 'Ma vision', to: '/admin/writing/vision' },
];

function SubNav({ current }) {
  return (
    <nav aria-label="Écriture" style={{ display: 'flex', gap: 6, marginBottom: 18, flexWrap: 'wrap' }}>
      {SUBPAGES.map((s) => {
        const on = s.key === current;
        return (
          <Link key={s.key || 'root'} to={s.to} aria-current={on ? 'page' : undefined}
            style={{
              padding: '8px 16px', borderRadius: 999, textDecoration: 'none',
              fontFamily: "'Inter',sans-serif", fontSize: 13, fontWeight: 600,
              background: on ? `rgba(${ACC_RGB},0.16)` : 'transparent',
              color: on ? ACC : 'rgba(232,228,248,0.75)',
              border: `1px solid ${on ? `rgba(${ACC_RGB},0.55)` : 'rgba(80,50,130,0.3)'}`,
            }}>
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}

// Back-office for the writing space. Top level lists the projects (universes);
// opening one drops into its content workspace (books / characters / glossary).
// « Ma vision » edits the vision card shown above the universes on the site.
export function WritingEditor() {
  const { pathname } = useLocation();
  const sub = SUBPAGES.some((s) => s.key && s.key === pathname.split('/')[3]) ? pathname.split('/')[3] : '';
  const [open, setOpen] = useState(null); // { id, title } | null

  let body;
  if (sub === 'vision') body = <VisionEditor />;
  else if (open) {
    body = (
      <ProjectWorkspace
        projectId={open.id}
        projectTitle={open.title}
        hasGlossary={open.hasGlossary}
        onBack={() => setOpen(null)}
      />
    );
  } else body = <ProjectsEditor onOpen={(id, title, hasGlossary) => setOpen({ id, title, hasGlossary })} />;

  return (
    <div>
      <SubNav current={sub} />
      {body}
    </div>
  );
}
