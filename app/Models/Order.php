<?php

namespace App\Models;

use App\Events\OrderCreated;
use App\Events\OrderUpdated;
use App\Services\OrderListSortService;
use App\Services\PayableService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Log;

class Order extends Model
{
    protected $table = 'orders';

    protected static function booted()
    {
        static::saving(function (Order $order) {
            if ($order->isDirty('raw_data') && is_array($order->raw_data)) {
                foreach (app(OrderListSortService::class)->dates($order->raw_data, (string) $order->platform) as $key => $value) {
                    $order->setAttribute($key, $value);
                }
            }
        });
        static::saved(function ($order) {
            $statusUpper = strtoupper(trim($order->order_status ?? ''));
            $isCancelled = in_array($statusUpper, ['CANCEL', 'CANCELLED', 'IN_CANCEL'], true);
            if ($order->isDirty(['order_status', 'normalized_cancel_category'])
                || ($isCancelled && $order->isDirty(['cancelled_at', 'ready_to_ship_at']))) {
                if ($isCancelled) {
                    app(PayableService::class)->recordCancellationEvent($order, 'FAILED_DELIVERY');
                } elseif (empty($statusUpper) || in_array($statusUpper, ['UNPAID', 'UNKNOWN', 'ON_HOLD'])) {
                    PayableEvent::where('source_id', $order->order_sn)
                        ->where('source_type', 'CREATE_ORDER')
                        ->delete();
                } else {
                    app(PayableService::class)->recordOrderEvent($order);
                }
            }

            // Smart Notification Logic (OrderCreated is treated as "Pesanan Baru" in frontend)
            $isPerluDikirim = in_array($statusUpper, ['READY_TO_SHIP', 'PROCESSED', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION']);

            $shouldNotify = false;
            if ($order->wasRecentlyCreated && $isPerluDikirim) {
                $shouldNotify = true;
            } elseif (! $order->wasRecentlyCreated && $order->isDirty('order_status')) {
                $oldStatus = strtoupper(trim($order->getOriginal('order_status')));
                if (! in_array($oldStatus, ['READY_TO_SHIP', 'PROCESSED', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION']) && $isPerluDikirim) {
                    $shouldNotify = true;
                }
            }

            if ($shouldNotify) {
                try {
                    event(new OrderCreated($order));
                } catch (\Throwable $e) {
                    Log::warning('Failed to broadcast OrderCreated: '.$e->getMessage());
                }
            }

            $profitFields = [
                'store_id',
                'platform',
                'order_status',
                'order_time',
                'order_selling_price',
                'escrow_amount',
                'escrow_amount_after_adjustment',
                'sale_escrow_amount',
                'fee_details',
                'normalized_cancel_category',
                'cancelled_at',
            ];
            if ($order->wasRecentlyCreated || $order->wasChanged($profitFields)) {
                CashflowProfitSnapshot::invalidateForOrder($order);

                if ($order->wasChanged('order_time') && $order->getOriginal('order_time')) {
                    $order->loadMissing('store:id,user_id');
                    CashflowProfitSnapshot::invalidate(
                        (int) $order->store?->user_id,
                        $order->getOriginal('order_time'),
                    );
                }
            }

            // Broadcast only meaningful order-list changes. Bulk sync can save many
            // rows and would otherwise flood the browser with refresh events.
            $shouldBroadcastUpdate = ! $order->wasRecentlyCreated && $order->wasChanged([
                'order_status',
                'normalized_cancel_category',
                'order_selling_price',
                'escrow_amount',
                'escrow_amount_after_adjustment',
                'sale_escrow_amount',
                'sale_escrow_source',
                'sale_escrow_is_estimated',
                'sale_escrow_sample_size',
                'sale_escrow_ratio',
                'fee_details',
                'fulfillment_status',
                'fulfillment_error',
                'shipping_label_printed_at',
            ]);

            if ($shouldBroadcastUpdate) {
                try {
                    broadcast(new OrderUpdated($order));
                } catch (\Throwable $e) {
                    Log::warning('Failed to broadcast OrderUpdated: '.$e->getMessage());
                }
            }
        });

        static::deleted(fn (Order $order) => CashflowProfitSnapshot::invalidateForOrder($order));
    }

    protected $fillable = [
        'store_id',
        'platform',
        'order_sn',
        'booking_sn',
        'order_status',
        'order_time',
        'ready_to_ship_at',
        'cod',
        'ship_by_date',
        'message_to_seller',
        'raw_data',
        'order_selling_price',
        'escrow_amount',
        'escrow_amount_after_adjustment',
        'sale_escrow_amount',
        'sale_escrow_source',
        'sale_escrow_is_estimated',
        'sale_escrow_sample_size',
        'sale_escrow_ratio',
        'fee_details',
        'cancel_source',
        'cancel_reason',
        'buyer_cancel_reason',
        'normalized_cancel_category',
        'cancelled_at',
        'stock_sync_processed_at',
        'stock_sync_deductions',
        'stock_sync_reverted_at',
        'stock_sync_shipped_at',
        'fulfillment_status',
        'fulfillment_error',
        'fulfillment_requested_at',
        'fulfillment_completed_at',
        'shipping_label_printed_at',
        'created_at',
        'updated_at',
    ];

    protected $casts = [
        'cod' => 'boolean',
        'ship_by_date' => 'datetime',
        'order_time' => 'datetime',
        'ready_to_ship_at' => 'datetime',
        'raw_data' => 'array',
        'fee_details' => 'array',
        'total_amount' => 'float',
        'order_selling_price' => 'float',
        'escrow_amount' => 'float',
        'escrow_amount_after_adjustment' => 'float',
        'sale_escrow_amount' => 'float',
        'sale_escrow_is_estimated' => 'boolean',
        'sale_escrow_sample_size' => 'integer',
        'sale_escrow_ratio' => 'float',
        'stock_sync_processed_at' => 'datetime',
        'stock_sync_deductions' => 'array',
        'stock_sync_reverted_at' => 'datetime',
        'stock_sync_shipped_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'fulfillment_requested_at' => 'datetime',
        'fulfillment_completed_at' => 'datetime',
        'shipping_label_printed_at' => 'datetime',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class, 'product_id', 'product_id');
    }

    public function orderProducts()
    {
        return $this->hasMany(OrderProduct::class, 'order_id', 'id')->orderBy('id', 'asc');
    }

    public function store()
    {
        return $this->belongsTo(Store::class, 'store_id', 'id')->withoutGlobalScope('marketplace');
    }

    public function returns()
    {
        return $this->hasMany(OrderReturn::class);
    }

    public function packages()
    {
        return $this->hasMany(OrderPackage::class);
    }
}
