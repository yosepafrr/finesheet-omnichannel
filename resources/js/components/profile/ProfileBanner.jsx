import React, { useEffect, useState } from 'react';
import { ImageOff, RefreshCw } from 'lucide-react';
import { getProfileBanner, PROFILE_BANNERS, profileBannerUrl } from '../../utils/profileBanners.mjs';

export default function ProfileBanner({ userId }) {
    const storageKey = `finesheet:profile-banner:v1:${userId}`;
    const [banner, setBanner] = useState(() => {
        try {
            const saved = window.localStorage.getItem(storageKey);
            return PROFILE_BANNERS.find((item) => item.photo === saved) || getProfileBanner(userId);
        } catch {
            return getProfileBanner(userId);
        }
    });
    const [failedPhoto, setFailedPhoto] = useState(null);
    const [loading, setLoading] = useState(true);
    useEffect(() => {
        if (!loading) return;
        const timer = window.setTimeout(() => setLoading(false), 8000);
        return () => window.clearTimeout(timer);
    }, [loading, banner.photo]);

    const refreshBanner = () => {
        const index = PROFILE_BANNERS.findIndex((item) => item.photo === banner.photo);
        const next = PROFILE_BANNERS[(index + 1) % PROFILE_BANNERS.length];
        setBanner(next);
        setFailedPhoto(null);
        setLoading(true);
        try {
            window.localStorage.setItem(storageKey, next.photo);
        } catch {
            // The banner can still change when browser storage is unavailable.
        }
    };

    return <div className="relative h-36 overflow-hidden rounded-t-lg bg-[#dce8e7] sm:h-44 lg:h-52 dark:bg-slate-700" data-testid="profile-banner">
        {failedPhoto !== banner.photo ? <img
            key={banner.photo}
            src={profileBannerUrl(banner.photo, 1600)}
            srcSet={[640, 1200, 1600, 2400].map((width) => `${profileBannerUrl(banner.photo, width)} ${width}w`).join(', ')}
            sizes="(min-width: 1536px) 1200px, (min-width: 1024px) calc(100vw - 320px), calc(100vw - 48px)"
            alt={banner.alt}
            width="1600" height="420"
            decoding="async" referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            style={{ objectPosition: banner.position }}
            onLoad={() => setLoading(false)}
            onError={() => { setFailedPhoto(banner.photo); setLoading(false); }}
        /> : <div className="flex h-full items-center justify-center text-[#7c9992] dark:text-slate-400"><ImageOff size={28} aria-label="Banner tidak tersedia" /></div>}
        <button type="button" onClick={refreshBanner} disabled={loading} title="Ganti gambar banner" aria-label="Ganti gambar banner" className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/60 bg-white/95 text-[#304674] shadow-sm transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#304674] focus-visible:ring-offset-2 disabled:cursor-wait sm:right-4 sm:top-4">
            <RefreshCw size={16} className={loading ? 'animate-spin motion-reduce:animate-none' : ''} />
        </button>
        <span role="status" className="sr-only">{loading ? 'Memuat banner...' : failedPhoto === banner.photo ? 'Banner tidak tersedia. Pilih gambar lain.' : banner.alt}</span>
    </div>;
}
