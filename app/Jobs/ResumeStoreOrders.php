<?php

namespace App\Jobs;

use App\Models\Store;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\Middleware\WithoutOverlapping;

class ResumeStoreOrders implements ShouldQueue, ShouldBeUniqueUntilProcessing
{
    use Queueable;

    public int $tries = 10;
    public int $timeout = 300;
    public int $uniqueFor = 1800;
    public int $backoff = 60;

    public function __construct(public int $storeId) {}

    public function uniqueId(): string
    {
        return (string) $this->storeId;
    }

    public function middleware(): array
    {
        return [(new WithoutOverlapping("order-sync:{$this->storeId}"))->shared()->releaseAfter(30)->expireAfter(330)];
    }

    public function handle(): void
    {
        $store = Store::find($this->storeId);
        if (! $store || $store->plan_sync_from === null || ! $store->plan_sync_until || ! $store->isWithinPlan()) {
            return;
        }
        $from = (int) $store->plan_sync_from;
        $until = (int) $store->plan_sync_until;
        $to = min($until, $from + 14 * 86400);
        $job = match ($store->platform) {
            'Shopee' => new SyncShopeeOrderJob($store->id, 14, false, 'resume', $from, $to),
            'Tiktokshop' => new SyncTiktokOrderJob($store->id, 14, $from, $to, false, 'resume'),
            default => throw new \RuntimeException('Marketplace belum mendukung pemulihan pesanan.'),
        };
        app()->call([$job, 'handle']);

        // A concurrent downgrade invalidates this window. Never clear a newer pause.
        $updated = Store::whereKey($store->id)->where('plan_sync_from', $from)->where('plan_sync_until', $until)
            ->update(['plan_sync_from' => $to < $until ? $to : null, 'plan_sync_until' => $to < $until ? $until : null]);
        if ($updated && $to < $until) {
            self::dispatch($store->id)->onQueue('orders-low');
        }
    }
}
