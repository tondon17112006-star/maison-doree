import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { demoImageSources } from '../services/demo-images';

export function EditorialImage({ name, alt, hero = false }: { name: string; alt: string; hero?: boolean }) {
  const [failed, setFailed] = useState(false);
  const src = `/images/demo-images/${name}-1280.webp`;
  return <div className={`story-photo${hero ? ' story-photo-hero' : ''}`}>
    {failed ? <div className="story-photo-fallback" role="img" aria-label={`${alt} — ảnh chưa sẵn sàng`}><ImageOff aria-hidden="true" size={30} /><span>Maison Dorée</span></div>
      : <img src={src} srcSet={demoImageSources(src)} sizes={hero ? '(max-width: 700px) calc(100vw - 40px), (max-width: 1024px) calc(100vw - 64px), 1200px' : '(max-width: 700px) calc(100vw - 40px), (max-width: 1024px) 45vw, 550px'} width={1280} height={hero ? 720 : 960} alt={alt} loading={hero ? 'eager' : 'lazy'} fetchPriority={hero ? 'high' : 'auto'} decoding="async" onError={() => setFailed(true)} />}
  </div>;
}
