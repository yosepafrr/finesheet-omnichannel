<?php

namespace App\Jobs;

use App\Models\Store;
use App\Services\MarketplaceCatalogStatus;
use App\Services\TiktokService;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use RuntimeException;
use Throwable;

class SyncTiktokProductJob implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public int $timeout = 300;

    public int $uniqueFor = 1800;

    public function __construct(public ?int $storeId = null) {}

    public function uniqueId(): string
    {
        return (string) ($this->storeId ?? 'all');
    }

    public function handle(TiktokService $tiktok, MarketplaceCatalogStatus $catalogStatus): void
    {
        $stores = Store::query()
            ->where('platform', 'Tiktokshop')
            ->when($this->storeId, fn ($query) => $query->where('id', $this->storeId))
            ->get();

        foreach ($stores as $store) {
            if (! $store->isWithinPlan()) {
                continue;
            }
            try {
                $startedAt = now();
                $pageToken = '';
                $seenTokens = [];
                $statuses = [];

                do {
                    $response = $tiktok->getProductList($store, $pageToken);

                    foreach ($response['data']['products'] as $product) {
                        if (empty($product['id'])) {
                            throw new RuntimeException('Daftar produk TikTok Shop tidak lengkap.');
                        }
                        $statuses[(string) $product['id']] = isset($product['status'])
                            ? strtoupper(trim($product['status'])) : null;
                    }

                    $nextPageToken = (string) ($response['data']['next_page_token'] ?? '');
                    if ($nextPageToken === '') {
                        break;
                    }
                    if (isset($seenTokens[$nextPageToken])) {
                        throw new RuntimeException('Token halaman produk TikTok Shop berulang.');
                    }

                    $seenTokens[$nextPageToken] = true;
                    $pageToken = $nextPageToken;
                } while (true);

                $catalogStatus->reconcile($store, $statuses, $startedAt);
                foreach ($statuses as $productId => $status) {
                    HandleTiktokProductWebhookJob::dispatch($store->shopee_shop_id, (string) $productId, $status)
                        ->onQueue('products');
                }

                Log::info('TikTok product detail jobs queued', [
                    'store_id' => $store->id,
                    'count' => count($statuses),
                ]);
            } catch (Throwable $e) {
                Log::error('TikTok product list sync failed', [
                    'store_id' => $store->id,
                    'error' => $e->getMessage(),
                ]);

                if ($this->storeId) {
                    throw $e;
                }
            }
        }
    }
}
