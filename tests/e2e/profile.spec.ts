import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { getProfileBanner, PROFILE_BANNERS, profileBannerUrl } from '../../resources/js/utils/profileBanners.mjs';

async function mockProfile(page, overrides = {}) {
    let user = { id: 1, name: 'Pengguna Finesheet', email: 'tester@example.com', email_verified_at: null, phone: null, phone_verified_at: null, google_linked_at: null, google_email: null, password_login_enabled: true, ...overrides };
    let pending = {};
    await page.route('**/api/**', async route => {
        const path = new URL(route.request().url()).pathname;
        let result = {};
        if (path === '/api/user') result = user;
        if (path === '/api/access/context') result = { is_owner_mode: true, active_profile: null, display_name: user.name, permissions: [], available_profiles: [] };
        if (path === '/api/stores') result = [];
        if (path === '/api/profile/identities') result = { user, pending, google_enabled: true, whatsapp_enabled: true };
        if (path === '/api/profile' && route.request().method() === 'PUT') user = { ...user, name: route.request().postDataJSON().name };
        if (path === '/api/profile/phone/request') pending = { phone: { id: 'phone-challenge', status: 'sent', target: '+6281234567890' } };
        if (path === '/api/profile/phone/verify') { user = { ...user, phone: '+6281234567890', phone_verified_at: '2026-12-04T00:00:00Z' }; pending = {}; }
        await route.fulfill({ json: result });
    });
}

test('banner selection is stable, varied and does not send account identifiers', () => {
    expect(getProfileBanner(1)).toEqual(getProfileBanner('1'));
    expect(new Set(Array.from({ length: 32 }, (_, i) => getProfileBanner(i + 1).photo)).size).toBe(PROFILE_BANNERS.length);
    const url = new URL(profileBannerUrl(getProfileBanner('private-user-id').photo, 1200));
    expect(url.hostname).toBe('images.unsplash.com');
    expect(url.searchParams.get('w')).toBe('1200');
    expect(url.href).not.toContain('private-user-id');
});

for (const width of [1440, 390]) {
    test(`profile editing and verification remain usable at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await mockProfile(page);
        const fixture = await readFile('public/images/google-g.png');
        await page.route('https://images.unsplash.com/**', route => route.fulfill({ contentType: 'image/png', body: fixture }));
        await page.goto('/profile');
        const banner = page.getByTestId('profile-banner').locator('img');
        await expect(banner).toBeVisible();
        expect(await banner.getAttribute('referrerpolicy')).toBe('no-referrer');
        const source = await banner.getAttribute('src');
        await page.reload();
        await expect(banner).toHaveAttribute('src', source!);
        await expect(page.getByRole('button', { name: 'Ganti gambar banner', exact: true })).toBeEnabled();
        await page.getByRole('button', { name: 'Ganti gambar banner', exact: true }).click();
        await expect(banner).not.toHaveAttribute('src', source!);
        const changedSource = await banner.getAttribute('src');
        await page.reload();
        await expect(banner).toHaveAttribute('src', changedSource!);
        await page.getByRole('button', { name: 'Edit profil', exact: true }).click();
        await page.getByLabel('Nama lengkap', { exact: true }).fill('Nama Baru');
        await page.getByRole('button', { name: 'Simpan nama' }).click();
        await expect(page.getByRole('region', { name: 'Identitas profil' }).getByRole('heading', { name: 'Nama Baru' }).filter({ visible: true })).toBeVisible();
        await page.getByRole('button', { name: 'Tautkan', exact: true }).click();
        await page.getByLabel('Nomor WhatsApp', { exact: true }).fill('081234567890');
        await page.getByLabel('Password akun saat ini', { exact: true }).fill('Password42');
        await page.getByRole('button', { name: 'Kirim OTP WhatsApp', exact: true }).click();
        await page.getByLabel('Kode OTP WhatsApp', { exact: true }).fill('123456');
        await page.getByRole('button', { name: 'Verifikasi nomor HP', exact: true }).click();
        await expect(page.getByRole('button', { name: 'Lepas nomor HP' })).toBeVisible();
        await page.getByText('Ubah password', { exact: true }).click();
        await page.getByLabel('Password baru', { exact: true }).fill('Password42');
        await page.getByRole('button', { name: 'Tampilkan password baru', exact: true }).click();
        await expect(page.getByLabel('Password baru', { exact: true })).toHaveAttribute('type', 'text');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect(await page.locator('#main-scroll-container').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    });
}

test('unavailable CDN does not block passwordless Google profile', async ({ page }) => {
    await mockProfile(page, { password_login_enabled: false, google_linked_at: '2026-12-04T00:00:00Z', google_email: 'tester@example.com' });
    await page.route('https://images.unsplash.com/**', route => route.abort());
    await page.goto('/profile');
    await expect(page.getByLabel('Banner tidak tersedia')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Ganti gambar banner', exact: true })).toBeEnabled();
    const fixture = await readFile('public/images/google-g.png');
    await page.unroute('https://images.unsplash.com/**');
    await page.route('https://images.unsplash.com/**', route => route.fulfill({ contentType: 'image/png', body: fixture }));
    await page.getByRole('button', { name: 'Ganti gambar banner', exact: true }).click();
    await expect(page.getByTestId('profile-banner').locator('img')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Metode login' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Lepas Google' })).toBeDisabled();
    await expect(page.getByRole('link', { name: 'Verifikasi ulang Google' })).toBeVisible();
});

test('banner preferences are isolated per account and ignore invalid saved photos', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('finesheet:profile-banner:v1:1', 'invalid-photo');
        localStorage.setItem('finesheet:profile-banner:v1:2', 'photo-1464822759023-fed622ff2c3b');
    });
    await mockProfile(page);
    const fixture = await readFile('public/images/google-g.png');
    await page.route('https://images.unsplash.com/**', route => route.fulfill({ contentType: 'image/png', body: fixture }));
    await page.goto('/profile');
    await expect(page.getByTestId('profile-banner').locator('img')).toHaveAttribute('src', profileBannerUrl(getProfileBanner(1).photo, 1600));
    await page.getByRole('button', { name: 'Ganti gambar banner', exact: true }).click();
    expect(await page.evaluate(() => localStorage.getItem('finesheet:profile-banner:v1:2'))).toBe('photo-1464822759023-fed622ff2c3b');
});
