<?php

namespace App\Services;

use App\Models\MasterProductVariant;
use App\Models\Order;
use App\Models\OrderReturn;
use App\Models\PayableEvent;
use App\Models\PayablePeriod;
use App\Models\Product;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\SupplierProductMapping;
use App\Models\VariantProduct;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class PayableService
{
    private const SHOPEE_STATUS_RETURN_FALLBACK_NOTE = 'Shopee return fallback: TO_RETURN';

    private const CANCELLATION_TYPES = ['ORDER_CANCEL', 'BUYER_CANCEL', 'SELLER_LATE_CANCEL'];

    public function __construct(
        private ProductHppService $hppService,
        private LogisticsStatusNormalizer $logisticsNormalizer,
    ) {}

    /**
     * Get or create the payable period for a given date, user, and supplier.
     */
    public function getPeriodForDate(Carbon $date, int $userId, Supplier $supplier): ?PayablePeriod
    {
        // 1. Check if there is ANY period (manual or auto) that covers this date for this supplier
        $existingPeriod = PayablePeriod::where('user_id', $userId)
            ->where('supplier_id', $supplier->id)
            ->where('start_date', '<=', $date)
            ->where('end_date', '>=', $date)
            ->first();

        if ($existingPeriod) {
            return $existingPeriod;
        }

        $firstPeriodStart = $supplier->first_period_start;
        if (! $firstPeriodStart) {
            return null;
        }

        // If the date is before the first period start AND no manual period covers it, ignore it (historical data)
        if ($date->lt($firstPeriodStart)) {
            return null;
        }

        [$periodStart, $periodEnd] = $this->periodBoundsForDate($date, $supplier);

        $periodName = 'Periode '.$periodStart->format('d M Y').' - '.$periodEnd->format('d M Y');

        return PayablePeriod::firstOrCreate(
            [
                'user_id' => $userId,
                'supplier_id' => $supplier->id,
                'start_date' => $periodStart,
            ],
            [
                'name' => $periodName,
                'end_date' => $periodEnd,
                'payment_status' => 'UNPAID',
                'is_closed' => false,
                'is_manual' => false,
            ]
        );
    }

    /**
     * Pre-create ALL consecutive periods from $start up to now for a given user and supplier
     * so there are no gaps even when intermediate periods have no events.
     */
    public function ensureAllPeriods(Carbon $start, int $userId, Supplier $supplier): void
    {
        $firstPeriodStart = $supplier->first_period_start;
        if (! $firstPeriodStart) {
            return;
        }

        if ($start->lt($firstPeriodStart)) {
            $start = $firstPeriodStart->copy();
        }

        $now = Carbon::now(); // only create periods that have already started

        $cursor = $firstPeriodStart->copy();

        while ($cursor->lte($now)) {
            $periodEnd = $this->nextPeriodStart($cursor, $supplier)->subSecond();
            $periodName = 'Periode '.$cursor->format('d M Y').' - '.$periodEnd->format('d M Y');

            PayablePeriod::firstOrCreate(
                [
                    'user_id' => $userId,
                    'supplier_id' => $supplier->id,
                    'start_date' => $cursor->copy(),
                ],
                [
                    'name' => $periodName,
                    'end_date' => $periodEnd,
                    'payment_status' => 'UNPAID',
                    'is_closed' => false,
                    'is_manual' => false,
                ]
            );

            $cursor = $this->nextPeriodStart($cursor, $supplier);
        }

        Log::info("PayableService::ensureAllPeriods created periods for supplier {$supplier->id} from {$firstPeriodStart} to {$now}");
    }

    /**
     * Return gapless period boundaries for fixed-day and calendar-month periods.
     */
    private function periodBoundsForDate(Carbon $date, Supplier $supplier): array
    {
        $anchor = $supplier->first_period_start->copy();

        if (($supplier->period_type ?? 'days') !== 'months') {
            $lengthDays = max(1, (int) ($supplier->period_length_days ?? 14));
            $diffDays = $anchor->diffInDays($date, false);
            $periodsPassed = (int) floor($diffDays / $lengthDays);
            $periodStart = $anchor->copy()->addDays($periodsPassed * $lengthDays);

            return [$periodStart, $periodStart->copy()->addDays($lengthDays)->subSecond()];
        }

        $lengthMonths = max(1, (int) ($supplier->period_length_months ?? 1));
        $monthsPassed = (($date->year - $anchor->year) * 12) + ($date->month - $anchor->month);
        $periodsPassed = max(0, intdiv(max(0, $monthsPassed), $lengthMonths));
        $periodStart = $anchor->copy()->addMonthsNoOverflow($periodsPassed * $lengthMonths);

        // Before the selected cutoff time on day one, the prior period is still active.
        if ($date->lt($periodStart) && $periodsPassed > 0) {
            $periodStart = $anchor->copy()->addMonthsNoOverflow(($periodsPassed - 1) * $lengthMonths);
        }

        $periodEnd = $periodStart->copy()->addMonthsNoOverflow($lengthMonths)->subSecond();

        return [$periodStart, $periodEnd];
    }

    private function nextPeriodStart(Carbon $periodStart, Supplier $supplier): Carbon
    {
        if (($supplier->period_type ?? 'days') === 'months') {
            return $periodStart->copy()->addMonthsNoOverflow(max(1, (int) ($supplier->period_length_months ?? 1)));
        }

        return $periodStart->copy()->addDays(max(1, (int) ($supplier->period_length_days ?? 14)));
    }

    /**
     * Calculate HPP for an order
     * Lookup path: order_products.product_id (platform ID) → products.product_id → products.id → variant_products.product_id
     */
    public function calculateOrderHpp(Order $order): float
    {
        $totalHpp = 0;
        foreach ($order->orderProducts as $item) {
            $hpp = $this->getItemHpp($item);
            $totalHpp += $hpp * $item->quantity_purchased;
        }

        return $totalHpp;
    }

    /**
     * Get HPP for a single order product item
     */
    private function getItemHpp($item): float
    {
        $hpp = $this->hppService->orderItemHpp($item);
        if ($hpp <= 0) {
            Log::warning("PayableService: Could not determine HPP for product_id={$item->product_id} model_name={$item->model_name}");
        }

        return $hpp;
    }

    /**
     * Resolve supplier_id for an order item
     */
    public function resolveSupplierIdForItem($item, int $userId): ?int
    {
        // Master SKU is the canonical supplier source. Marketplace mappings
        // remain the fallback for items that are not assigned in master data.
        $masterVariant = $this->hppService->masterVariantForOrderItem($item);
        if ($masterVariant?->supplier_id) {
            return (int) $masterVariant->supplier_id;
        }

        // Supplier assignment must come from an explicit mapping. The direct
        // relation may contain legacy values created by the old auto-assign.
        $productQuery = Product::query()->where('product_id', $item->product_id);
        $orderStoreId = ($item->order ?? null)?->store_id;
        if ($orderStoreId) {
            $productQuery->where('store_id', $orderStoreId);
        } else {
            $productQuery->whereHas('store', fn ($query) => $query->where('user_id', $userId));
        }
        $product = $productQuery->first();

        // 1. Variant model_sku in supplier_product_mappings
        $modelSku = null;
        if ($product) {
            $modelName = $item->model_name ?? '';
            $modelNameNorm = str_replace(', ', ',', $modelName);
            $variantQuery = VariantProduct::query()->where('product_id', $product->id);
            $variant = null;

            if (! empty($item->platform_variant_id)) {
                $variant = (clone $variantQuery)->where('model_id', $item->platform_variant_id)->first();
            }

            $itemSku = trim((string) ($item->sku ?? ''));
            if (! $variant && $itemSku !== '' && $itemSku !== '0') {
                $variant = (clone $variantQuery)
                    ->whereRaw('LOWER(model_sku) = ?', [mb_strtolower($itemSku)])
                    ->first();
            }

            if (! $variant && $modelName !== '') {
                $variant = (clone $variantQuery)
                    ->where(function ($q) use ($modelName, $modelNameNorm) {
                        $q->where('model_name', $modelName)
                            ->orWhere('model_name', $modelNameNorm)
                            ->orWhere('variant_name', $modelName);
                    })
                    ->first();
            }

            if ($variant && ! empty($variant->model_sku)) {
                $modelSku = $variant->model_sku;
            }
        }

        if ($modelSku) {
            $mappingQuery = SupplierProductMapping::where('user_id', $userId)
                ->whereRaw('LOWER(sku) = ?', [mb_strtolower(trim((string) $modelSku))]);
            $mapping = $product
                ? (clone $mappingQuery)->where('product_id', $product->id)->first()
                    ?? (clone $mappingQuery)->whereNull('product_id')->first()
                : $mappingQuery->first();
            if ($mapping) {
                if ($product && ! $product->supplier_id) {
                    $product->update(['supplier_id' => $mapping->supplier_id]);
                }

                return $mapping->supplier_id;
            }
        }

        // 2. Product product_sku in supplier_product_mappings
        if ($product && ! empty($product->product_sku)) {
            $mappingQuery = SupplierProductMapping::where('user_id', $userId)
                ->whereRaw('LOWER(sku) = ?', [mb_strtolower(trim((string) $product->product_sku))]);
            $mapping = (clone $mappingQuery)->where('product_id', $product->id)->first()
                ?? (clone $mappingQuery)->whereNull('product_id')->first();
            if ($mapping) {
                if (! $product->supplier_id) {
                    $product->update(['supplier_id' => $mapping->supplier_id]);
                }

                return $mapping->supplier_id;
            }
        }

        // 3. Platform product_id in supplier_product_mappings
        $mappingQuery = SupplierProductMapping::where('user_id', $userId)
            ->where('platform_product_id', (string) $item->product_id);
        $mapping = $product
            ? (clone $mappingQuery)->where('product_id', $product->id)->first()
                ?? (clone $mappingQuery)->whereNull('product_id')->first()
            : $mappingQuery->first();
        if ($mapping) {
            if ($product && ! $product->supplier_id) {
                $product->update(['supplier_id' => $mapping->supplier_id]);
            }

            return $mapping->supplier_id;
        }

        if ($product?->supplier_id) {
            return (int) $product->supplier_id;
        }

        return null;
    }

    /**
     * Record an order creation event
     */
    public function recordOrderEvent(Order $order)
    {
        if ($order->platform === 'Manual') {
            app(ManualOrderService::class)->reconcilePayables($order, $this);

            return;
        }
        Log::info('PayableService::recordOrderEvent called for Order '.$order->order_sn);

        $statusUpper = strtoupper(trim($order->order_status ?? ''));
        $isCancelled = in_array($statusUpper, ['CANCEL', 'CANCELLED', 'IN_CANCEL']);
        $isOrdinaryCancellation = $isCancelled && ! $this->hasPostShipmentAdjustment($order);
        if ($isOrdinaryCancellation && $statusUpper === 'IN_CANCEL') {
            return;
        }

        $sellerLate = $isOrdinaryCancellation && $this->isSellerLateCancellation($order);
        if ($isOrdinaryCancellation && ! $order->ready_to_ship_at && ! $sellerLate) {
            $this->recordOrdinaryCancellation($order);

            return;
        }

        // Skip orders that are UNPAID, UNKNOWN, or ON_HOLD
        if (empty($statusUpper) || in_array($statusUpper, ['UNPAID', 'UNKNOWN', 'ON_HOLD'])) {
            PayableEvent::where('source_id', $order->order_sn)
                ->where('source_type', 'CREATE_ORDER')
                ->delete();

            return;
        }

        $userId = $order->store?->user_id ?? Store::where('id', $order->store_id)->value('user_id');
        if (! $userId) {
            Log::warning("PayableService: Could not determine user_id for Order {$order->order_sn} (store_id={$order->store_id})");

            return;
        }

        $date = $order->order_time;
        if (! $date) {
            return;
        }
        $cancellationDate = $isOrdinaryCancellation && $order->ready_to_ship_at
            ? $this->cancellationEventDate($order)
            : null;

        // Group order products by resolved supplier
        $orderProducts = $order->orderProducts;
        $itemsBySupplier = [];

        if ($orderProducts->isNotEmpty()) {
            foreach ($orderProducts as $item) {
                $supplierId = $this->resolveSupplierIdForItem($item, $userId);
                $itemsBySupplier[$supplierId][] = $item;
            }
        }

        $recordedSupplierIds = [];

        foreach ($itemsBySupplier as $supplierId => $items) {
            $actualSupplierId = ! empty($supplierId) ? (int) $supplierId : null;
            if (! $actualSupplierId) {
                continue;
            }

            $supplier = Supplier::find($actualSupplierId);
            if (! $supplier) {
                continue;
            }

            $period = $this->getPeriodForDate($date, $userId, $supplier);
            if (! $period) {
                continue;
            } // Before first period

            if ($isOrdinaryCancellation) {
                $canRestoreLegacyDeduction = $sellerLate && $this->isSettledPeriod($period);
                $hasCrossPeriodHistory = $cancellationDate?->gt($period->end_date);
                if (! $canRestoreLegacyDeduction && ! $hasCrossPeriodHistory) {
                    continue;
                }

                // Keep the booked cost and supplier period for previously recorded orders.
                if ($this->payableEventsForOrder($order, $userId)
                    ->where('source_type', 'CREATE_ORDER')->where('supplier_id', $actualSupplierId)->exists()) {
                    continue;
                }
            }

            $groupHpp = 0;
            if (empty($items)) {
                $groupHpp = $this->calculateOrderHpp($order);
            } else {
                foreach ($items as $item) {
                    $hpp = $this->getItemHpp($item);
                    $groupHpp += $hpp * $item->quantity_purchased;
                }
            }

            if ($groupHpp <= 0) {
                continue;
            }

            $recordedSupplierIds[] = $actualSupplierId;

            $existingEvent = PayableEvent::where('source_id', $order->order_sn)
                ->where('source_type', 'CREATE_ORDER')
                ->where(function ($q) use ($actualSupplierId) {
                    if ($actualSupplierId) {
                        $q->where('supplier_id', $actualSupplierId);
                    } else {
                        $q->whereNull('supplier_id');
                    }
                })
                ->first();

            // Match legacy event if migrating
            if (! $existingEvent && $actualSupplierId) {
                $legacy = PayableEvent::where('source_id', $order->order_sn)
                    ->where('source_type', 'CREATE_ORDER')
                    ->whereNull('supplier_id')
                    ->first();
                if ($legacy && count($itemsBySupplier) === 1) {
                    $existingEvent = $legacy;
                }
            }

            $periodId = ($existingEvent && $existingEvent->is_manual_moved)
                ? $existingEvent->payable_period_id
                : $period->id;

            PayableEvent::updateOrCreate(
                [
                    'source_id' => $order->order_sn,
                    'source_type' => 'CREATE_ORDER',
                    'supplier_id' => $actualSupplierId,
                ],
                [
                    'user_id' => $userId,
                    'payable_period_id' => $periodId,
                    'store_id' => $order->store_id,
                    'platform' => $order->platform,
                    'event_date' => $date,
                    'amount' => $groupHpp, // positive
                ]
            );
        }

        if ($isOrdinaryCancellation) {
            $this->recordOrdinaryCancellation($order);

            return;
        }

        $this->payableEventsForOrder($order, $userId)->whereIn('source_type', self::CANCELLATION_TYPES)->delete();

        // Clean up any stale supplier events for this order
        $cleanup = PayableEvent::where('source_id', $order->order_sn)
            ->where('source_type', 'CREATE_ORDER');
        if (empty($recordedSupplierIds)) {
            $cleanup->delete();

            return;
        }
        if (! in_array(null, $recordedSupplierIds, true)) {
            $cleanup->where(function ($q) use ($recordedSupplierIds) {
                $q->whereNotIn('supplier_id', $recordedSupplierIds)
                    ->orWhereNull('supplier_id');
            })->delete();
        } else {
            $nonNull = array_filter($recordedSupplierIds);
            $cleanup->whereNotNull('supplier_id')->whereNotIn('supplier_id', $nonNull)->delete();
        }

        $this->recordShopeeStatusReturnEvent($order, $userId);
    }

    /**
     * Shopee can retain TO_RETURN on an older order after the return-list API
     * no longer exposes its request. Keep payable accurate from the order
     * status, then let a real OrderReturn replace this fallback if it arrives.
     */
    private function recordShopeeStatusReturnEvent(Order $order, int $userId): void
    {
        if (strcasecmp((string) $order->platform, 'Shopee') !== 0
            || strtoupper(trim((string) $order->order_status)) !== 'TO_RETURN'
            || $this->hasActiveReturn($order)
            || $this->hasConfirmedFailedPackage($order)) {
            return;
        }

        $createEvents = PayableEvent::query()
            ->where('user_id', $userId)
            ->where('source_id', $order->order_sn)
            ->where('source_type', 'CREATE_ORDER')
            ->get();

        if ($createEvents->isEmpty()) {
            return;
        }

        $recordedSupplierIds = [];
        foreach ($createEvents as $createEvent) {
            $supplierId = (int) ($createEvent->supplier_id ?? 0);
            if ($supplierId <= 0) {
                continue;
            }

            $supplier = Supplier::find($supplierId);
            if (! $supplier) {
                continue;
            }

            $existingEvent = PayableEvent::query()
                ->where('user_id', $userId)
                ->where('source_id', $order->order_sn)
                ->where('source_type', 'RETURN_ORDER')
                ->where('supplier_id', $supplierId)
                ->first();
            $date = $this->shopeeStatusReturnEventDate($order, $existingEvent);
            $period = $this->getPeriodForDate($date, $userId, $supplier);
            if (! $period) {
                continue;
            }

            $recordedSupplierIds[] = $supplierId;
            $manualEvent = $existingEvent?->is_manual_moved ? $existingEvent : null;

            PayableEvent::updateOrCreate(
                [
                    'user_id' => $userId,
                    'source_id' => $order->order_sn,
                    'source_type' => 'RETURN_ORDER',
                    'supplier_id' => $supplierId,
                ],
                [
                    'payable_period_id' => $manualEvent?->payable_period_id ?? $period->id,
                    'store_id' => $order->store_id,
                    'platform' => $order->platform,
                    'event_date' => $date,
                    'amount' => -abs((float) $createEvent->amount),
                    'is_manual_moved' => (bool) $manualEvent,
                    'original_period_id' => $manualEvent?->original_period_id,
                    'notes' => self::SHOPEE_STATUS_RETURN_FALLBACK_NOTE,
                ]
            );
        }

        $staleFallbackEvents = PayableEvent::query()
            ->where('user_id', $userId)
            ->where('source_id', $order->order_sn)
            ->where('source_type', 'RETURN_ORDER')
            ->where('notes', self::SHOPEE_STATUS_RETURN_FALLBACK_NOTE);

        if ($recordedSupplierIds !== []) {
            $staleFallbackEvents->whereNotIn('supplier_id', $recordedSupplierIds);
        }

        $staleFallbackEvents->delete();
    }

    private function shopeeStatusReturnEventDate(Order $order, ?PayableEvent $existingEvent): Carbon
    {
        if ($existingEvent?->event_date) {
            return Carbon::parse($existingEvent->event_date);
        }

        $timestamp = data_get($order->raw_data, 'update_time');
        if (is_numeric($timestamp) && (int) $timestamp > 0) {
            $timestamp = (int) $timestamp;
            if ($timestamp > 9999999999) {
                $timestamp = (int) floor($timestamp / 1000);
            }

            return Carbon::createFromTimestamp($timestamp)->setTimezone(config('app.timezone'));
        }

        return Carbon::parse($order->updated_at ?? now());
    }

    /**
     * Record a return event
     */
    public function recordReturnEvent(OrderReturn $return, string $type = 'RETURN_ORDER')
    {
        $order = $return->order ?? Order::find($return->order_id);
        $orderSn = $order?->order_sn ?? $return->external_return_id;
        if ($type === 'RETURN_ORDER' && $order && $this->hasConfirmedFailedPackage($order)) {
            $type = 'FAILED_DELIVERY';
        }
        $date = $type === 'FAILED_DELIVERY' && $order
            ? $this->failedDeliveryEventDate($order)
            : $this->returnEventDate($return);

        $orderReturns = $order
            ? $this->activeReturnsForOrder($order)
            : collect([$return])->filter(fn (OrderReturn $item) => $this->isActiveReturn($item));

        if ($orderReturns->isEmpty()) {
            if ($order) {
                $this->reconcileOrderLogistics($order);
            } else {
                PayableEvent::whereIn('source_id', array_filter([$orderSn, $return->external_return_id]))
                    ->where('source_type', 'RETURN_ORDER')
                    ->get()
                    ->each->delete();
            }

            return;
        }

        if ($order
            && in_array(strtoupper(trim($order->order_status ?? '')), ['CANCEL', 'CANCELLED', 'IN_CANCEL'], true)
            && ! $this->hasPostShipmentAdjustment($order)) {
            PayableEvent::where('source_id', $orderSn)
                ->whereIn('source_type', ['RETURN_ORDER', 'FAILED_DELIVERY'])
                ->delete();

            return;
        }

        $userId = $order?->store?->user_id ?? ($order ? Store::where('id', $order->store_id)->value('user_id') : null);
        if (! $userId) {
            return;
        }

        // Group returns by supplier
        $returnsBySupplier = [];

        if ($order) {
            $order->loadMissing('orderProducts');
            if ($type !== 'FAILED_DELIVERY') {
                $date = $orderReturns
                    ->map(fn (OrderReturn $orderReturn) => $this->returnEventDate($orderReturn))
                    ->sortBy(fn (Carbon $returnDate) => $returnDate->getTimestamp())
                    ->first() ?? $date;
            }

            foreach ($orderReturns as $ret) {
                foreach ($ret->items as $item) {
                    $orderItem = $this->resolveOrderItemForReturn($item, $order);
                    if ($orderItem) {
                        $supplierId = $this->resolveSupplierIdForItem($orderItem, $userId);
                        $hpp = $this->getItemHpp($orderItem);
                    } else {
                        [$variant, $product] = $this->resolveReturnListing($item->sku_id, $order, $userId);
                        $supplierId = $product
                            ? $this->resolveSupplierIdForItem((object) [
                                'product_id' => $product->product_id,
                                'model_name' => $variant?->model_name,
                                'platform_variant_id' => $variant?->model_id,
                                'sku' => $variant?->model_sku ?? $item->sku_id,
                                'order' => $order,
                            ], $userId)
                            : null;
                        $hpp = $variant
                            ? $this->hppService->variantDetails($variant)['hpp']
                            : ($product ? $this->hppService->productDetails($product)['hpp'] : 0);
                    }

                    if ($supplierId && $hpp > 0) {
                        $quantity = max(1, (int) ($item->quantity ?? 1));
                        $returnsBySupplier[$supplierId] = ($returnsBySupplier[$supplierId] ?? 0) + ($hpp * $quantity);
                    }
                }
            }
        } else {
            foreach ($return->items as $item) {
                [$variant, $product] = $this->resolveReturnListing($item->sku_id, null, $userId);
                $supplierId = $product
                    ? $this->resolveSupplierIdForItem((object) [
                        'product_id' => $product->product_id,
                        'model_name' => $variant?->model_name,
                        'platform_variant_id' => $variant?->model_id,
                        'sku' => $variant?->model_sku ?? $item->sku_id,
                    ], $userId)
                    : null;

                $hpp = $variant
                    ? $this->hppService->variantDetails($variant)['hpp']
                    : ($product ? $this->hppService->productDetails($product)['hpp'] : 0);
                if ($supplierId && $hpp > 0) {
                    $returnsBySupplier[$supplierId] = ($returnsBySupplier[$supplierId] ?? 0) + ($hpp * $item->quantity);
                }
            }
        }

        // Fallback: If return items don't have supplier, distribute from CREATE_ORDER events
        if (empty($returnsBySupplier) && $orderSn) {
            $createEvents = PayableEvent::where('source_id', $orderSn)
                ->where('user_id', $userId)
                ->where('source_type', 'CREATE_ORDER')
                ->get();
            if ($createEvents->isNotEmpty()) {
                foreach ($createEvents as $ce) {
                    $returnsBySupplier[$ce->supplier_id] = (float) $ce->amount;
                }
            }
        }

        if (empty($returnsBySupplier)) {
            PayableEvent::where('user_id', $userId)
                ->whereIn('source_id', array_filter([$orderSn, $return->external_return_id]))
                ->whereIn('source_type', ['RETURN_ORDER', 'FAILED_DELIVERY'])
                ->delete();

            return;
        }

        if ($orderSn && ! empty($returnsBySupplier)) {
            $alternateType = $type === 'FAILED_DELIVERY' ? 'RETURN_ORDER' : 'FAILED_DELIVERY';
            $alternateEvents = PayableEvent::where('source_id', (string) $orderSn)
                ->where('source_type', $alternateType)
                ->get()
                ->keyBy(fn (PayableEvent $event) => (string) ($event->supplier_id ?? ''));

            // Delete legacy event where source_id was external_return_id
            if ($return->external_return_id && $return->external_return_id !== $orderSn) {
                PayableEvent::where('source_id', (string) $return->external_return_id)
                    ->whereIn('source_type', ['RETURN_ORDER', 'FAILED_DELIVERY'])
                    ->delete();
            }

            // A package can move from a generic return record to a confirmed
            // failed-delivery record (or vice versa). Keep only one reduction.
            PayableEvent::where('source_id', (string) $orderSn)
                ->where('source_type', $alternateType)
                ->delete();

            $recordedSupplierIds = [];
            foreach ($returnsBySupplier as $supplierId => $retHpp) {
                if ($retHpp <= 0) {
                    continue;
                }

                $actualSupplierId = ! empty($supplierId) ? (int) $supplierId : null;
                if (! $actualSupplierId) {
                    continue;
                }

                $supplier = Supplier::find($actualSupplierId);
                if (! $supplier) {
                    continue;
                }

                $period = $this->getPeriodForDate($date, $userId, $supplier);
                if (! $period) {
                    continue;
                }

                $recordedSupplierIds[] = $actualSupplierId;

                $existingEvent = PayableEvent::where('source_id', $orderSn)
                    ->where('source_type', $type)
                    ->where(function ($q) use ($actualSupplierId) {
                        if ($actualSupplierId) {
                            $q->where('supplier_id', $actualSupplierId);
                        } else {
                            $q->whereNull('supplier_id');
                        }
                    })
                    ->first();

                $alternateEvent = $alternateEvents->get((string) $actualSupplierId);
                $manualEvent = collect([$existingEvent, $alternateEvent])
                    ->first(fn (?PayableEvent $event) => $event?->is_manual_moved);

                $periodId = $manualEvent
                    ? $manualEvent->payable_period_id
                    : $period->id;

                PayableEvent::updateOrCreate(
                    [
                        'source_id' => $orderSn,
                        'source_type' => $type,
                        'supplier_id' => $actualSupplierId,
                    ],
                    [
                        'user_id' => $userId,
                        'payable_period_id' => $periodId,
                        'store_id' => $order?->store_id ?? $return->order?->store_id,
                        'platform' => $return->platform,
                        'event_date' => $date,
                        'amount' => -$retHpp, // negative
                        'is_manual_moved' => (bool) $manualEvent,
                        'original_period_id' => $manualEvent?->original_period_id,
                        'notes' => $return->external_return_id ? ('Return ID: '.$return->external_return_id) : null,
                    ]
                );
            }

            // Clean up any stale return events for this return/order
            $cleanup = PayableEvent::where('source_id', $orderSn)
                ->where('source_type', $type);
            if (! in_array(null, $recordedSupplierIds, true)) {
                $cleanup->where(function ($q) use ($recordedSupplierIds) {
                    $q->whereNotIn('supplier_id', $recordedSupplierIds)
                        ->orWhereNull('supplier_id');
                })->delete();
            } else {
                $nonNull = array_filter($recordedSupplierIds);
                $cleanup->whereNotNull('supplier_id')->whereNotIn('supplier_id', $nonNull)->delete();
            }
        }
    }

    private function resolveOrderItemForReturn(mixed $returnItem, Order $order): mixed
    {
        $rawData = is_array($returnItem->raw_data ?? null) ? $returnItem->raw_data : [];
        $identifiers = collect([
            $returnItem->sku_id ?? null,
            $returnItem->external_line_item_id ?? null,
            data_get($rawData, 'model_id'),
            data_get($rawData, 'model_sku'),
            data_get($rawData, 'item_id'),
            data_get($rawData, 'item_sku'),
            data_get($rawData, 'sku'),
        ])->filter(fn ($value) => $value !== null && trim((string) $value) !== '')
            ->map(fn ($value) => mb_strtolower(trim((string) $value)))
            ->unique();

        if ($identifiers->isEmpty()) {
            return null;
        }

        return $order->orderProducts->first(function ($orderItem) use ($identifiers) {
            $orderIdentifiers = collect([
                $orderItem->platform_variant_id,
                $orderItem->sku,
                $orderItem->product_id,
            ])->filter(fn ($value) => $value !== null && trim((string) $value) !== '')
                ->map(fn ($value) => mb_strtolower(trim((string) $value)));

            return $orderIdentifiers->intersect($identifiers)->isNotEmpty();
        });
    }

    private function resolveReturnListing(mixed $skuId, ?Order $order, int $userId): array
    {
        $skuId = trim((string) $skuId);
        if ($skuId === '') {
            return [null, null];
        }

        $scopeToOwner = function ($query) use ($order, $userId) {
            if ($order?->store_id) {
                $query->where('store_id', $order->store_id);
            } else {
                $query->whereHas('store', fn ($storeQuery) => $storeQuery->where('user_id', $userId));
            }
        };

        $variant = VariantProduct::query()
            ->where(function ($query) use ($skuId) {
                $query->where('model_id', $skuId)
                    ->orWhereRaw('LOWER(model_sku) = ?', [mb_strtolower($skuId)]);
            })
            ->whereHas('product', $scopeToOwner)
            ->with('product.store')
            ->first();

        if ($variant) {
            return [$variant, $variant->product];
        }

        $productQuery = Product::query()->where('product_id', $skuId);
        $scopeToOwner($productQuery);

        return [null, $productQuery->first()];
    }

    public function returnEventDate(OrderReturn $return): Carbon
    {
        $date = Carbon::parse($return->created_at_platform ?? $return->created_at ?? now());

        if (strcasecmp((string) $return->platform, 'Tiktokshop') !== 0) {
            return $date;
        }

        $order = $return->relationLoaded('order')
            ? $return->order
            : Order::find($return->order_id);

        if (! $order) {
            return $date;
        }

        $failedAt = $order->packages()
            ->where('normalized_logistics_status', 'DELIVERY_FAILED')
            ->whereNotNull('failed_at')
            ->min('failed_at');

        if (! $failedAt) {
            return $date;
        }

        $failedDate = Carbon::parse($failedAt);

        return $failedDate->lt($date) ? $failedDate : $date;
    }

    private function failedDeliveryEventDate(Order $order): Carbon
    {
        $order->loadMissing('packages');
        $dates = $order->packages
            ->where('normalized_logistics_status', 'DELIVERY_FAILED')
            ->map(function ($package) use ($order) {
                $date = $package->failed_at
                    ?? $this->logisticsNormalizer->failedDeliveryOccurredAt($package->raw_data ?? [])
                    ?? $this->logisticsNormalizer->failedDeliveryOccurredAt($order->raw_data ?? [])
                    ?? $package->updated_at
                    ?? now();

                if (! $package->failed_at) {
                    $package->forceFill(['failed_at' => $date])->saveQuietly();
                }

                return Carbon::parse($date);
            })
            ->sortBy(fn (Carbon $failedDate) => $failedDate->getTimestamp());

        return $dates->first() ?? Carbon::parse(now());
    }

    private function cancellationEventDate(Order $order): Carbon
    {
        if ($order->cancelled_at) {
            return Carbon::parse($order->cancelled_at);
        }

        $raw = $order->raw_data ?? [];
        $value = data_get($raw, 'cancel_time')
            ?? data_get($raw, 'cancelled_time')
            ?? data_get($raw, 'cancellation_time')
            ?? data_get($raw, 'update_time')
            ?? data_get($raw, 'update_time_millis');

        try {
            if (is_numeric($value)) {
                $numeric = (int) $value;
                $date = $numeric > 9999999999
                    ? Carbon::createFromTimestampMs($numeric)
                    : Carbon::createFromTimestamp($numeric);
                $date->setTimezone(config('app.timezone'));
            } else {
                $date = $value ? Carbon::parse($value) : Carbon::parse($order->updated_at ?? now());
            }
        } catch (\Throwable) {
            $date = Carbon::parse($order->updated_at ?? now());
        }

        Order::query()->whereKey($order->id)->toBase()->update(['cancelled_at' => $date]);
        $order->cancelled_at = $date;

        return $date;
    }

    private function isSellerLateCancellation(Order $order): bool
    {
        $category = $order->normalized_cancel_category;
        if (in_array($category, [null, '', 'UNKNOWN'], true)) {
            $normalized = OrderCancellationMapper::normalize(
                (string) $order->platform,
                $order->cancel_source,
                $order->cancel_reason,
                $order->buyer_cancel_reason,
            );
            if ($normalized !== 'UNKNOWN') {
                $category = $normalized;
                Order::query()->whereKey($order->id)->toBase()->update(['normalized_cancel_category' => $normalized]);
                $order->normalized_cancel_category = $normalized;
            }
        }

        return $category === 'SELLER_LATE_SHIPMENT';
    }

    private function isSettledPeriod(PayablePeriod $period): bool
    {
        return $period->payment_status === 'PAID' || $period->is_closed;
    }

    private function resolveSellerLateAdjustmentPeriod(
        int $userId,
        Supplier $supplier,
        PayablePeriod $originPeriod,
    ): ?PayablePeriod {
        // A seller-late cancellation corrects the period in which its order was
        // paid. Always place it in the immediately following period so a late
        // backfill cannot push every historical correction into today's period.
        return $this->getPeriodForDate(
            $originPeriod->end_date->copy()->addSecond(),
            $userId,
            $supplier,
        );
    }

    private function payableEventsForOrder(Order $order, int $userId): Builder
    {
        return PayableEvent::query()
            ->where('user_id', $userId)
            ->where('source_id', $order->order_sn);
    }

    private function recordOrdinaryCancellation(Order $order): void
    {
        $userId = $order->store?->user_id ?? Store::where('id', $order->store_id)->value('user_id');
        if (! $userId) {
            return;
        }

        $sellerLate = $this->isSellerLateCancellation($order);
        $type = match ($order->normalized_cancel_category) {
            'SELLER_LATE_SHIPMENT' => 'SELLER_LATE_CANCEL',
            'BUYER_SIDE' => 'BUYER_CANCEL',
            default => 'ORDER_CANCEL',
        };

        DB::transaction(function () use ($order, $userId, $sellerLate, $type) {
            $events = $this->payableEventsForOrder($order, $userId);
            $createEvents = (clone $events)->where('source_type', 'CREATE_ORDER')
                ->with(['period', 'supplier'])->orderBy('id')->lockForUpdate()->get();
            $date = $createEvents->isNotEmpty() ? $this->cancellationEventDate($order) : null;
            $keptAdjustmentIds = [];

            foreach ($createEvents as $createEvent) {
                $origin = $createEvent->period;
                $supplier = $createEvent->supplier;
                $settledSellerLate = $origin && $sellerLate && $this->isSettledPeriod($origin);
                if (! $origin || ! $supplier || (! $settledSellerLate && ! $date->gt($origin->end_date))) {
                    $createEvent->delete();

                    continue;
                }

                $adjustments = (clone $events)->where('supplier_id', $supplier->id)
                    ->whereIn('source_type', self::CANCELLATION_TYPES);
                $existing = (clone $adjustments)->where('source_type', $type)->first();
                $manual = (clone $adjustments)->where('is_manual_moved', true)->first();
                $targetPeriod = $manual?->period ?? ($settledSellerLate
                    ? $this->resolveSellerLateAdjustmentPeriod($userId, $supplier, $origin)
                    : $this->getPeriodForDate($date, $userId, $supplier));
                if (! $targetPeriod) {
                    continue;
                }

                $adjustment = $existing ?? $manual ?? new PayableEvent;
                $adjustment->fill([
                    'user_id' => $userId,
                    'source_id' => $order->order_sn,
                    'source_type' => $type,
                    'supplier_id' => $supplier->id,
                    'payable_period_id' => $targetPeriod->id,
                    'store_id' => $order->store_id,
                    'platform' => $order->platform,
                    'event_date' => $date,
                    'amount' => -abs((float) $createEvent->amount),
                    'original_period_id' => $origin->id,
                    'is_manual_moved' => $manual !== null,
                    'notes' => $order->cancel_reason ?: $order->buyer_cancel_reason,
                ])->save();
                $keptAdjustmentIds[] = $adjustment->id;
            }

            (clone $events)->whereIn('source_type', [...self::CANCELLATION_TYPES, 'RETURN_ORDER', 'FAILED_DELIVERY'])
                ->whereNotIn('id', $keptAdjustmentIds)->delete();
        });
    }

    /**
     * Promote legacy return reductions when final logistics proves that the
     * return journey was caused by a failed delivery.
     */
    private function promoteReturnEventsToFailedDelivery(Order $order): int
    {
        if (! $this->hasConfirmedFailedPackage($order)) {
            return 0;
        }

        $userId = $order->store?->user_id ?? Store::where('id', $order->store_id)->value('user_id');
        if (! $userId) {
            return 0;
        }

        $failedAt = $this->failedDeliveryEventDate($order);
        $returnEvents = PayableEvent::query()
            ->where('user_id', $userId)
            ->where('source_id', $order->order_sn)
            ->where('source_type', 'RETURN_ORDER')
            ->get();
        $promoted = 0;

        foreach ($returnEvents as $returnEvent) {
            $failedEvent = PayableEvent::query()
                ->where('user_id', $userId)
                ->where('source_id', $order->order_sn)
                ->where('source_type', 'FAILED_DELIVERY')
                ->where(function ($query) use ($returnEvent) {
                    if ($returnEvent->supplier_id) {
                        $query->where('supplier_id', $returnEvent->supplier_id);
                    } else {
                        $query->whereNull('supplier_id');
                    }
                })
                ->first();

            $manualEvent = collect([$returnEvent, $failedEvent])
                ->first(fn (?PayableEvent $event) => $event?->is_manual_moved);
            $periodId = $manualEvent?->payable_period_id ?? $returnEvent->payable_period_id;

            if (! $manualEvent && $returnEvent->supplier_id) {
                $supplier = Supplier::find($returnEvent->supplier_id);
                $periodId = $supplier
                    ? ($this->getPeriodForDate($failedAt, $userId, $supplier)?->id ?? $periodId)
                    : $periodId;
            }

            if ($failedEvent) {
                $failedEvent->forceFill([
                    'payable_period_id' => $periodId,
                    'store_id' => $returnEvent->store_id ?? $order->store_id,
                    'platform' => $returnEvent->platform ?? $order->platform,
                    'event_date' => $failedAt,
                    'amount' => (float) $returnEvent->amount < 0
                        ? $returnEvent->amount
                        : -abs((float) $failedEvent->amount),
                    'is_manual_moved' => (bool) $manualEvent,
                    'original_period_id' => $manualEvent?->original_period_id,
                    'notes' => $returnEvent->notes ?: $failedEvent->notes,
                ])->save();
                $returnEvent->delete();
            } else {
                $returnEvent->forceFill([
                    'source_type' => 'FAILED_DELIVERY',
                    'payable_period_id' => $periodId,
                    'event_date' => $failedAt,
                    'is_manual_moved' => (bool) $manualEvent,
                    'original_period_id' => $manualEvent?->original_period_id,
                ])->save();
            }

            $promoted++;
        }

        return $promoted;
    }

    /**
     * Record a cancellation event.
     *
     * LOGIC:
     * - A cancellation in a later period offsets the original booked cost.
     * - CANCELLED with a final failed package/return: keep CREATE_ORDER because the
     *   marketplace status represents a post-shipment adjustment.
     * - Failed delivery (DELIVERY_FAILED on a SHIPPED/COMPLETED order): The order WAS shipped,
     *   so the CREATE_ORDER event stays and we add a FAILED_DELIVERY reduction.
     */
    public function recordCancellationEvent(Order $order, string $type = 'FAILED_DELIVERY')
    {
        if ($order->platform === 'Manual') {
            app(ManualOrderService::class)->reconcilePayables($order, $this);

            return;
        }
        $statusUpper = strtoupper(trim($order->order_status ?? ''));
        $hasFailedPackage = $this->hasConfirmedFailedPackage($order);
        $hasReturn = PayableEvent::where('source_id', $order->order_sn)
            ->where('source_type', 'RETURN_ORDER')
            ->exists() || $this->hasActiveReturn($order);
        $hasConfirmedReturn = $hasReturn && $this->hasShipmentEvidence($order);
        $isCancelled = in_array($statusUpper, ['CANCEL', 'CANCELLED', 'IN_CANCEL'], true);
        $isTrueCancellation = $isCancelled
            && ! $hasFailedPackage
            && ! $hasConfirmedReturn
            && ! $this->hasPostShipmentAdjustment($order);

        if ($isTrueCancellation) {
            $this->recordOrderEvent($order);

            return;
        }

        $userId = $order->store?->user_id ?? Store::where('id', $order->store_id)->value('user_id');
        if (! $userId) {
            return;
        }

        $events = $this->payableEventsForOrder($order, $userId);
        if ($isCancelled) {
            (clone $events)->whereIn('source_type', self::CANCELLATION_TYPES)->delete();
        }

        if (! $hasFailedPackage) {
            (clone $events)->where('source_type', $type)->delete();

            return;
        }

        // Do not record if order was never in payable (no CREATE_ORDER event)
        $createEvents = (clone $events)->where('source_type', 'CREATE_ORDER')->get();

        if ($createEvents->isEmpty()) {
            (clone $events)->where('source_type', $type)->delete();

            return;
        }

        // Final failed-delivery tracking is authoritative. Marketplace return
        // records are often generated automatically for the return-to-seller
        // journey, so they must not downgrade this event to a generic return.
        if ($hasReturn) {
            $activeReturn = $this->activeReturnsForOrder($order)->first();
            if ($activeReturn) {
                $this->recordReturnEvent(
                    $activeReturn->loadMissing(['items', 'order.store']),
                    'FAILED_DELIVERY'
                );
            }
            $this->promoteReturnEventsToFailedDelivery($order);

            return;
        }

        $date = $this->failedDeliveryEventDate($order);
        $recordedSupplierIds = [];

        foreach ($createEvents as $createEvent) {
            $actualSupplierId = ! empty($createEvent->supplier_id) ? (int) $createEvent->supplier_id : null;
            if (! $actualSupplierId) {
                continue;
            }

            $supplier = Supplier::find($actualSupplierId);
            if (! $supplier) {
                continue;
            }

            $period = $this->getPeriodForDate($date, $userId, $supplier);
            if (! $period) {
                continue;
            }

            $recordedSupplierIds[] = $actualSupplierId;

            $existingEvent = PayableEvent::where('source_id', $order->order_sn)
                ->where('source_type', $type)
                ->where(function ($q) use ($actualSupplierId) {
                    if ($actualSupplierId) {
                        $q->where('supplier_id', $actualSupplierId);
                    } else {
                        $q->whereNull('supplier_id');
                    }
                })
                ->first();

            $periodId = ($existingEvent && $existingEvent->is_manual_moved)
                ? $existingEvent->payable_period_id
                : $period->id;

            PayableEvent::updateOrCreate(
                [
                    'source_id' => $order->order_sn,
                    'source_type' => $type,
                    'supplier_id' => $actualSupplierId,
                ],
                [
                    'user_id' => $userId,
                    'payable_period_id' => $periodId,
                    'store_id' => $order->store_id,
                    'platform' => $order->platform,
                    'event_date' => $date,
                    'amount' => -abs((float) $createEvent->amount),
                ]
            );
        }

        // Clean up any stale cancellation events for this order
        $cleanup = PayableEvent::where('source_id', $order->order_sn)
            ->where('source_type', $type);
        if (! in_array(null, $recordedSupplierIds, true)) {
            $cleanup->where(function ($q) use ($recordedSupplierIds) {
                $q->whereNotIn('supplier_id', $recordedSupplierIds)
                    ->orWhereNull('supplier_id');
            })->delete();
        } else {
            $nonNull = array_filter($recordedSupplierIds);
            $cleanup->whereNotNull('supplier_id')->whereNotIn('supplier_id', $nonNull)->delete();
        }
    }

    public function reconcileOrderLogistics(Order $order): void
    {
        // A post-shipment cancellation may previously have removed CREATE_ORDER.
        // Restore it before calculating the failed-delivery/return reduction.
        if ($this->hasPostShipmentAdjustment($order)) {
            $this->recordOrderEvent($order->loadMissing(['orderProducts', 'store']));
        }

        $return = $this->activeReturnsForOrder($order)->first();
        if ($return) {
            $this->recordReturnEvent($return->loadMissing(['items', 'order.store']));

            return;
        }

        $this->removeInactiveReturnEvents($order);

        if (strcasecmp((string) $order->platform, 'Shopee') === 0
            && strtoupper(trim((string) $order->order_status)) === 'TO_RETURN') {
            $this->recordOrderEvent($order->loadMissing(['orderProducts', 'store']));

            return;
        }

        $this->recordCancellationEvent($order);
    }

    private function removeInactiveReturnEvents(Order $order): void
    {
        // A final delivery failure remains financially relevant even when the
        // marketplace-generated return request is later closed or cancelled.
        if ($this->hasConfirmedFailedPackage($order)) {
            return;
        }

        $sourceIds = $order->returns()
            ->pluck('external_return_id')
            ->push($order->order_sn)
            ->filter(fn ($sourceId) => filled($sourceId))
            ->map(fn ($sourceId) => (string) $sourceId)
            ->unique()
            ->values()
            ->all();

        if (empty($sourceIds)) {
            return;
        }

        $userId = $order->store?->user_id
            ?? Store::whereKey($order->store_id)->value('user_id');

        PayableEvent::query()
            ->when($userId, fn ($query) => $query->where('user_id', $userId))
            ->where('platform', $order->platform)
            ->whereIn('source_id', $sourceIds)
            ->where('source_type', 'RETURN_ORDER')
            ->get()
            ->each->delete();
    }

    private function hasPostShipmentAdjustment(Order $order): bool
    {
        if ($this->hasConfirmedFailedPackage($order)) {
            return true;
        }

        if (! $this->hasActiveReturn($order)) {
            return false;
        }

        // Shopee's returns API is the authoritative source for return/refund
        // cases. The final order payload can already be CANCELLED and omit the
        // original tracking number, so requiring current package evidence here
        // incorrectly classifies a real return as a pre-shipment cancellation.
        if (strcasecmp((string) $order->platform, 'Shopee') === 0) {
            return true;
        }

        return $this->hasShipmentEvidence($order);
    }

    private function hasConfirmedFailedPackage(Order $order): bool
    {
        $failedPackages = $order->packages()
            ->where('normalized_logistics_status', 'DELIVERY_FAILED')
            ->get();

        if (strcasecmp((string) $order->platform, 'Shopee') !== 0) {
            return $failedPackages->isNotEmpty();
        }

        return $failedPackages->contains(function ($package) {
            $payload = array_merge($package->raw_data ?? [], [
                'logistics_status' => $package->logistics_status,
                'tracking_number' => $package->tracking_number,
            ]);

            return $this->logisticsNormalizer->normalizeShopeePackage($payload) === 'DELIVERY_FAILED';
        });
    }

    private function hasShipmentEvidence(Order $order): bool
    {
        $status = strtoupper(trim($order->order_status ?? ''));
        if (in_array($status, [
            'SHIPPED',
            'IN_TRANSIT',
            'TO_CONFIRM_RECEIVE',
            'DELIVERED',
            'COMPLETED',
            'TO_RETURN',
        ], true) || $order->stock_sync_shipped_at) {
            return true;
        }

        return $order->packages()
            ->whereNotNull('tracking_number')
            ->where('tracking_number', '!=', '')
            ->exists();
    }

    private function hasActiveReturn(Order $order): bool
    {
        return $this->activeReturnsForOrder($order)->isNotEmpty();
    }

    private function activeReturnsForOrder(Order $order)
    {
        return $order->returns()
            ->with('items')
            ->get()
            ->filter(fn (OrderReturn $return) => $this->isActiveReturn($return))
            ->values();
    }

    private function isActiveReturn(OrderReturn $return): bool
    {
        $normalizedStatus = strtoupper(trim((string) $return->normalized_status));
        $platformStatus = strtoupper(trim((string) ($return->platform_status ?: $return->return_status)));
        $cancelledPlatformStatuses = [
            'CANCELLED',
            'RETURN_OR_REFUND_CANCEL',
            'RETURN_OR_REFUND_REQUEST_CANCEL',
            'RETURN_OR_REFUND_REQUEST_CANCELED',
            'RETURN_OR_REFUND_REQUEST_CANCELLED',
        ];

        if ($normalizedStatus === 'CANCELLED'
            || in_array($platformStatus, $cancelledPlatformStatuses, true)) {
            return false;
        }

        if ($normalizedStatus !== 'REJECTED') {
            return true;
        }

        // Older syncs classified every Shopee CLOSED request as rejected.
        // A positive refund proves that the closed request affected payable.
        return strcasecmp((string) $return->platform, 'Shopee') === 0
            && $platformStatus === 'CLOSED'
            && (float) $return->refund_amount > 0;
    }

    public function cleanupStaleFailedDeliveryEvents(?int $userId = null): int
    {
        return PayableEvent::query()
            ->where('source_type', 'FAILED_DELIVERY')
            ->when($userId, fn ($query, $id) => $query->where('user_id', $id))
            ->whereNotExists(function ($query) {
                $query->selectRaw('1')
                    ->from('orders')
                    ->join('order_packages', 'order_packages.order_id', '=', 'orders.id')
                    ->whereColumn('orders.order_sn', 'payable_events.source_id')
                    ->where('order_packages.normalized_logistics_status', 'DELIVERY_FAILED');
            })
            ->delete();
    }

    /**
     * Synchronously sync all payable events for a user
     */
    public function syncPayableForUser(int $userId, ?string $startDate = null): void
    {
        $start = $startDate ? Carbon::parse($startDate) : null;

        $this->cleanupStaleFailedDeliveryEvents($userId);

        $userStores = Store::withoutGlobalScope('marketplace')->where('user_id', $userId)->pluck('id');
        if ($userStores->isEmpty()) {
            return;
        }

        // Clear assignments created by the old implicit fallback. Explicit UI
        // mappings always have a supplier_product_mappings row for the product.
        Product::whereIn('store_id', $userStores)
            ->whereNotNull('supplier_id')
            ->whereDoesntHave('supplierMappings', function ($query) {
                $query->whereColumn('supplier_product_mappings.supplier_id', 'products.supplier_id');
            })
            ->update(['supplier_id' => null]);

        $mappedSupplierIds = SupplierProductMapping::where('user_id', $userId)
            ->whereNotNull('supplier_id')
            ->distinct()
            ->pluck('supplier_id')
            ->merge(
                MasterProductVariant::query()
                    ->where('user_id', $userId)
                    ->whereNotNull('supplier_id')
                    ->distinct()
                    ->pluck('supplier_id')
            )
            ->unique()
            ->values();

        $staleEvents = PayableEvent::where('user_id', $userId)
            ->where(fn ($query) => $query->where('platform', '!=', 'Manual')->orWhereNull('platform'))
            ->whereNotNull('supplier_id');

        if ($mappedSupplierIds->isEmpty()) {
            $deletedEvents = $staleEvents->delete();
        } else {
            $deletedEvents = $staleEvents
                ->whereNotIn('supplier_id', $mappedSupplierIds)
                ->delete();
        }

        if ($deletedEvents > 0) {
            Log::info('PayableService: Removed events without explicit supplier mapping', [
                'user_id' => $userId,
                'deleted_events' => $deletedEvents,
            ]);
        }

        // Step 1: Pre-create ALL consecutive periods for this user's suppliers
        $suppliers = Supplier::where('user_id', $userId)->get();
        foreach ($suppliers as $supplier) {
            $supplierStart = $supplier->first_period_start;
            if ($supplierStart) {
                $this->ensureAllPeriods($supplierStart, $userId, $supplier);
            }
        }

        // Step 2: Sync order events for this user's stores
        $ordersQuery = Order::with('orderProducts')
            ->whereIn('store_id', $userStores)
            ->whereNotNull('order_status')
            ->whereNotIn(DB::raw('UPPER(order_status)'), ['UNPAID', 'UNKNOWN', 'ON_HOLD', '']);

        if ($start) {
            $ordersQuery->where('order_time', '>=', $start);
        }

        $orders = $ordersQuery->get();

        foreach ($orders as $order) {
            $this->recordOrderEvent($order);
            $this->recordCancellationEvent($order, 'FAILED_DELIVERY');
        }

        // Step 3: Sync return events for this user's stores
        $returns = OrderReturn::with('items', 'order')
            ->whereHas('order', function ($q) use ($userStores) {
                $q->whereIn('store_id', $userStores);
            })
            ->get();

        foreach ($returns as $return) {
            $date = $this->returnEventDate($return);
            if (! $start || Carbon::parse($date)->gte($start)) {
                $this->recordReturnEvent($return);
            }
        }

        // Step 4: Clean up any stale null supplier events if user has suppliers
        $hasSuppliers = Supplier::where('user_id', $userId)->exists();
        if ($hasSuppliers) {
            PayableEvent::where('user_id', $userId)
                ->whereNull('supplier_id')
                ->whereIn('source_id', function ($query) use ($userId) {
                    $query->select('source_id')
                        ->from('payable_events')
                        ->where('user_id', $userId)
                        ->whereNotNull('supplier_id');
                })
                ->delete();
        }
    }
}
