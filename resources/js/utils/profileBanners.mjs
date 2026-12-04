// Curated landscape photos, served directly by Unsplash's image CDN.
export const PROFILE_BANNERS = [
    { photo: 'photo-1464822759023-fed622ff2c3b', alt: 'Puncak pegunungan di bawah langit biru', position: 'center 47%' },
    { photo: 'photo-1501785888041-af3ef285b470', alt: 'Danau tenang di antara pegunungan', position: 'center 52%' },
    { photo: 'photo-1470770841072-f978cf4d019e', alt: 'Pegunungan dan pantulannya di permukaan danau', position: 'center 50%' },
    { photo: 'photo-1441974231531-c6227db76b6e', alt: 'Cahaya matahari di antara pepohonan hutan', position: 'center 45%' },
    { photo: 'photo-1500530855697-b586d89ba3ee', alt: 'Panorama alam terbuka dan perbukitan', position: 'center 50%' },
    { photo: 'photo-1469474968028-56623f02e42e', alt: 'Lembah pegunungan disinari matahari', position: 'center 48%' },
    { photo: 'photo-1519681393784-d120267933ba', alt: 'Puncak bersalju di bawah langit malam', position: 'center 50%' },
    { photo: 'photo-1473448912268-2022ce9509d8', alt: 'Pemandangan hutan yang hijau', position: 'center 42%' },
];

export function getProfileBanner(userId) {
    // Stable across sessions/devices. No account data is included in CDN requests.
    let hash = 2166136261;
    for (const char of String(userId ?? 'finesheet')) {
        hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    }
    return PROFILE_BANNERS[hash % PROFILE_BANNERS.length];
}

export function profileBannerUrl(photo, width) {
    return `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=${width}&q=80`;
}
