<?php

use App\Jobs\SyncShopeeOrderJob;
use App\Jobs\SyncShopeeProductJob;
use App\Jobs\SyncShopeeReturnJob;
use App\Jobs\SyncStoreLogisticsJob;
use App\Jobs\SyncTiktokOrderJob;
use App\Jobs\SyncTiktokProductJob;
use App\Jobs\SyncTiktokUnsettledJob;
use App\Models\Store;
use App\Models\StockProfile;
use App\Models\User;
use App\Services\StockProfileDashboard;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Artisan::command('stock:snapshot {--user_id= : Batasi ke satu owner}', function (StockProfileDashboard $dashboard) {
    User::query()->whereIn('id', StockProfile::query()->select('user_id'))
        ->when($this->option('user_id'), fn ($query, $id) => $query->whereKey($id))
        ->eachById(fn (User $user) => $dashboard->capture($user));
})->purpose('Simpan nilai stok dan estimasi escrow per profil untuk hari ini');

Schedule::command('stock:snapshot')->dailyAt('23:55')->timezone(config('app.timezone'))->withoutOverlapping();

Schedule::call(fn () => app(\App\Services\AccountNotifications::class)->sendPaymentReminders())
    ->dailyAt('07:00')->timezone('Asia/Jakarta')->name('account-payment-reminders')->withoutOverlapping();

Schedule::call(function () {
    $selection = app(\App\Services\StorePlanSelection::class);
    Store::query()->select('user_id')->groupBy('user_id')
        ->havingRaw('COUNT(*) > 2 OR COUNT(plan_sync_from) > 0')
        ->orderBy('user_id')->pluck('user_id')->each(function ($ownerId) use ($selection) {
            try {
                $selection->reconcile($ownerId);
            } catch (\Throwable $error) {
                report($error);
            }
        });
})->everyFiveMinutes()->name('reconcile-store-plans')->withoutOverlapping();

Schedule::call(function () {
    \App\Models\ShopeeBoostSetting::where('enabled', true)
        ->where(fn ($q) => $q->whereNull('next_check_at')->orWhere('next_check_at', '<=', now()))
        ->select(['id', 'store_id'])->chunkById(100, function ($settings) {
            foreach ($settings as $setting) {
                \App\Jobs\SyncShopeeBoostJob::dispatch($setting->store_id);
            }
        });
})->everyMinute()->name('dispatch-shopee-product-boost')->withoutOverlapping(5);

Schedule::call(function () {
    Store::query()
        ->whereIn('platform', ['Shopee', 'Tiktokshop'])
        ->select(['id', 'platform'])
        ->chunkById(100, function ($stores) {
            foreach ($stores as $store) {
                if ($store->platform === 'Shopee') {
                    SyncShopeeOrderJob::dispatch($store->id, 14, false, 'scheduled')->onQueue('orders-low');
                    SyncShopeeReturnJob::dispatch($store->id)->onQueue('orders-low');
                } else {
                    SyncTiktokOrderJob::dispatch($store->id, 14, null, null, false, 'scheduled')->onQueue('orders-low');
                }
            }
        });
})->cron('0,30 * * * *')
    ->name('dispatch-scheduled-order-sync')
    ->withoutOverlapping(25);

Schedule::call(function () {
    dispatch(new SyncShopeeProductJob)->onQueue('products');
    dispatch(new SyncTiktokProductJob)->onQueue('products');
})->hourly();

Schedule::call(function () {
    Store::query()
        ->whereIn('platform', ['Shopee', 'Tiktokshop'])
        ->select(['id'])
        ->chunkById(100, function ($stores) {
            foreach ($stores as $store) {
                SyncStoreLogisticsJob::dispatch($store->id, false, 'scheduled')->onQueue('logistics');
            }
        });
})->cron('10,40 * * * *')
    ->name('dispatch-scheduled-logistics-sync')
    ->withoutOverlapping(25);
Schedule::command('tokens:refresh')
    ->everyFifteenMinutes()
    ->name('refresh-marketplace-tokens')
    ->withoutOverlapping(10);

Schedule::call(function () {
    Store::query()
        ->where('platform', 'Tiktokshop')
        ->select('id')
        ->chunkById(100, function ($stores) {
            foreach ($stores as $store) {
                SyncTiktokUnsettledJob::dispatch($store->id)->onQueue('orders-low');
            }
        });
})->everyFifteenMinutes()
    ->name('dispatch-tiktok-unsettled-sync')
    ->withoutOverlapping(10);

Schedule::command('sync:shopee-escrow --days=180')
    ->hourlyAt(20)
    ->name('dispatch-shopee-escrow-reconciliation')
    ->withoutOverlapping(55);

Schedule::command('sync:tiktok-escrow --days=180')
    ->hourlyAt(25)
    ->name('dispatch-tiktok-escrow-reconciliation')
    ->withoutOverlapping(55);

Schedule::command('sync:shopee-returns --days=180')
    ->dailyAt('02:20')
    ->name('dispatch-shopee-return-backfill')
    ->withoutOverlapping(180);

Schedule::command('sync:shopee-ads --days=2 --queue=orders-low')
    ->hourlyAt(35)
    ->name('dispatch-shopee-ads-spend-sync')
    ->withoutOverlapping(55);

Schedule::command('sync:tiktok-ads --days=3 --queue=orders-low')
    ->hourlyAt(45)
    ->name('dispatch-tiktok-ads-spend-sync')
    ->withoutOverlapping(55);
