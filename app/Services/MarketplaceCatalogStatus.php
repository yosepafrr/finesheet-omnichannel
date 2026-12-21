<?php

namespace App\Services;

use App\Models\Product;
use App\Models\Store;
use Carbon\CarbonInterface;

class MarketplaceCatalogStatus
{
    /** @param array<string, string|null> $statuses */
    public function reconcile(Store $store, array $statuses, CarbonInterface $startedAt): void
    {
        $products = Product::query()
            ->where('store_id', $store->id)
            ->where(fn ($query) => $query->whereNull('updated_at')->orWhere('updated_at', '<', $startedAt));

        $products->select(['id', 'product_id', 'product_status'])->chunkById(500, function ($batch) use ($products, $statuses) {
            $changes = [];
            foreach ($batch as $product) {
                $id = (string) $product->product_id;
                $status = array_key_exists($id, $statuses)
                    ? $statuses[$id]
                    : ($product->listingStatus() === 'deleted' ? null : Product::UNAVAILABLE_STATUS);

                // Only a detail sync can reactivate a listing and refresh its SKU data.
                if ($status && $status !== $product->product_status && ! in_array($status, Product::LISTING_STATUSES['active'], true)) {
                    $changes[$status][] = $product->id;
                }
            }

            foreach ($changes as $status => $ids) {
                (clone $products)->whereIn('id', $ids)->update(['product_status' => $status]);
            }
        });
    }
}
