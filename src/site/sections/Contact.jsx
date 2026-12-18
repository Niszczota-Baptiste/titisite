// Formulaire de contact (POST /api/contact, champ piège `website`) + réseaux.
import { useEffect, useRef, useState } from 'react';
import { api, trackEvent } from '../../api/client';
import { Icon } from '../Icon';
import { useSite } from '../SiteContext';
import { CONTACT_EMAIL, SOCIALS } from '../strings';
import { SectionHead } from './common';

const EMPTY = { name: '', email: '', message: '', website: '' };

function ContactBlock() {
  const { t } = useSite();
  const [form, setForm] = useState(EMPTY);
  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  const [errorMsg, setErrorMsg] = useState('');
  const doneRef = useRef(null);
  useEffect(() => { if (status === 'sent' && doneRef.current) doneRef.current.focus(); }, [status]);
  const upd = (k) => (e) => { const v = e.target.value; setForm((f) => ({ ...f, [k]: v })); };

  const mailtoUrl = () => {
    const subject = `[Portfolio] Message de ${form.name || 'visiteur'}`;
    const body = `${form.message}\n\n— ${form.name}${form.email ? ` <${form.email}>` : ''}`;
    return `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (form.message.trim().length < 10) { setStatus('error'); setErrorMsg(t('tooShort')); return; }
    setStatus('sending'); setErrorMsg('');
    trackEvent('contact_submit', 'form');
    try {
      await api.contact.send({ name: form.name, email: form.email, message: form.message, website: form.website });
      setStatus('sent');
    } catch (err) {
      setStatus('error');
      setErrorMsg(err?.body?.error === 'invalid_message' ? t('tooShort') : t('error'));
    }
  };

  return (
    <div className="bn-contact">
      <div className="bn-contact-form glass">
        {status === 'sent' ? (
          <div className="bn-sent" ref={doneRef} tabIndex={-1}>
            <span className="bn-sent-ic"><Icon name="check" size={22} /></span>
            <p className="bn-sent-t">{t('sent')}</p>
            <p className="bn-sent-d">{t('sentText')}</p>
            <button type="button" className="bn-btn bn-btn--ghost bn-btn--sm" onClick={() => { setForm(EMPTY); setStatus('idle'); }}>{t('newMessage')}</button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate={false}>
            <label className="sr-only" htmlFor="c-name">{t('name')}</label>
            <input id="c-name" className="bn-input" placeholder={t('name')} required autoComplete="name" maxLength={120} value={form.name} onChange={upd('name')} />
            <label className="sr-only" htmlFor="c-mail">{t('email')}</label>
            <input id="c-mail" className="bn-input" type="email" placeholder={t('email')} required autoComplete="email" maxLength={200} value={form.email} onChange={upd('email')} />
            <label className="sr-only" htmlFor="c-msg">{t('message')}</label>
            <textarea id="c-msg" className="bn-input" rows={5} placeholder={t('message')} required maxLength={5000} value={form.message} onChange={upd('message')} />
            {/* Champ piège : invisible pour les humains, rempli par les robots naïfs */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
              <label htmlFor="c-web">Website</label>
              <input id="c-web" tabIndex={-1} autoComplete="off" value={form.website} onChange={upd('website')} />
            </div>
            {status === 'error' && (
              <p className="bn-err" role="alert">
                {errorMsg}{' '}
                {errorMsg !== t('tooShort') && <a className="bn-textlink" href={mailtoUrl()}>{t('errorMailto')}</a>}
              </p>
            )}
            <button type="submit" className="bn-btn bn-btn--accent" disabled={status === 'sending'}>
              <Icon name="send" size={16} />{status === 'sending' ? t('sending') : t('send')}
            </button>
          </form>
        )}
      </div>
      <div className="bn-social">
        <p className="bn-kicker">{t('social')}</p>
        <ul>
          {SOCIALS.map((s) => (
            <li key={s.label}>
              <a href={s.href} target={s.href.startsWith('mailto:') ? undefined : '_blank'} rel="noopener noreferrer"
                onClick={() => trackEvent('link_click', `social:${s.label}`)}>
                <span className="bn-social-ic" aria-hidden="true">{s.icon}</span>
                <span className="bn-social-l">{s.label}</span>
                <Icon name="external" size={15} />
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function ContactSection() {
  const { t } = useSite();
  return (
    <section id="contact" className="bn-sec" aria-labelledby="h-contact">
      <SectionHead id="h-contact" title={t('contact')} sub={t('contactSub')} />
      <ContactBlock />
    </section>
  );
}
