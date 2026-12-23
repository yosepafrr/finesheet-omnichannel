<?php

namespace App\Services;

use App\Models\Order;
use Illuminate\Support\Collection;

class OrderEscrowService
{
    public function __construct(
        private readonly ?LogisticsStatusNormalizer $logisticsStatusNormalizer = null,
    ) {}

    public const CATEGORY_NEEDS_SHIPPING = 'perlu_dikirim';

    public const CATEGORY_SHIPPED = 'dikirim';

    public const CATEGORY_RETURN_CANCEL = 'return_cancel';

    private const NEEDS_SHIPPING_STATUSES = [
        'READY_TO_SHIP',
        'PROCESSED',
        'AWAITING_SHIPMENT',
        'AWAITING_COLLECTION',
    ];

    private const SHIPPED_STATUSES = [
        'SHIPPED',
        'IN_TRANSIT',
        'DELIVERED',
        'TO_CONFIRM_RECEIVE',
    ];

    private const CANCELLED_ORDER_STATUSES = [
        'CANCEL',
        'CANCELLED',
        'IN_CANCEL',
    ];

    private const HISTORICALLY_SHIPPED_ORDER_STATUSES = [
        ...self::SHIPPED_STATUSES,
        'COMPLETED',
        'TO_RETURN',
        'RETURNED',
    ];

    private const PROFIT_ANALYTICS_STATUSES = [
        ...self::NEEDS_SHIPPING_STATUSES,
        ...self::SHIPPED_STATUSES,
        'COMPLETED',
    ];

    private const INACTIVE_RETURN_STATUSES = [
        'REJECTED',
        'CANCELLED',
    ];

    private const CANCELLED_RETURN_PLATFORM_STATUSES = [
        'CANCELLED',
        'RETURN_OR_REFUND_CANCEL',
        'RETURN_OR_REFUND_REQUEST_CANCEL',
        'RETURN_OR_REFUND_REQUEST_CANCELED',
        'RETURN_OR_REFUND_REQUEST_CANCELLED',
    ];

    public function amount(Order $order): float
    {
        return round($this->platformAmount($order) - $this->excludedShipping($order), 2);
    }

    private function platformAmount(Order $order): float
    {
        $amount = $order->escrow_amount;
        $adjustedAmount = $order->escrow_amount_after_adjustment;

        // Shopee can temporarily return escrow_amount=0 while the adjusted
        // amount is already populated. Treat the positive adjusted value as
        // the usable amount instead of displaying a misleading zero.
        if ((! is_numeric($amount) || abs((float) $amount) < 0.0001)
            && is_numeric($adjustedAmount)
            && (float) $adjustedAmount > 0) {
            return (float) $adjustedAmount;
        }

        return (float) ($amount ?? $adjustedAmount ?? 0);
    }

    public function excludedShipping(Order $order): float
    {
        $platformAmount = $this->platformAmount($order);
        if (abs($platformAmount) < 0.0001) {
            return 0.0;
        }

        $details = $order->fee_details ?? [];
        $platform = strtolower((string) $order->platform);
        $shipping = match ($platform) {
            'shopee' => $this->shopeeNetShipping($details) ?? 0.0,
            'tiktokshop' => $this->tiktokEstimatedShipping($details, $platformAmount),
            default => 0.0,
        };

        if ($shipping !== 0.0 && in_array($this->category($order), [self::CATEGORY_NEEDS_SHIPPING, self::CATEGORY_SHIPPED], true)) {
            return $shipping;
        }

        return 0.0;
    }

    private function tiktokEstimatedShipping(array $details, float $platformAmount): float
    {
        if (($details['source'] ?? null) !== 'unsettled') {
            return 0.0;
        }

        $estimatedAmount = 0.0;
        $shipping = 0.0;
        foreach ($details['transactions'] ?? [] as $transaction) {
            if (! is_array($transaction) || ! is_numeric($transaction['est_settlement_amount'] ?? null)) {
                continue;
            }
            $estimatedAmount += (float) $transaction['est_settlement_amount'];
            $netShipping = $transaction['est_shipping_cost_amount'] ?? $transaction['shipping_cost_amount'] ?? null;
            $shipping += is_numeric($netShipping) ? (float) $netShipping : 0.0;
        }

        // Only remove shipping that is part of the same per-order estimate.
        return abs($estimatedAmount - $platformAmount) < 0.01 ? $shipping : 0.0;
    }

