import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { i18n } from '../data/i18n';
import { photos as defaultPhotos } from '../data/photos';
import { usePageMeta } from '../hooks/usePageMeta';
import { PhotoGrid } from '../components/photos/PhotoGrid';
import { SubHeader } from '../site/Chrome';
import { SiteFrame } from '../site/SiteFrame';
import { useSite } from '../site/SiteContext';
import { ACCENT } from '../site/strings';

const ACC = { hex: ACCENT.hex, rgb: ACCENT.rgb };

// Galerie complète : toutes les photos, filtres par catégorie, lightbox.
// Accessible depuis « Voir toutes les photos » dans « Ce que je crée ».
export default function PhotosPage() {
  return (
    <SiteFrame page="creations" mood="photos">
      <Gallery />
    </SiteFrame>
  );
}

function Gallery() {
  const { t, lang } = useSite();
  const oldT = i18n[lang] || i18n.fr;
  const [photos, setPhotos] = useState(null);
  usePageMeta(t('photos'), oldT.photos?.subtitle);

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    let cancelled = false;
    api.list('photos')
      .then((rows) => { if (!cancelled) setPhotos(rows?.length ? rows : defaultPhotos); })
      .catch(() => { if (!cancelled) setPhotos(defaultPhotos); });
    return () => { cancelled = true; };
  }, []);

  return (
    <>
      <SubHeader crumbs={[{ label: t('photos') }]} />
      <div className="bn-wrap" style={{ paddingBottom: 96 }}>
        <header className="bn-subhead" style={{ marginBottom: 40 }}>
          <h1 className="bn-h1"><span className="bn-h-line" aria-hidden="true" />{t('photos')}</h1>
          <p className="bn-subhead-sub">{t('photosSub')}</p>
        </header>
        {photos === null ? (
          <p className="bn-muted bn-center" style={{ padding: '60px 0' }}>{t('loading')}</p>
        ) : photos.length === 0 ? (
          <p className="bn-photos-empty">{t('photosEmpty')}</p>
        ) : (
          <PhotoGrid items={photos} t={oldT} acc={ACC} />
        )}
      </div>
    </>
  );
}
