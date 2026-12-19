<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\OrderPackage;
use App\Models\OrderProduct;
use App\Models\OrderReturn;
use App\Models\PayableEvent;
use App\Models\PayablePeriod;
use App\Models\Product;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\SupplierProductMapping;
use App\Models\User;
use App\Services\PayableService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PayableFailedDeliveryCleanupTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_removes_only_failed_delivery_events_without_a_failed_package(): void
    {
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => 'Tiktokshop',
            'store_name' => 'Test Store',
            'shopee_shop_id' => 'SHOP-1',
            'platform_shop_id' => 'SHOP-1',
        ]);
        $supplier = Supplier::create([
            'user_id' => $user->id,
            'name' => 'Test Supplier',
        ]);
        $period = PayablePeriod::withoutEvents(fn () => PayablePeriod::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'name' => 'Test Period',
            'start_date' => now()->subDay(),
            'end_date' => now()->addDay(),
        ]));

        $recoveredOrder = $this->createOrder($store, 'RECOVERED-ORDER');
        $failedOrder = $this->createOrder($store, 'FAILED-ORDER');

        OrderPackage::withoutEvents(fn () => OrderPackage::create([
            'order_id' => $recoveredOrder->id,
            'platform' => 'Tiktokshop',
            'package_id' => 'RECOVERED-PACKAGE',
            'normalized_logistics_status' => 'DELIVERED',
        ]));
        OrderPackage::withoutEvents(fn () => OrderPackage::create([
            'order_id' => $failedOrder->id,
            'platform' => 'Tiktokshop',
            'package_id' => 'FAILED-PACKAGE',
            'normalized_logistics_status' => 'DELIVERY_FAILED',
        ]));

        foreach ([$recoveredOrder, $failedOrder] as $order) {
            PayableEvent::withoutEvents(fn () => PayableEvent::create([
                'user_id' => $user->id,
                'supplier_id' => $supplier->id,
                'payable_period_id' => $period->id,
                'store_id' => $store->id,
                'platform' => 'Tiktokshop',
                'source_id' => $order->order_sn,
                'source_type' => 'FAILED_DELIVERY',
                'event_date' => now(),
                'amount' => -10000,
            ]));
        }

        $removed = app(PayableService::class)->cleanupStaleFailedDeliveryEvents($user->id);

        $this->assertSame(1, $removed);
        $this->assertDatabaseMissing('payable_events', [
            'source_id' => $recoveredOrder->order_sn,
            'source_type' => 'FAILED_DELIVERY',
        ]);
        $this->assertDatabaseHas('payable_events', [
            'source_id' => $failedOrder->order_sn,
            'source_type' => 'FAILED_DELIVERY',
        ]);
    }

    public function test_shopee_pre_shipment_cancellation_removes_order_and_reduction_events(): void
    {
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => 'Shopee',
            'store_name' => 'Shopee Store',
            'shopee_shop_id' => 'SHOPEE-1',
            'platform_shop_id' => 'SHOPEE-1',
        ]);
        $supplier = Supplier::create([
            'user_id' => $user->id,
            'name' => 'Shopee Supplier',
        ]);
        $period = PayablePeriod::withoutEvents(fn () => PayablePeriod::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'name' => 'Shopee Period',
            'start_date' => now()->subDay(),
            'end_date' => now()->addDay(),
        ]));
        $order = Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id,
            'platform' => 'Shopee',
            'order_sn' => 'SHOPEE-PRE-SHIP-CANCEL',
            'order_status' => 'CANCELLED',
            'order_time' => now(),
        ]));

        OrderPackage::withoutEvents(fn () => OrderPackage::create([
            'order_id' => $order->id,
            'platform' => 'Shopee',
            'package_id' => $order->order_sn,
            'logistics_status' => 'Pengiriman paket gagal',
            'normalized_logistics_status' => 'DELIVERY_FAILED',
        ]));

        foreach (['CREATE_ORDER', 'RETURN_ORDER', 'FAILED_DELIVERY'] as $sourceType) {
            PayableEvent::withoutEvents(fn () => PayableEvent::create([
                'user_id' => $user->id,
                'supplier_id' => $supplier->id,
                'payable_period_id' => $period->id,
                'store_id' => $store->id,
                'platform' => 'Shopee',
                'source_id' => $order->order_sn,
                'source_type' => $sourceType,
                'event_date' => now(),
                'amount' => $sourceType === 'CREATE_ORDER' ? 10000 : -10000,
            ]));
        }

        app(PayableService::class)->recordCancellationEvent($order);

        $this->assertDatabaseMissing('payable_events', [
            'source_id' => $order->order_sn,
        ]);
    }

    public function test_final_failed_delivery_promotes_an_existing_return_event(): void
    {
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => 'Tiktokshop',
            'store_name' => 'TikTok Store',
            'shopee_shop_id' => 'TIKTOK-FAILED-RETURN',
            'platform_shop_id' => 'TIKTOK-FAILED-RETURN',
        ]);
        $supplier = Supplier::create([
            'user_id' => $user->id,
            'name' => 'TikTok Supplier',
        ]);
        $period = PayablePeriod::withoutEvents(fn () => PayablePeriod::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'name' => 'Manual Target Period',
            'start_date' => now()->subDays(5),
            'end_date' => now()->addDay(),
            'is_manual' => true,
        ]));
        $order = Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id,
            'platform' => 'Tiktokshop',
            'order_sn' => 'FAILED-DELIVERY-WITH-RETURN',
            'order_status' => 'CANCELLED',
            'order_time' => now()->subDays(4),
        ]));
        $failedAt = now()->subDays(2)->startOfMinute();
        $this->addSupplierOrderItem($order, $supplier);

        OrderPackage::withoutEvents(fn () => OrderPackage::create([
            'order_id' => $order->id,
            'platform' => 'Tiktokshop',
            'package_id' => $order->order_sn,
            'normalized_logistics_status' => 'DELIVERY_FAILED',
            'failed_at' => $failedAt,
        ]));

        foreach (['CREATE_ORDER', 'RETURN_ORDER'] as $sourceType) {
            PayableEvent::withoutEvents(fn () => PayableEvent::create([
                'user_id' => $user->id,
                'supplier_id' => $supplier->id,
                'payable_period_id' => $period->id,
                'store_id' => $store->id,
                'platform' => 'Tiktokshop',
                'source_id' => $order->order_sn,
                'source_type' => $sourceType,
                'event_date' => now()->subDay(),
                'amount' => $sourceType === 'CREATE_ORDER' ? 10000 : -10000,
                'is_manual_moved' => $sourceType === 'RETURN_ORDER',
                'original_period_id' => $sourceType === 'RETURN_ORDER' ? $period->id : null,
            ]));
        }

        $cancelledReturn = OrderReturn::withoutEvents(fn () => OrderReturn::create([
            'order_id' => $order->id,
            'platform' => 'Tiktokshop',
            'external_return_id' => 'CANCELLED-FAILED-DELIVERY-RETURN',
            'return_status' => 'RETURN_OR_REFUND_REQUEST_CANCEL',
            'platform_status' => 'RETURN_OR_REFUND_REQUEST_CANCEL',
            'normalized_status' => 'CANCELLED',
            'created_at_platform' => now()->subDay(),
        ]));

        app(PayableService::class)->recordReturnEvent($cancelledReturn);

        $this->assertDatabaseMissing('payable_events', [
            'source_id' => $order->order_sn,
            'source_type' => 'RETURN_ORDER',
        ]);

        $failedEvent = PayableEvent::where('source_id', $order->order_sn)
            ->where('source_type', 'FAILED_DELIVERY')
            ->firstOrFail();

        $this->assertSame($period->id, $failedEvent->payable_period_id);
        $this->assertTrue($failedEvent->is_manual_moved);
        $this->assertSame($failedAt->format('Y-m-d H:i:s'), $failedEvent->event_date->format('Y-m-d H:i:s'));
        $this->assertSame(-10000.0, (float) $failedEvent->amount);
    }

    public function test_cancelled_and_rejected_return_requests_remove_stale_return_events(): void
    {
        foreach ([
            ['platform' => 'Shopee', 'status' => 'CANCELLED', 'normalized_status' => 'CANCELLED'],
            ['platform' => 'Tiktokshop', 'status' => 'RETURN_OR_REFUND_REQUEST_CANCEL', 'normalized_status' => 'UNKNOWN'],
            ['platform' => 'Tiktokshop', 'status' => 'REQUEST_REJECTED', 'normalized_status' => 'REJECTED'],
        ] as $index => $case) {
            [$order, $supplier, $period] = $this->createPayableOrderContext(
                $case['platform'],
                'CANCELLED-RETURN-'.$index,
            );
            $return = OrderReturn::withoutEvents(fn () => OrderReturn::create([
                'order_id' => $order->id,
                'platform' => $case['platform'],
                'external_return_id' => 'RETURN-'.$index,
                'return_status' => 'REQUESTED',
                'platform_status' => 'REQUESTED',
                'normalized_status' => 'PENDING',
                'created_at_platform' => now()->subHour(),
            ]));

            $this->createPayableEvent($order, $supplier, $period, 'CREATE_ORDER', 10000);
            $this->createPayableEvent($order, $supplier, $period, 'RETURN_ORDER', -10000);

            $return->update([
                'return_status' => $case['status'],
                'platform_status' => $case['status'],
                'normalized_status' => $case['normalized_status'],
            ]);

            $this->assertDatabaseHas('payable_events', [
                'source_id' => $order->order_sn,
                'source_type' => 'CREATE_ORDER',
            ]);
            $this->assertDatabaseMissing('payable_events', [
                'source_id' => $order->order_sn,
                'source_type' => 'RETURN_ORDER',
            ]);
        }
    }

    public function test_completed_return_request_remains_in_payable_history(): void
    {
        [$order, $supplier, $period] = $this->createPayableOrderContext('Shopee', 'COMPLETED-RETURN');
        $this->addSupplierOrderItem($order, $supplier);
        OrderReturn::withoutEvents(fn () => OrderReturn::create([
            'order_id' => $order->id,
            'platform' => 'Shopee',
            'external_return_id' => 'COMPLETED-RETURN-1',
            'return_status' => 'REFUND_PAID',
            'platform_status' => 'REFUND_PAID',
            'normalized_status' => 'COMPLETED',
            'refund_amount' => 10000,
            'created_at_platform' => now()->subHour(),
        ]));
        $this->createPayableEvent($order, $supplier, $period, 'CREATE_ORDER', 10000);
        $this->createPayableEvent($order, $supplier, $period, 'RETURN_ORDER', -10000);

        app(PayableService::class)->reconcileOrderLogistics($order);

        $this->assertDatabaseHas('payable_events', [
            'source_id' => $order->order_sn,
            'source_type' => 'RETURN_ORDER',
            'amount' => -10000,
        ]);
    }

    public function test_cancelling_one_request_keeps_another_completed_return(): void
    {
        [$order, $supplier, $period] = $this->createPayableOrderContext('Shopee', 'MULTIPLE-RETURNS');
        $this->addSupplierOrderItem($order, $supplier);
        OrderReturn::withoutEvents(fn () => OrderReturn::create([
            'order_id' => $order->id,
            'platform' => 'Shopee',
            'external_return_id' => 'COMPLETED-RETURN-2',
            'return_status' => 'REFUND_PAID',
            'platform_status' => 'REFUND_PAID',
            'normalized_status' => 'COMPLETED',
            'refund_amount' => 10000,
            'created_at_platform' => now()->subHours(2),
        ]));
        $cancelledReturn = OrderReturn::withoutEvents(fn () => OrderReturn::create([
            'order_id' => $order->id,
            'platform' => 'Shopee',
            'external_return_id' => 'CANCELLED-RETURN-2',
            'return_status' => 'REQUESTED',
            'platform_status' => 'REQUESTED',
            'normalized_status' => 'PENDING',
            'created_at_platform' => now()->subHour(),
        ]));
        $this->createPayableEvent($order, $supplier, $period, 'CREATE_ORDER', 10000);
        $this->createPayableEvent($order, $supplier, $period, 'RETURN_ORDER', -10000);

        $cancelledReturn->update([
            'return_status' => 'CANCELLED',
            'platform_status' => 'CANCELLED',
            'normalized_status' => 'CANCELLED',
        ]);

        $this->assertDatabaseHas('payable_events', [
            'source_id' => $order->order_sn,
            'source_type' => 'RETURN_ORDER',
            'amount' => -10000,
        ]);
    }

    public function test_deleting_the_last_return_record_removes_its_payable_event(): void
    {
        [$order, $supplier, $period] = $this->createPayableOrderContext('Shopee', 'DELETED-RETURN');
        $return = OrderReturn::withoutEvents(fn () => OrderReturn::create([
            'order_id' => $order->id,
            'platform' => 'Shopee',
            'external_return_id' => 'DELETED-RETURN-1',
            'return_status' => 'REQUESTED',
            'normalized_status' => 'PENDING',
            'created_at_platform' => now()->subHour(),
        ]));
        $this->createPayableEvent($order, $supplier, $period, 'CREATE_ORDER', 10000);
        $this->createPayableEvent($order, $supplier, $period, 'RETURN_ORDER', -10000);

        $return->delete();

        $this->assertDatabaseMissing('payable_events', [
            'source_id' => $order->order_sn,
            'source_type' => 'RETURN_ORDER',
        ]);
    }

    private function createPayableOrderContext(string $platform, string $orderSn): array
    {
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => $platform,
            'store_name' => $platform.' Store',
            'shopee_shop_id' => $platform.'-'.$orderSn,
            'platform_shop_id' => $platform.'-'.$orderSn,
        ]);
        $supplier = Supplier::create([
            'user_id' => $user->id,
            'name' => $platform.' Supplier',
            'first_period_start' => now()->subDay(),
        ]);
        $period = PayablePeriod::withoutEvents(fn () => PayablePeriod::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'name' => $platform.' Period',
            'start_date' => now()->subDay(),
            'end_date' => now()->addDay(),
        ]));
        $order = Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id,
            'platform' => $platform,
            'order_sn' => $orderSn,
            'order_status' => 'COMPLETED',
            'order_time' => now()->subDay(),
        ]));

        return [$order, $supplier, $period];
    }

    private function addSupplierOrderItem(Order $order, Supplier $supplier): void
    {
        $product = new Product([
            'store_id' => $order->store_id,
            'platform' => $order->platform,
            'product_id' => $order->id,
            'product_name' => 'Supplier Product',
        ]);
        $product->hpp = 10000;
        $product->save();

        SupplierProductMapping::create([
            'user_id' => $supplier->user_id,
            'supplier_id' => $supplier->id,
            'product_id' => $product->id,
            'platform_product_id' => $product->product_id,
        ]);

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'quantity_purchased' => 1,
            'price' => 30000,
        ]));
    }

    private function createPayableEvent(
        Order $order,
        Supplier $supplier,
        PayablePeriod $period,
        string $sourceType,
        int $amount,
    ): void {
        PayableEvent::withoutEvents(fn () => PayableEvent::create([
            'user_id' => $supplier->user_id,
            'supplier_id' => $supplier->id,
            'payable_period_id' => $period->id,
            'store_id' => $order->store_id,
            'platform' => $order->platform,
            'source_id' => $order->order_sn,
            'source_type' => $sourceType,
            'event_date' => now(),
            'amount' => $amount,
        ]));
    }

    private function createOrder(Store $store, string $orderSn): Order
    {
        return Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id,
            'platform' => 'Tiktokshop',
            'order_sn' => $orderSn,
            'order_status' => 'DELIVERED',
            'order_time' => now(),
        ]));
    }
}
