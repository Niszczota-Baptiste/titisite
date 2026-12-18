// « Musique » : le lecteur (état global dans MusicPlayerContext, qui survit aux
// changements de page — le mini-lecteur flottant en est l'autre visage).
import { useEffect } from 'react';
import { trackEvent } from '../../api/client';
import { AmbientEffect } from '../../components/writing/AmbientEffect';
import { useMusicPlayer } from '../../music/MusicPlayerContext';
import { IconBtn } from '../Chrome';
import { Icon } from '../Icon';
import { useSite } from '../SiteContext';
import { ACCENT } from '../strings';
import { SectionHead } from './common';

const HEIGHTS = [10, 22, 14, 26, 8, 18, 24, 12, 20, 9, 16, 25, 11, 19, 7, 23, 13, 21, 10, 17];

function mmss(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
function durationSec(d) {
  const [m, s] = String(d || '0:00').split(':').map(Number);
  return (m || 0) * 60 + (s || 0);
}

export function MusicSection() {
  const { t, reduced, data, go, focusTrack, setFocusTrack } = useSite();
  const player = useMusicPlayer();
  const tracks = data.tracks || [];
  const { playing, progress, elapsed, volume, shuffle, repeat, setVolume, setShuffle, setRepeat, prev, next, seekTo } = player;
  const toggle = (i) => player.toggle(i, tracks);

  useEffect(() => {
    if (focusTrack == null) return;
    if (playing !== focusTrack) player.toggle(focusTrack, tracks);
    setFocusTrack(null);
  }, [focusTrack]); // eslint-disable-line

  // Le lecteur global peut tenir une autre liste (ouverte ailleurs) : on ne
  // montre l'état « en lecture » que si c'est bien la nôtre.
  const sameList = player.tracks.length === 0
    || (player.tracks.length === tracks.length && player.tracks.every((x, i) => x?.title === tracks[i]?.title));
  const curIdx = sameList ? playing : null;
  const cur = curIdx != null ? tracks[curIdx] : null;
  const pct = curIdx != null ? progress[curIdx] || 0 : 0;
  const hasAudio = !!cur?.filename;
  const elapsedTxt = cur ? (hasAudio ? mmss(elapsed[curIdx]) : mmss((durationSec(cur.duration) * pct) / 100)) : '0:00';
  const totalTxt = cur ? (hasAudio ? '0:30' : cur.duration || '—') : '—';

  const goLore = (tr) => {
    trackEvent('link_click', `lore:${tr.title || tr.loreSlug}`);
    go(`/projets/ecriture/${tr.loreSlug}${tr.loreEntry ? `/${tr.loreEntry}` : ''}`);
  };

  return (
    <section id="music" className="bn-sec" aria-labelledby="h-music">
      {cur && <AmbientEffect effect={cur.effect || 'none'} accent={ACCENT.hex} />}
      <SectionHead id="h-music" title={t('music')} sub={t('musicSub')} />
      <div className={`bn-player glass${cur ? ' is-playing' : ''}`}>
        <div className="bn-player-top">
          <div className="bn-np">
            <p className="bn-kicker">{t('nowPlaying')}</p>
            <p className="bn-np-title" aria-live="polite">{cur ? cur.title : '—'}</p>
            <p className="bn-np-sub">{cur ? <>{cur.genre}{hasAudio && <> · {t('clip')}</>}</> : t('noFile')}</p>
          </div>
          <div className="bn-player-side">
            <div className={`bn-wave${cur && !reduced ? ' is-on' : ''}`} aria-hidden="true">
              {HEIGHTS.map((h, i) => <i key={i} style={{ '--h': `${h}px`, animationDelay: `${i * 0.04}s`, animationDuration: `${0.5 + (i % 5) * 0.08}s` }} />)}
            </div>
            <label className="bn-vol"><Icon name="volume" size={16} /><span className="sr-only">{t('volume')}</span>
              <input type="range" min="0" max="100" value={Math.round(volume * 100)} onChange={(e) => setVolume(Number(e.target.value) / 100)} />
            </label>
          </div>
        </div>
        <input type="range" className="bn-range" min="0" max="100" step="0.5" value={pct} disabled={!cur}
          aria-label={t('nowPlaying')} aria-valuetext={cur ? `${elapsedTxt} / ${totalTxt}` : '0:00'}
          onChange={(e) => seekTo(Number(e.target.value))} />
        <div className="bn-times"><span>{elapsedTxt}</span><span>{totalTxt}</span></div>
        <div className="bn-ctrls">
          <IconBtn icon="prev" label={t('prev')} onClick={() => (sameList && player.tracks.length ? prev() : toggle(0))} className="bn-ibtn--ghost" />
          <button type="button" className="bn-play" aria-label={cur ? t('pause') : t('play')} onClick={() => toggle(curIdx != null ? curIdx : (sameList && player.current != null ? player.current : 0))} disabled={!tracks.length}>
            <Icon name={cur ? 'pause' : 'play'} size={20} />
          </button>
          <IconBtn icon="next" label={t('next')} onClick={() => (sameList && player.tracks.length ? next() : toggle(0))} className="bn-ibtn--ghost" />
          <span className="bn-ctrl-sep" aria-hidden="true" />
          <IconBtn icon="shuffle" label={t('shuffle')} pressed={shuffle} onClick={() => setShuffle(!shuffle)} size={16} className="bn-ibtn--ghost" />
          <IconBtn icon="repeat" label={t('repeat')} pressed={repeat} onClick={() => setRepeat(!repeat)} size={16} className="bn-ibtn--ghost" />
        </div>
        {tracks.length === 0 ? <p className="bn-player-empty">{t('noFile')}</p> : (
          <ol className="bn-tracks">
            {tracks.map((tr, i) => {
              const on = curIdx === i;
              const tp = progress[i] || 0;
              return (
                <li key={`${tr.title}-${i}`}>
                  <div className="bn-track-row">
                    <button type="button" className={`bn-track${on ? ' is-on' : ''}`} aria-pressed={on} onClick={() => toggle(i)}>
                      <span className="bn-track-btn" aria-hidden="true"><Icon name={on ? 'pause' : 'play'} size={13} /></span>
                      <span className="bn-track-b">
                        <span className="bn-track-t">{tr.title}</span>
                        <span className="bn-track-g">{tr.genre}{tr.filename && <> · {t('clip')}</>}</span>
                      </span>
                      <span className="bn-track-d">{tr.filename ? '0:30' : tr.duration}</span>
                      {on && <span className="bn-track-bar" style={{ width: `${tp}%` }} aria-hidden="true" />}
                    </button>
                    {tr.loreSlug && (
                      <button type="button" className="bn-track-lore" title={t('lore')} onClick={() => goLore(tr)}>
                        <Icon name="feather" size={12} />Lore
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
