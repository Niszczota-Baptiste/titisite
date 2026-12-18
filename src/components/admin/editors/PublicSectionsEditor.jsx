// « Sections du site » : ce qui s'affiche sur chaque page publique.
//
// Le site a deux façons de circuler dans une page : la barre de navigation (une
// entrée par section visible) et la rangée de « grandes cartes » en haut de Mon
// parcours et de Ce que je crée. Ici, page par page : chaque section est visible
// ou cachée (page + barre), et peut en plus avoir sa grande carte.
//
// Le réglage reste UNE liste ordonnée [{ id, visible, card }] (server/settings/
// sections.js) : réordonner dans une page échange les places de ses sections
// dans cette liste, sans toucher aux autres pages.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../../api/client';
import { Icon, SECTION_ICONS } from '../../../site/Icon';
import { CARD_DEFAULTS, FIXED_HEAD, PAGES } from '../../../site/routes';
import { ACC, ACC_RGB, box } from '../ui';

const META = {
  projects:       { name: 'Développement', desc: 'Cartes des projets', edit: '/admin/projects' },
  ecriture:       { name: 'Écriture', desc: 'Ma vision, univers et livres', edit: '/admin/writing' },
  music:          { name: 'Musique', desc: 'Lecteur des morceaux', edit: '/admin/tracks' },
  photos:         { name: 'Photographies', desc: 'Carrousel photo + agrandissement', edit: '/admin/photos' },
  current:        { name: 'En cours', desc: 'Le projet du moment', edit: '/admin/currently' },
  about:          { name: 'À propos', desc: 'Bio, photo, langues et citation' },
  experience:     { name: 'Expérience', desc: 'Postes et missions', edit: '/admin/experience' },
  education:      { name: 'Formation', desc: 'Écoles et cursus', edit: '/admin/education' },
  certifications: { name: 'Diplômes & certifications', desc: 'Diplômes, certificats, niveaux de langue', edit: '/admin/certifications' },
  contact:        { name: 'Contact', desc: 'Formulaire + réseaux, en fin d’accueil et de Mon parcours', edit: '/admin/messages', editLabel: 'Messages reçus' },
};

// Les deux pages à grandes cartes, dans l'ordre de la barre du site
const CARD_PAGE_LIST = [
  { key: 'profil', name: 'Mon parcours', icon: 'route' },
  { key: 'creations', name: 'Ce que je crée', icon: 'sparkle' },
];

// Collections dont le vide masque la section (et sa carte) sur le site
const EMPTY_SOURCES = { certifications: 'certifications', current: 'currently' };

const T = { text: '#ede8f8', soft: 'rgba(180,170,200,0.62)', faint: 'rgba(180,170,200,0.45)', warn: '#e8a87c', ok: '#9ad4ae' };
const ui = "'Inter',sans-serif";
const display = "'Space Grotesk',sans-serif";

// Sections d'une page (hors contact), dans l'ordre où le site les affiche :
// les sections de tête d'abord, puis l'ordre de la liste admin.
function pageRows(list, page) {
  const head = FIXED_HEAD[page] || [];
  const pos = new Map(list.map((s, i) => [s.id, i]));
  const ids = PAGES[page].sections.filter((id) => id !== 'contact' && META[id] && pos.has(id));
  const rest = ids.filter((id) => !head.includes(id)).sort((a, b) => pos.get(a) - pos.get(b));
  return [...head.filter((id) => ids.includes(id)), ...rest];
}

// Nouvel ordre des sections mobiles d'une page → places échangées dans la liste globale
function reorderWithin(list, movableIds) {
  const set = new Set(movableIds);
  const slots = list.map((s, i) => (set.has(s.id) ? i : -1)).filter((i) => i >= 0);
  const byId = new Map(list.map((s) => [s.id, s]));
  const next = list.slice();
  slots.forEach((slot, k) => { next[slot] = byId.get(movableIds[k]); });
  return next;
}

const cardOf = (s) => (typeof s.card === 'boolean' ? s.card : !!CARD_DEFAULTS[s.id]);