    public function shopeeNetShipping(array $details): ?float
    {
        $income = is_array($details['order_income'] ?? null) ? $details['order_income'] : $details;
        if (is_numeric($income['final_shipping_fee'] ?? null)) {
            return (float) $income['final_shipping_fee'];
        }
        if (! is_numeric($income['actual_shipping_fee'] ?? null)) {
            return null;
        }

        return (float) ($income['buyer_paid_shipping_fee'] ?? 0)
            + (float) ($income['shopee_shipping_rebate'] ?? 0)
            + (float) ($income['shipping_fee_discount_from_3pl'] ?? 0)
            - (float) $income['actual_shipping_fee'];
    }

    public function needsShopeeFinanceRefresh(Order $order): bool
    {
        if (strcasecmp((string) $order->platform, 'Shopee') !== 0) {
            return false;
        }

        if (empty($order->fee_details)) {
            return true;
        }

        // A negative final escrow is valid for refunded orders. Only a zero
        // balance on an active order can still be a provisional platform value.
        if ($this->amount($order) !== 0.0) {
            return false;
        }

        $status = strtoupper(trim((string) $order->order_status));

        if ($status === 'COMPLETED') {
            return ! $this->hasReturnOrFailedDelivery($order)
                && ! $this->isPreShipmentCancellation($order);
        }

        return in_array(
            $status,
            [...self::NEEDS_SHIPPING_STATUSES, ...self::SHIPPED_STATUSES],
            true,
        );
    }

    public function category(Order $order): ?string
    {
        $status = strtoupper(trim((string) $order->order_status));

        if (in_array($status, self::SHIPPED_STATUSES, true)) {
            return $this->hasReturnOrFailedDelivery($order)
                ? self::CATEGORY_RETURN_CANCEL
                : self::CATEGORY_SHIPPED;
        }

        if (in_array($status, self::NEEDS_SHIPPING_STATUSES, true)) {
            return self::CATEGORY_NEEDS_SHIPPING;
        }

        return null;
    }

    public function isProfitAnalyticsEligible(Order $order): bool
    {
        $status = strtoupper(trim((string) $order->order_status));

        return in_array($status, self::PROFIT_ANALYTICS_STATUSES, true)
            && ! $this->hasReturnOrFailedDelivery($order);
    }

    public function isProfitAnalyticsSaleEligible(Order $order): bool
    {
        if ($this->isPreShipmentCancellation($order)) {
            return false;
        }

        $status = strtoupper(trim((string) $order->order_status));

        return in_array($status, self::PROFIT_ANALYTICS_STATUSES, true)
            || $this->hasReturnOrFailedDelivery($order);
    }

    public function isPreShipmentCancellation(Order $order): bool
    {
        $status = strtoupper(trim((string) $order->order_status));

        // Stock is only reverted when the order is cancelled before it reaches
        // a shipped state. Keep this historical marker authoritative even if a
        // later marketplace sync sends an inconsistent terminal status.
        if ($order->stock_sync_reverted_at) {
            return true;
        }

        if (! in_array($status, self::CANCELLED_ORDER_STATUSES, true)) {
            return false;
        }

        // Payment-timeout cancellations cannot have reached courier handover.
        // Treat the platform reason as authoritative because older sync runs
        // can leave an incorrect shipped marker or a zero-value return record.
        if (OrderCancellationMapper::isPaymentCancellationReason(
            $order->cancel_reason,
            $order->buyer_cancel_reason,
        )) {
            return true;
        }

        // This category explicitly means the seller never handed the package
        // to the courier. It also overrides stale package rows created by older
        // failed-delivery classification rules.
        if (strtoupper(trim((string) $order->normalized_cancel_category)) === 'SELLER_LATE_SHIPMENT') {
            return true;
        }

        return ! $this->wasEverShipped($order);
    }

    public function wasEverShipped(Order $order): bool
    {
        $status = strtoupper(trim((string) $order->order_status));

        if (in_array($status, self::HISTORICALLY_SHIPPED_ORDER_STATUSES, true)
            || $order->stock_sync_shipped_at) {
            return true;
        }

        if (! $order->relationLoaded('packages')) {
            $order->load('packages');
        }

        return $order->packages->contains(function ($package) {
            $status = strtoupper(trim((string) $package->normalized_logistics_status));

            if ($status === 'DELIVERED') {
                return true;
            }

            return $status === 'DELIVERY_FAILED'
                && $this->hasConfirmedFailedDeliveryEvidence($package);
        });
    }

