import { useState, type CSSProperties, type ReactNode } from 'react';
import { BACKGROUNDS } from '../config/backgrounds.ts';
import { DEFAULT_BACKGROUND } from '../core/model/photos.ts';
import { chooseBackground } from '../core/plan/background.ts';
import { cx } from '../lib/format.ts';
import { pictureUrl } from '../lib/pictures.ts';
import { useToday } from '../lib/today.ts';
import { useProfile } from '../state/profile.ts';

type Shown = (typeof BACKGROUNDS)[number] | { id: string; url: string; dim: number };
export const nameOf = (b: Shown) => ('url' in b ? 'Your photo' : b.name);

/** The picture this person chose, or the default. */
export function useBackground(): Shown {
  const day = useToday();
  const profile = useProfile((s) => s.profile);
  return chooseBackground(profile?.background ?? DEFAULT_BACKGROUND, BACKGROUNDS, profile?.photos ?? [], day);
}
/** For the screens before anyone has signed in, and for a photo that is out of reach. */
export const DEFAULT_PICTURE: Shown = BACKGROUNDS[0];

/** A picture that fills its box, darkened just enough for the text on it. `tall` boxes on a phone need the larger file. */
export function Artwork({ as: Tag, show, tall, className, children }: { as: 'main' | 'header'; show: Shown; tall?: boolean; className?: string; children: ReactNode }) {
  const [failed, setFailed] = useState<string[]>([]);
  // Someone's own photo may be out of reach without a connection. The site's pictures are kept on the device.
  const b = failed.includes(show.id) && 'url' in show ? DEFAULT_PICTURE : show;
  const own = 'url' in b;
  const focus = own ? '50% 50%' : b.focus;
  return (
    <Tag className={cx('artwork on-art', className)} style={{ '--dim': b.dim } as CSSProperties} data-background={own ? 'photo' : b.id}>
      <div className="artwork-picture" aria-hidden style={own ? undefined : { backgroundImage: `url(${pictureUrl(b.id, 'small')})`, backgroundPosition: focus }}>
        <img
          key={b.id} alt="" decoding="async" fetchPriority="high" style={{ objectPosition: focus }} onError={() => setFailed((f) => [...f, b.id])}
          {...(own ? { src: b.url } : { srcSet: `${pictureUrl(b.id, 'medium')} 1200w, ${pictureUrl(b.id, 'large')} 2400w`, sizes: tall ? 'max(100vw, 90vh)' : '(max-width: 899px) 400px, 100vw', src: pictureUrl(b.id, 'medium') })}
          hidden={failed.includes(b.id)}
        />
      </div>
      {children}
    </Tag>
  );
}
