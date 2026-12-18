import { useState } from 'react';
// « Mon parcours » : à propos, expérience, formation.
import { Icon } from '../Icon';
import { useSite } from '../SiteContext';
import { SPOKEN } from '../strings';
import { useVisionQuote } from '../useVision';
import { SectionHead, currentJob, sinceOf } from './common';

const PHOTO = '/img/baptiste.jpg';

// Si la photo n'est pas déposée sur le serveur, un monogramme prend sa place.
function AboutPhoto() {
  const [missing, setMissing] = useState(false);
  if (missing) {
    return (
      <figure className="bn-about-photo is-missing" aria-hidden="true">
        <span className="bn-about-mono">B<b>.</b></span>
      </figure>
    );
  }
  return (
    <figure className="bn-about-photo">
      <img src={PHOTO} alt="Baptiste Niszczota" width="800" height="800" loading="lazy" decoding="async" onError={() => setMissing(true)} />
    </figure>
  );
}

export function AboutSection() {
  const { t, tx, about, data, goSection, pageSections } = useSite();
  const visionQuote = useVisionQuote();
  const job = currentJob(data.experience);
  const homeHasVision = (pageSections?.home || []).includes('vision');
  return (
    <section id="about" className="bn-sec" aria-labelledby="h-about">
      <SectionHead id="h-about" title={t('about')} />
      <div className="bn-about">
        <AboutPhoto />
        <div className="bn-about-b">
          <p className="bn-bio">{tx(about.bio)}</p>
          <blockquote className="bn-mindset">{tx(about.mindset)}</blockquote>
          <ul className="bn-traits">{(about.traits || []).map((x) => <li key={x}>{x}</li>)}</ul>
          <dl className="bn-facts">
            {job && <div><dt>{t('metaRole')}</dt><dd>{tx(job.role)} · {job.company}</dd></div>}
            {job && sinceOf(job) && <div><dt>{t('metaSince')}</dt><dd>{sinceOf(job)}</dd></div>}
            <div><dt>{t('factLangs')}</dt><dd>{SPOKEN.map((l) => <span key={l.code} lang={l.code}>{l.label}</span>)}</dd></div>
          </dl>
          <figure className="bn-vision">
            <figcaption className="bn-kicker">{t('vision')}</figcaption>
            <blockquote className="bn-vision-t"><p>{tx(visionQuote)}</p></blockquote>
            {about.visionText && <p className="bn-bio" style={{ fontSize: 14.5, marginTop: 12, marginBottom: 0 }}>{tx(about.visionText)}</p>}
            {homeHasVision && (
              <a href="/vision" className="bn-vision-link" onClick={(e) => { e.preventDefault(); goSection('vision', 'home'); }}>
                {t('readVision')}<Icon name="arrow" size={14} />
              </a>
            )}
          </figure>
        </div>
      </div>
    </section>
  );
}

export function ExperienceSection() {
  const { t, tx, data } = useSite();
  const list = data.experience || [];
  return (
    <section id="experience" className="bn-sec" aria-labelledby="h-exp">
      <SectionHead id="h-exp" title={t('experience')} />
      <div className="bn-exps">
        {list.map((e, i) => (
          <article key={`${e.company}-${i}`} className={`bn-exp${e.current ? ' is-current' : ''}`}>
            <div className="bn-exp-id">
              <h3 className="bn-exp-co">{e.company}</h3>
              <p className="bn-exp-role">{tx(e.role)}</p>
              {e.location && <p className="bn-exp-loc"><Icon name="location" size={13} />{e.location}</p>}
            </div>
            <p className="bn-exp-desc">{tx(e.desc)}</p>
            <div className="bn-exp-when">
              <span className="bn-exp-period">{e.period || [e.from, e.to || t('present')].filter(Boolean).join(' — ')}</span>
              {e.current && <span className="bn-pillbadge">{t('currentPos')}</span>}
            </div>
            {Array.isArray(e.outcomes) && e.outcomes.length > 0 && (
              <ul className="bn-exp-out">{e.outcomes.map((o, k) => <li key={k}>{tx(o)}</li>)}</ul>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

export function EducationSection() {
  const { t, tx, data } = useSite();
  return (
    <section id="education" className="bn-sec" aria-labelledby="h-edu">
      <SectionHead id="h-edu" title={t('education')} />
      <ol className="bn-timeline">
        {(data.education || []).map((e, i) => (
          <li key={`${e.school}-${i}`}>
            <span className="bn-tl-dot" aria-hidden="true" />
            <p className="bn-tl-year">{e.year}</p>
            <h3 className="bn-tl-title">{tx(e.degree)}</h3>
            <p className="bn-tl-school">{e.school}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
