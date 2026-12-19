import { expect, test, type Page } from '@playwright/test';

async function mockStockDashboard(page: Page) {
    const metrics = {
        warehouse_value: 600000, available_value: 540000, projected_value: 635000,
        physical_units: 10, available_units: 9, unpriced_skus: 0,
        escrow_total: 95000, escrow_needs_shipping: 95000, escrow_shipped: 0,
    };
    await page.route('**/api/**', async route => {
        const { pathname } = new URL(route.request().url());
        if (pathname === '/api/access/context') return route.fulfill({ json: { is_owner_mode: true } });
        if (pathname === '/api/user') return route.fulfill({ json: { id: 1, name: 'Owner' } });
        if (pathname === '/api/stores') return route.fulfill({ json: [] });
        if (pathname === '/api/master-products/stock-dashboard') {
            return route.fulfill({ json: {
                from: '2026-12-15', to: '2026-12-17', current: metrics,
                points: [
                    { date: '2026-12-16', units_in: 5, units_out: 0, metrics: null },
                    { date: '2026-12-17', units_in: 0, units_out: 1, metrics },
                ],
                movements: { data: [], last_page: 1 },
            } });
        }
        return route.fulfill({ json: { data: [], meta: {}, summary: {} } });
    });
}

test('stock charts render after switching between dashboard and movement views', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await mockStockDashboard(page);

    await page.goto('/stock-management');
    const valuation = page.getByRole('region', { name: 'Tren nilai stok' });
    await expect(valuation.locator('.apexcharts-canvas')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Daftar SKU', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Pergerakan Stok', exact: true }).click();
    const bars = page.locator('.apexcharts-bar-series');
    await expect(bars).toBeVisible();
    const period = page.getByRole('combobox', { name: 'Periode stok' });
    await expect(period).toContainText('1 minggu');
    await period.click();
    await expect(page.getByRole('listbox', { name: 'Periode stok' }).getByRole('option')).toHaveCount(5);
    const refreshed = page.waitForResponse(response => {
        const url = new URL(response.url());
        return url.pathname === '/api/master-products/stock-dashboard' && url.searchParams.get('period') === '3m';
    });
    await page.getByRole('option', { name: '3 bulan', exact: true }).click();
    await refreshed;
    await expect(period).toContainText('3 bulan');
    await expect(bars).toBeVisible();

    await page.getByRole('button', { name: 'Kelola Stok', exact: true }).click();
    await expect(valuation.locator('.apexcharts-canvas')).toBeVisible();
    await page.getByRole('button', { name: 'Pergerakan Stok', exact: true }).click();
    await expect(bars).toBeVisible();
    expect(errors).toEqual([]);
});

test('mobile navigation stays available after content scroll and viewport resize', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await mockStockDashboard(page);
    await page.goto('/stock-management');

    const menu = page.getByRole('button', { name: 'Buka menu navigasi' });
    const content = page.locator('#main-scroll-container');
    await expect(menu).toBeInViewport();
    await content.evaluate(element => element.scrollTo(0, element.scrollHeight));
    await expect.poll(() => content.evaluate(element => element.scrollTop)).toBeGreaterThan(200);

    await page.setViewportSize({ width: 390, height: 780 });
    await expect(menu).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('link', { name: /Toko/ }).click();
    await expect(page).toHaveURL(/\/stores$/);
});