export function PublicSectionsEditor() {
  const [sections, setSections] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  const [err, setErr] = useState(null);
  const [empty, setEmpty] = useState({});
  const [drag, setDrag] = useState(null); // { page, id }
  const [over, setOver] = useState(null);

  useEffect(() => {
    api.publicSections()
      .then((r) => setSections(r.sections))
      .catch((e) => setErr(e.message));
    Object.entries(EMPTY_SOURCES).forEach(([id, coll]) => {
      api.list(coll)
        .then((rows) => setEmpty((m) => ({ ...m, [id]: !(Array.isArray(rows) && rows.length) })))
        .catch(() => {});
    });
  }, []);

  const byId = useMemo(() => new Map((sections || []).map((s) => [s.id, s])), [sections]);

  const persist = async (next) => {
    setSections(next);
    setSaving(true); setErr(null);
    try {
      const r = await api.setPublicSections(next);
      setSections(r.sections);
      setSavedAt(Date.now());
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const patch = (id, change) => persist(sections.map((s) => (s.id === id ? { ...s, ...change } : s)));

  const move = (page, id, dir) => {
    const head = FIXED_HEAD[page] || [];
    const movable = pageRows(sections, page).filter((x) => !head.includes(x));
    const i = movable.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= movable.length) return;
    [movable[i], movable[j]] = [movable[j], movable[i]];
    persist(reorderWithin(sections, movable));
  };

  const dropOn = (page, targetId) => {
    const from = drag;
    setDrag(null); setOver(null);
    if (!from || from.page !== page || from.id === targetId) return;
    const head = FIXED_HEAD[page] || [];
    const movable = pageRows(sections, page).filter((x) => !head.includes(x));
    const a = movable.indexOf(from.id);
    const b = movable.indexOf(targetId);
    if (a < 0 || b < 0) return;
    movable.splice(a, 1);
    movable.splice(b, 0, from.id);
    persist(reorderWithin(sections, movable));
  };

  const justSaved = savedAt && Date.now() - savedAt < 4000;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 8 }}>
        <h2 style={{ fontFamily: display, fontSize: 22, fontWeight: 700, color: T.text, letterSpacing: '-0.3px' }}>
          Sections du site
        </h2>
        <span role="status" style={{ fontFamily: ui, fontSize: 12, color: saving ? ACC : (justSaved ? T.ok : T.faint) }}>
          {saving ? 'Enregistrement…' : (justSaved ? '✓ Enregistré' : '')}
        </span>
      </div>
      <p style={{ fontFamily: ui, fontSize: 13, color: T.soft, marginBottom: 20, lineHeight: 1.65, maxWidth: 760 }}>
        Le site se parcourt de deux façons : la <b style={{ color: T.text }}>barre de navigation</b> de chaque page
        (une entrée par section visible) et les <b style={{ color: T.text }}>grandes cartes</b> en haut de
        « Mon parcours » et de « Ce que je crée ». <b style={{ color: T.text }}>Visible</b> affiche la section dans sa
        page et dans la barre ; <b style={{ color: T.text }}>Grande carte</b> ajoute en plus sa carte en tête de page.
        Glisse ou utilise ↑ ↓ pour changer l’ordre dans la page. Chaque modification est enregistrée tout de suite.
      </p>

      {err && (
        <div style={{
          background: 'rgba(255,100,120,0.08)', border: '1px solid rgba(255,100,120,0.3)',
          borderRadius: 8, padding: '10px 14px', marginBottom: 14, color: '#ff8a9b', fontFamily: ui, fontSize: 13,
        }}>{err}</div>
      )}

      {sections === null ? (
        <p style={{ color: T.faint, fontFamily: ui }}>Chargement…</p>
      ) : (
        <div style={{ display: 'grid', gap: 18 }}>
          {CARD_PAGE_LIST.map((pg) => {
            const rows = pageRows(sections, pg.key);
            const head = FIXED_HEAD[pg.key] || [];
            const movable = rows.filter((x) => !head.includes(x));
            const cards = rows.filter((id) => {
              const s = byId.get(id);
              return s && s.visible && cardOf(s) && !empty[id];
            });
            return (
              <section key={pg.key} style={{ ...box, padding: 0, overflow: 'hidden' }} aria-labelledby={`sec-${pg.key}`}>
                <PageHeader id={`sec-${pg.key}`} icon={pg.icon} name={pg.name} path={PAGES[pg.key].path} />

                <div style={{ padding: '14px 18px 4px' }}>
                  <Caption>Grandes cartes en haut de la page</Caption>
                  <CardsPreview ids={cards} />
                </div>

                <div style={{ padding: '10px 18px 16px' }}>
                  <Caption>Sections de la page, dans l’ordre</Caption>
                  <div style={{ display: 'grid', gap: 8 }}>
                    {rows.map((id) => {
                      const s = byId.get(id);
                      if (!s) return null;
                      const fixed = head.includes(id);
                      const k = movable.indexOf(id);
                      return (
                        <SectionRow
                          key={id}
                          s={s}
                          fixed={fixed}
                          emptyContent={!!empty[id]}
                          canUp={!fixed && k > 0}
                          canDown={!fixed && k < movable.length - 1}
                          onUp={() => move(pg.key, id, -1)}
                          onDown={() => move(pg.key, id, +1)}
                          onVisible={() => patch(id, { visible: !s.visible })}
                          onCard={() => patch(id, { card: !cardOf(s) })}
                          dragging={drag?.id === id}
                          over={over === id && drag && drag.page === pg.key && drag.id !== id}
                          dragProps={fixed ? {} : {
                            draggable: true,
                            onDragStart: (e) => {
                              setDrag({ page: pg.key, id });
                              e.dataTransfer.effectAllowed = 'move';
                              try { e.dataTransfer.setData('text/plain', id); } catch { /* ignore */ }
                            },
                            onDragEnd: () => { setDrag(null); setOver(null); },
                          }}
                          dropProps={{
                            onDragOver: (e) => {
                              if (!drag || drag.page !== pg.key || fixed) return;
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                              if (over !== id) setOver(id);
                            },
                            onDrop: (e) => { e.preventDefault(); if (!fixed) dropOn(pg.key, id); },
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </section>
            );
          })}

          {/* Accueil et éléments communs */}
          <section style={{ ...box, padding: 0, overflow: 'hidden' }} aria-labelledby="sec-home">
            <PageHeader id="sec-home" icon="home" name="Accueil et fin de page" path="/" />
            <div style={{ padding: '12px 18px 16px', display: 'grid', gap: 8 }}>
              <div style={rowBox(true)}>
                <RowIcon name="horizon" />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <RowTitle>Ma vision <Muted>citation de l’accueil, toujours affichée</Muted></RowTitle>
                  <RowDesc>
                    La même citation ouvre la carte « Ma vision » d’Écriture et la section À propos.
                    {' '}<EditLink to="/admin/writing/vision">Modifier</EditLink>
                  </RowDesc>
                </div>
              </div>
              {byId.get('contact') && (
                <SectionRow
                  s={byId.get('contact')}
                  fixed
                  noCard
                  fixedLabel="fin de page"
                  onVisible={() => patch('contact', { visible: !byId.get('contact').visible })}
                />
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function PageHeader({ id, icon, name, path }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12, padding: '14px 18px',
      borderBottom: '1px solid var(--app-line, rgba(80,50,130,0.24))', background: `rgba(${ACC_RGB},0.05)`,
    }}>
      <span style={{
        width: 34, height: 34, borderRadius: 10, display: 'grid', placeItems: 'center', flexShrink: 0,
        color: ACC, background: `rgba(${ACC_RGB},0.12)`, border: `1px solid rgba(${ACC_RGB},0.3)`,
      }}><Icon name={icon} size={17} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3 id={id} style={{ fontFamily: display, fontSize: 17, fontWeight: 700, color: T.text }}>{name}</h3>
        <span style={{ fontFamily: 'monospace', fontSize: 11, color: T.faint }}>{path}</span>
      </div>
      <a href={path} target="_blank" rel="noopener noreferrer" style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: ui, fontSize: 12.5, color: ACC,
        border: `1px solid rgba(${ACC_RGB},0.3)`, borderRadius: 8, padding: '7px 11px', textDecoration: 'none', flexShrink: 0,
      }}>Voir la page<Icon name="external" size={13} /></a>
    </div>
  );
}

function Caption({ children }) {
  return (
    <p style={{
      fontFamily: ui, fontSize: 10.5, fontWeight: 600, letterSpacing: '1px', textTransform: 'uppercase',
      color: T.faint, marginBottom: 8,
    }}>{children}</p>
  );
}

// Aperçu de la rangée de grandes cartes, telle que la page l'affichera
function CardsPreview({ ids }) {
  if (ids.length < 2) {
    return (
      <p style={{ fontFamily: ui, fontSize: 12.5, color: T.warn, padding: '10px 12px', borderRadius: 10, border: '1px dashed rgba(232,168,124,0.35)' }}>
        {ids.length === 0 ? 'Aucune grande carte' : 'Une seule grande carte'} : la rangée n’est pas affichée
        (il en faut au moins deux pour qu’elle serve à naviguer).
      </p>
    );
  }
  const grads = ['linear-gradient(115deg,#0f0b25,#201848)', 'linear-gradient(115deg,#170f33,#2c1d55)', 'linear-gradient(115deg,#1d1542,#3a2a68)'];
  return (
    <div aria-label="Aperçu des grandes cartes" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(128px, 1fr))', gap: 8 }}>
      {ids.map((id, i) => (
        <div key={id} style={{
          display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', borderRadius: 12, minWidth: 0,
          background: grads[i % 3], border: '1px solid rgba(255,255,255,0.1)', color: '#fff',
        }}>
          <span style={{
            width: 26, height: 26, borderRadius: 8, display: 'grid', placeItems: 'center', color: ACC,
            background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)',
          }}><Icon name={SECTION_ICONS[id]} size={14} /></span>
          <span style={{ fontFamily: display, fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {META[id]?.name || id}
          </span>
        </div>
      ))}
    </div>
  );
}

const rowBox = (visible, over = false, dragging = false) => ({
  background: 'rgba(14,9,28,0.55)',
  border: `1px solid ${over ? ACC : 'var(--app-line, rgba(80,50,130,0.24))'}`,
  boxShadow: over ? `0 -2px 0 ${ACC}` : 'none',
  borderRadius: 12, padding: '10px 12px',
  display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap',
  opacity: dragging ? 0.4 : (visible ? 1 : 0.62),
  transition: 'border-color 0.15s, box-shadow 0.15s, opacity 0.15s',
});

function RowIcon({ name }) {
  return (
    <span style={{
      width: 32, height: 32, borderRadius: 9, display: 'grid', placeItems: 'center', flexShrink: 0,
      color: ACC, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--app-line, rgba(80,50,130,0.24))',
    }}><Icon name={name} size={16} /></span>
  );
}
function RowTitle({ children, off }) {
  return (
    <div style={{
      fontFamily: display, fontSize: 14.5, fontWeight: 600, color: off ? T.soft : T.text,
      display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap',
    }}>{children}</div>
  );
}
function Muted({ children, tone }) {
  return <span style={{ fontFamily: ui, fontSize: 11, fontWeight: 400, color: tone || T.faint }}>{children}</span>;
}
function RowDesc({ children }) {
  return <div style={{ fontFamily: ui, fontSize: 11.5, color: T.soft, marginTop: 3, lineHeight: 1.5 }}>{children}</div>;
}
function EditLink({ to, children }) {
  return <Link to={to} style={{ color: ACC, textDecoration: 'none', whiteSpace: 'nowrap' }}>{children} ›</Link>;
}

function SectionRow({
  s, fixed, fixedLabel = 'en tête', noCard = false, emptyContent = false,
  canUp, canDown, onUp, onDown, onVisible, onCard,
  dragging = false, over = false, dragProps = {}, dropProps = {},
}) {
  const meta = META[s.id] || { name: s.id, desc: '' };
  const card = cardOf(s);
  return (
    <div {...dragProps} {...dropProps} style={{ ...rowBox(s.visible, over, dragging), cursor: fixed ? 'default' : 'grab' }}>
      <span title={fixed ? 'Position fixe' : 'Glisse pour réordonner'} style={{
        width: 16, flexShrink: 0, textAlign: 'center', color: T.faint, fontFamily: 'monospace', fontSize: 14, lineHeight: 1,
      }}>{fixed ? <Icon name="lock" size={13} /> : '⋮⋮'}</span>
      <RowIcon name={SECTION_ICONS[s.id] || 'grid'} />
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <RowTitle off={!s.visible}>
          {meta.name}
          {fixed && <Muted>{fixedLabel}</Muted>}
          {!s.visible && <Muted tone={T.warn}>cachée</Muted>}
          {s.visible && emptyContent && <Muted tone={T.warn}>vide : n’apparaît pas tant qu’il n’y a rien à montrer</Muted>}
        </RowTitle>
        <RowDesc>
          {meta.desc}
          {meta.edit && <>{' · '}<EditLink to={meta.edit}>{meta.editLabel || 'Modifier le contenu'}</EditLink></>}
        </RowDesc>
      </div>
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onDragStart={(e) => { e.preventDefault(); e.stopPropagation(); }}
        draggable={false}
        style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' }}
      >
        {!noCard && (
          <button
            type="button"
            role="switch"
            aria-checked={card}
            disabled={!s.visible}
            onClick={onCard}
            title={s.visible ? 'Afficher sa grande carte en haut de la page' : 'Rends la section visible pour lui donner une carte'}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 10px', borderRadius: 8,
              fontFamily: ui, fontSize: 12, cursor: s.visible ? 'pointer' : 'not-allowed',
              background: card && s.visible ? `rgba(${ACC_RGB},0.16)` : 'transparent',
              border: `1px solid ${card && s.visible ? `rgba(${ACC_RGB},0.55)` : 'rgba(80,50,130,0.4)'}`,
              color: card && s.visible ? ACC : T.soft, opacity: s.visible ? 1 : 0.5,
            }}
          >
            <span aria-hidden="true" style={{
              width: 14, height: 14, borderRadius: 4, display: 'grid', placeItems: 'center',
              border: `1px solid ${card && s.visible ? ACC : 'rgba(180,170,200,0.5)'}`,
              background: card && s.visible ? ACC : 'transparent', color: '#1a1030',
            }}>{card && s.visible ? <Icon name="check" size={11} /> : null}</span>
            Grande carte
          </button>
        )}
        <Switch on={s.visible} onClick={onVisible} />
        {!fixed && onUp ? (
          <div style={{ display: 'flex', gap: 4 }}>
            <ArrowBtn onClick={onUp} disabled={!canUp} title="Monter">↑</ArrowBtn>
            <ArrowBtn onClick={onDown} disabled={!canDown} title="Descendre">↓</ArrowBtn>
          </div>
        ) : (
          // Place des flèches gardée : les interrupteurs restent alignés d'une ligne à l'autre
          <span aria-hidden="true" style={{ width: 60, flexShrink: 0 }} />
        )}
      </div>
    </div>
  );
}

function Switch({ on, onClick }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 8, background: 'none', border: 0, padding: '4px 2px',
        cursor: 'pointer', fontFamily: ui, fontSize: 12, color: on ? ACC : T.soft, minWidth: 82,
      }}
    >
      <span aria-hidden="true" style={{
        width: 36, height: 20, borderRadius: 10, position: 'relative', flexShrink: 0, transition: 'all 0.18s',
        background: on ? `rgba(${ACC_RGB},0.5)` : 'rgba(60,40,100,0.4)',
        border: `1px solid ${on ? ACC : 'rgba(80,50,130,0.4)'}`,
      }}>
        <span style={{
          position: 'absolute', top: 1, left: on ? 17 : 1, width: 16, height: 16, borderRadius: '50%',
          background: on ? ACC : 'rgba(180,170,200,0.7)', transition: 'left 0.18s, background 0.18s',
        }} />
      </span>
      {on ? 'Visible' : 'Cachée'}
    </button>
  );
}

function ArrowBtn({ children, disabled, title, ...rest }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      {...rest}
      disabled={disabled}
      style={{
        width: 28, height: 28, borderRadius: 6, background: 'transparent',
        border: '1px solid rgba(80,50,130,0.28)', color: 'rgba(232,228,248,0.75)',
        cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.35 : 1,
        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, transition: 'all 0.15s',
      }}
    >
      {children}
    </button>
  );
}
