// Éléments communs aux pages du site public.
import { useEffect, useState } from 'react';
import { Icon } from '../Icon';
import { PAGES, contactPage, sectionPath } from '../routes';
import { useSite } from '../SiteContext';

// Lien interne : garde un vrai href (clic molette, partage) mais navigue sans recharger.
export function SiteLink({ to, className, children, onClick, ...rest }) {
  const { go } = useSite();
  return (
    <a href={to} className={className} {...rest}
      onClick={(e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (onClick) onClick(e);
        go(to);
      }}>
      {children}
    </a>
  );
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="bn-phead">
      <div>
        <h1 className="bn-h1"><span className="bn-h-line" aria-hidden="true" />{title}</h1>
        {sub && <p className="bn-phead-sub">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

export function SectionHead({ id, title, sub, children }) {
  return (
    <div className="bn-shead">
      <h2 id={id} className="bn-h2"><span className="bn-h-line" aria-hidden="true" />{title}</h2>
      {sub && <p className="bn-shead-sub">{sub}</p>}
      {children}
    </div>
  );
}

export function NextDoor({ to }) {
  const { t } = useSite();
  const toCreations = to === 'creations';
  return (
    <SiteLink to={PAGES[to].path} className={`bn-next bn-door--${toCreations ? 'create' : 'hire'}`}>
      <span className="bn-next-q">{t(toCreations ? 'toCreations' : 'toProfil')}</span>
      <span className="bn-next-cta">{t(toCreations ? 'createCta' : 'hireCta')}<Icon name="arrow" size={18} /></span>
    </SiteLink>
  );
}

export function ContactBtn() {
  const ctx = useSite();
  const { t, page, goSection } = ctx;
  const cPage = contactPage(page, ctx.pageSections);
  return (
    <a href={sectionPath(cPage, 'contact')} className="bn-btn bn-btn--solid" onClick={(e) => { e.preventDefault(); goSection('contact', cPage); }}>
      <Icon name="mail" size={16} />{t('cta2')}
    </a>
  );
}

export function GlitchText({ text }) {
  return (
    <span className="bn-glitch">
      <span className="bn-glitch-main">{text}</span>
      <span className="bn-glitch-a" aria-hidden="true">{text}</span>
      <span className="bn-glitch-b" aria-hidden="true">{text}</span>
    </span>
  );
}

export function Dots({ reduced }) {
  const [n, setN] = useState(3);
  useEffect(() => {
    if (reduced) return undefined;
    const iv = setInterval(() => setN((x) => (x % 4) + 1), 500);
    return () => clearInterval(iv);
  }, [reduced]);
  return <span aria-hidden="true">{'.'.repeat(reduced ? 3 : n)}</span>;
}

export function ProgressRing({ value, size = 72 }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <span className="bn-ring" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="bn-ring-bg" />
        <circle cx={size / 2} cy={size / 2} r={r} className="bn-ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <b>{v}%</b>
    </span>
  );
}

// Le poste actuel (le premier marqué « current », sinon le premier de la liste)
export function currentJob(experience) {
  const list = Array.isArray(experience) ? experience : [];
  return list.find((e) => e && e.current) || list[0] || null;
}

// « avr. 2026 — aujourd’hui » → « avr. 2026 »
export function sinceOf(job) {
  if (!job) return '';
  if (job.from) return job.from;
  return String(job.period || '').split(/\s[—–-]\s/)[0].trim();
}

export function countText(t, lang, n, one, many) {
  const single = lang === 'fr' ? n <= 1 : n === 1;
  return t(single ? one : many, { n });
}