    private function hasConfirmedFailedDeliveryEvidence(mixed $package): bool
    {
        $payload = is_array($package->raw_data ?? null) ? $package->raw_data : [];
        $normalizer = $this->logisticsStatusNormalizer ?? new LogisticsStatusNormalizer;
        $trackingNumber = trim((string) (
            $package->tracking_number
            ?: $normalizer->trackingNumber($payload)
        ));
        $historyHasFinalFailure = collect($normalizer->history($payload))
            ->contains(function (array $event) use ($trackingNumber) {
                return ($event['is_failed_delivery'] ?? false)
                    && ((int) ($event['timestamp'] ?? 0) > 0
                        || ($event['action_code'] ?? null) !== null
                        || $trackingNumber !== '');
            });

        if ($historyHasFinalFailure) {
            return true;
        }

        // A tracking number plus the carrier's final status is acceptable for
        // older records that do not retain a full tracking timeline. A number
        // by itself is not enough because labels exist before courier handover.
        return $trackingNumber !== ''
            && $normalizer->isFailedDelivery($package->logistics_status);
    }

    /** @return array<int, string> */
    public function realtimeStatuses(): array
    {
        return array_values(array_unique([
            ...self::NEEDS_SHIPPING_STATUSES,
            ...self::SHIPPED_STATUSES,
        ]));
    }

    /** @return array<int, string> */
    public function needsShippingStatuses(): array
    {
        return self::NEEDS_SHIPPING_STATUSES;
    }

    /** @return array<int, string> */
    public function profitAnalyticsStatuses(): array
    {
        return self::PROFIT_ANALYTICS_STATUSES;
    }

    /**
     * @param  Collection<int, Order>  $orders
     * @param  array<int, string>  $includedCategories
     * @return array{
     *     total_escrow: float,
     *     total_orders: int,
     *     status_counts: array<string, int>,
     *     status_escrow: array<string, float>
     * }
     */
    public function summarize(Collection $orders, array $includedCategories): array
    {
        $statusCounts = $this->emptyCategoryValues(0);
        $statusEscrow = $this->emptyCategoryValues(0.0);
        $totalEscrow = 0.0;
        $totalOrders = 0;

        foreach ($orders as $order) {
            $category = $this->category($order);

            if ($category === null) {
                continue;
            }

            $amount = $this->amount($order);

            // Return/batal is a subset of the Order List "Dikirim" statuses.
            // Keep the shipped metric inclusive while the selected totals remain
            // mutually exclusive and therefore cannot count an order twice.
            if ($category === self::CATEGORY_RETURN_CANCEL) {
                $statusCounts[self::CATEGORY_SHIPPED]++;
                $statusEscrow[self::CATEGORY_SHIPPED] += $amount;
            }

            $statusCounts[$category]++;
            $statusEscrow[$category] += $amount;

            if (in_array($category, $includedCategories, true)) {
                $totalEscrow += $amount;
                $totalOrders++;
            }
        }

        return [
            'total_escrow' => $totalEscrow,
            'total_orders' => $totalOrders,
            'status_counts' => $statusCounts,
            'status_escrow' => $statusEscrow,
        ];
    }

    public function hasReturnOrFailedDelivery(Order $order): bool
    {
        return $this->activeReturns($order)->isNotEmpty()
            || $this->failedDeliveryPackages($order)->isNotEmpty();
    }

    public function activeReturns(Order $order): Collection
    {
        if (! $order->relationLoaded('returns')) {
            $order->load('returns.items');
        }

        return $order->returns->filter(function ($return) {
            $status = strtoupper(trim((string) $return->normalized_status));
            $platformStatus = strtoupper(trim((string) ($return->platform_status ?: $return->return_status)));

            if (in_array($platformStatus, self::CANCELLED_RETURN_PLATFORM_STATUSES, true)) {
                return false;
            }

            if (! in_array($status, self::INACTIVE_RETURN_STATUSES, true)) {
                return true;
            }

            return $status === 'REJECTED'
                && strcasecmp((string) $return->platform, 'Shopee') === 0
                && $platformStatus === 'CLOSED'
                && (float) $return->refund_amount > 0;
        })->values();
    }

    public function failedDeliveryPackages(Order $order): Collection
    {
        if (! $order->relationLoaded('packages')) {
            $order->load('packages');
        }

        return $order->packages->filter(
            fn ($package) => strtoupper(trim((string) $package->normalized_logistics_status)) === 'DELIVERY_FAILED'
        )->values();
    }

    /**
     * @template TValue of int|float
     *
     * @param  TValue  $value
     * @return array<string, TValue>
     */
    private function emptyCategoryValues(int|float $value): array
    {
        return [
            self::CATEGORY_NEEDS_SHIPPING => $value,
            self::CATEGORY_SHIPPED => $value,
            self::CATEGORY_RETURN_CANCEL => $value,
        ];
    }
}
