<?php

namespace App\Services;

use App\Models\MasterProductVariant;
use App\Models\Order;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class StockProfileDashboard
{
    public const EMPTY_METRICS = [
        'skus' => 0,
        'physical_units' => 0,
        'available_units' => 0,
        'on_order_units' => 0,
        'unpriced_skus' => 0,
        'warehouse_value' => 0,
        'available_value' => 0,
        'escrow_needs_shipping' => 0,
        'escrow_shipped' => 0,
    ];

    public function __construct(
        private readonly OrderEscrowService $orders,
        private readonly MarketplaceEscrowSnapshotService $escrow,
        private readonly ProductHppService $hpp,
    ) {}

    public function metrics(User $user, bool $includeEscrow = true): array
    {
        $variants = MasterProductVariant::query()->where('user_id', $user->id)
            ->with(['stockProfile', 'bundleComponents.componentVariant'])->get()->keyBy('id');
        $metrics = ['all' => self::EMPTY_METRICS, '0' => self::EMPTY_METRICS];

        foreach ($variants as $variant) {
            $profileId = $variant->stock_profile_id ?? 0;
            $metrics[$profileId] ??= self::EMPTY_METRICS;
            $metrics[$profileId]['skus']++;
            $metrics['all']['skus']++;

            if (! $variant->stockProfile || $variant->isDropship() || $variant->is_bundle) {
                continue;
            }

            $physical = max(0, $variant->on_hand);
            $available = $variant->availableStock();
            foreach (['all', $profileId] as $key) {
                $metrics[$key]['physical_units'] += $physical;
                $metrics[$key]['available_units'] += $available;
                $metrics[$key]['on_order_units'] += $variant->on_order;
                $metrics[$key]['unpriced_skus'] += (int) ($physical > 0 && (float) $variant->hpp <= 0);
                $metrics[$key]['warehouse_value'] += $physical * (float) $variant->hpp;
                $metrics[$key]['available_value'] += $available * (float) $variant->hpp;
            }
        }

        $pendingQuantities = [];
        Order::query()->whereIn('store_id', app(PlanAccess::class)->activeStoreIds($user))
            ->whereIn('order_status', $includeEscrow ? $this->orders->realtimeStatuses() : $this->orders->needsShippingStatuses())
            ->with(['returns', 'packages', 'store', 'orderProducts'])
            ->chunkById(200, function ($orders) use (&$metrics, &$pendingQuantities, $variants, $user, $includeEscrow) {
                $this->hpp->primeMasterVariants($user->id, $orders->flatMap->orderProducts->pluck('sku')->all());

                foreach ($orders as $order) {
                    $category = $this->orders->category($order);
                    if (! in_array($category, $this->escrow->defaultCategories(), true)) {
                        continue;
                    }

                    $needsShipping = $category === OrderEscrowService::CATEGORY_NEEDS_SHIPPING;
                    $weights = $this->orderProfileWeights($order, $variants, $pendingQuantities, $needsShipping);
                    if (! $includeEscrow || $this->escrow->hasEnteredSellerBalance($order)) {
                        continue;
                    }

                    $field = $needsShipping ? 'escrow_needs_shipping' : 'escrow_shipped';
                    $amount = (int) round($this->escrow->estimatedOrderAmount($order) * 100);
                    $metrics['all'][$field] += $amount / 100;
                    if ($amount === 0) {
                        continue;
                    }

                    $weightTotal = array_sum($weights);
                    $remaining = $amount;
                    $lastProfile = array_key_last($weights);
                    foreach ($weights as $profileId => $weight) {
                        $share = $profileId === $lastProfile ? $remaining : (int) ($amount * $weight / $weightTotal);
                        $metrics[$profileId] ??= self::EMPTY_METRICS;
                        $metrics[$profileId][$field] += $share / 100;
                        $remaining -= $share;
                    }
                }
            });

        // Imported orders may exist before their stock reservation is recorded.
        foreach ($pendingQuantities as $variantId => $quantity) {
            $variant = $variants->get($variantId);
            if (! $variant?->stockProfile || $variant->isDropship() || $variant->is_bundle) {
                continue;
            }

            $unallocated = max(0, $quantity - $variant->on_order);
            $units = min($unallocated, $variant->availableStock());
            foreach (['all', $variant->stock_profile_id] as $key) {
                $metrics[$key]['on_order_units'] += $unallocated;
                $metrics[$key]['available_units'] -= $units;
                $metrics[$key]['available_value'] -= $units * (float) $variant->hpp;
            }
        }

        return $metrics;
    }

    private function orderProfileWeights(Order $order, Collection $variants, array &$pendingQuantities, bool $needsShipping): array
    {
        $weights = [];
        $usePrices = $order->orderProducts->contains(fn ($item) => (float) $item->price > 0);

        foreach ($order->orderProducts as $item) {
            $item->setRelation('order', $order);
            $resolved = $this->hpp->masterVariantForOrderItem($item);
            $variant = $variants->get($resolved?->id);
            $quantity = max(0, (int) $item->quantity_purchased);
            $weight = $quantity * ($usePrices ? max(0, (float) $item->price) : 1);
            $components = $variant?->is_bundle ? $variant->bundleComponents->filter(fn ($component) => $component->componentVariant) : collect();
            if ($components->isEmpty()) {
                if ($needsShipping && $variant) {
                    $pendingQuantities[$variant->id] = ($pendingQuantities[$variant->id] ?? 0) + $quantity;
                }
                $profileId = $variant?->stock_profile_id ?? 0;
                $weights[$profileId] = ($weights[$profileId] ?? 0) + $weight;

                continue;
            }

            $useCosts = $components->every(fn ($component) => (float) $component->componentVariant->hpp > 0);
            $componentWeights = $components->map(fn ($component) => max(1, (int) $component->quantity)
                * ($useCosts ? (float) $component->componentVariant->hpp : 1));
            $componentTotal = $componentWeights->sum();
            foreach ($components as $index => $component) {
                if ($needsShipping) {
                    $componentId = $component->component_variant_id;
                    $pendingQuantities[$componentId] = ($pendingQuantities[$componentId] ?? 0) + $quantity * max(1, (int) $component->quantity);
                }
                $profileId = $component->componentVariant->stock_profile_id ?? 0;
                $weights[$profileId] = ($weights[$profileId] ?? 0) + $weight * $componentWeights[$index] / $componentTotal;
            }
        }

        return array_filter($weights) ?: [0 => 1];
    }

    public function capture(User $user): void
    {
        $date = now(config('app.timezone'))->toDateString();
        DB::table('stock_daily_snapshots')->upsert([[
            'user_id' => $user->id,
            'snapshot_date' => $date,
            'metrics' => json_encode($this->metrics($user), JSON_THROW_ON_ERROR),
        ]], ['user_id', 'snapshot_date'], ['metrics']);
    }

    public function warehouseValue(User $user): float
    {
        return (float) MasterProductVariant::query()
            ->where('master_product_variants.user_id', $user->id)->where('is_bundle', false)
            ->where('on_hand', '>', 0)->where('hpp', '>', 0)
            ->join('stock_profiles', 'stock_profiles.id', '=', 'master_product_variants.stock_profile_id')
            ->whereIn('stock_profiles.kind', ['owned', 'production'])
            ->selectRaw('COALESCE(SUM(on_hand * hpp), 0) AS value')->value('value');
    }
}
