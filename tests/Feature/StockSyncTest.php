<?php

namespace Tests\Feature;

use App\Events\OrderStockSyncRequested;
use App\Exceptions\MarketplaceListingUnavailable;
use App\Jobs\SyncStockToMarketplaceJob;
use App\Models\MasterProduct;
use App\Models\MasterProductVariant;
use App\Models\Order;
use App\Models\OrderPackage;
use App\Models\OrderProduct;
use App\Models\Product;
use App\Models\SkuSyncGroup;
use App\Models\SkuSyncMember;
use App\Models\Store;
use App\Models\User;
use App\Models\VariantProduct;
use App\Services\ShopeeService;
use App\Services\StockSyncService;
use App\Services\TiktokService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Mockery;
use RuntimeException;
use Tests\TestCase;

class StockSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_setting_master_stock_queues_members_without_prematurely_updating_local_stock(): void
    {
        Queue::fake();
        [, $variant, $group, $member] = $this->createShopeeSyncMember();

        $queuedCount = app(StockSyncService::class)->setMasterStock($group, 15);

        $this->assertSame(1, $queuedCount);
        $this->assertSame(7, $variant->fresh()->stock);
        $this->assertSame('pending', $member->fresh()->sync_status);

        Queue::assertPushedOn('products', SyncStockToMarketplaceJob::class);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, function ($job) use ($member) {
            return $job->memberId === $member->id && $job->stock === 15;
        });
    }

    public function test_successful_stock_job_updates_local_stock_and_sync_status(): void
    {
        [, $variant, $group, $member] = $this->createShopeeSyncMember();
        $group->update(['master_stock' => 15]);
        $member->update(['sync_status' => 'pending']);

        $shopee = Mockery::mock(ShopeeService::class);
        $shopee->shouldReceive('updateStock')
            ->once()
            ->withArgs(fn ($store, $productId, $modelId, $stock) => $store->id === $member->store_id
                && $productId === '456'
                && $modelId === '789'
                && $stock === 15)
            ->andReturn(['error' => '', 'response' => ['failure_list' => []]]);

        $tiktok = Mockery::mock(TiktokService::class);
        $tiktok->shouldNotReceive('updateInventory');

        (new SyncStockToMarketplaceJob($member->id, 15))->handle($shopee, $tiktok);

        $this->assertSame(15, $variant->fresh()->stock);
        $this->assertSame('synced', $member->fresh()->sync_status);
        $this->assertNotNull($member->fresh()->last_synced_at);
        $this->assertNull($member->fresh()->last_sync_error);
    }

    public function test_job_skips_inactive_listings_even_when_an_update_is_already_queued(): void
    {
        Queue::fake();
        [$product, $variant, $group, $member] = $this->createShopeeSyncMember();
        $member->update(['sync_status' => 'failed', 'last_sync_error' => 'Previous failure']);
        $product->update(['product_status' => 'UNLIST']);

        $this->assertSame(0, app(StockSyncService::class)->setMasterStock($group, 15));
        Queue::assertNothingPushed();

        $shopee = Mockery::mock(ShopeeService::class)->shouldNotReceive('updateStock')->getMock();
        $tiktok = Mockery::mock(TiktokService::class)->shouldNotReceive('updateInventory')->getMock();
        (new SyncStockToMarketplaceJob($member->id, 15))->handle($shopee, $tiktok);

        $this->assertSame(7, $variant->fresh()->stock);
        $this->assertSame('idle', $member->fresh()->sync_status);
        $this->assertNull($member->fresh()->last_sync_error);
    }

    public function test_job_saves_a_newly_discovered_listing_status_without_marking_it_failed(): void
    {
        [$product, $variant, , $member] = $this->createShopeeSyncMember();
        $shopee = Mockery::mock(ShopeeService::class);
        $shopee->shouldReceive('updateStock')->once()->andThrow(new MarketplaceListingUnavailable('SELLER_DELETE'));

        (new SyncStockToMarketplaceJob($member->id, 15))->handle($shopee, Mockery::mock(TiktokService::class));

        $this->assertSame('deleted', $product->fresh()->listingStatus());
        $this->assertSame(7, $variant->fresh()->stock);
        $this->assertSame('idle', $member->fresh()->sync_status);
        $this->assertNull($member->fresh()->last_sync_error);
    }

    public function test_failed_stock_job_keeps_local_stock_and_records_marketplace_error(): void
    {
        [, $variant, $group, $member] = $this->createShopeeSyncMember();
        $group->update(['master_stock' => 15]);
        $member->update(['sync_status' => 'pending']);

        $shopee = Mockery::mock(ShopeeService::class);
        $shopee->shouldReceive('updateStock')
            ->once()
            ->andThrow(new RuntimeException('Shopee menolak pembaruan stok: invalid model id'));

        $tiktok = Mockery::mock(TiktokService::class);

        try {
            (new SyncStockToMarketplaceJob($member->id, 15))->handle($shopee, $tiktok);
            $this->fail('The stock job should rethrow marketplace errors.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('invalid model id', $exception->getMessage());
        }

        $this->assertSame(7, $variant->fresh()->stock);
        $this->assertSame('failed', $member->fresh()->sync_status);
        $this->assertStringContainsString('invalid model id', $member->fresh()->last_sync_error);
    }

    public function test_ready_order_deducts_stock_once_after_its_items_exist(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $store = $product->store;

        $order = Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id,
            'platform' => 'Shopee',
            'order_sn' => 'ORDER-1',
            'order_status' => 'READY_TO_SHIP',
            'order_time' => now(),
        ]));

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(5, $group->fresh()->master_stock);
        $this->assertNotNull($order->fresh()->stock_sync_processed_at);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, 1);
    }

    public function test_linked_master_inventory_moves_from_available_to_order_then_on_hand_when_shipped(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $master = MasterProduct::create([
            'user_id' => $product->store->user_id,
            'name' => 'Master Inventory',
            'status' => 'active',
            'source' => 'manual',
        ]);
        $masterVariant = MasterProductVariant::create([
            'master_product_id' => $master->id,
            'user_id' => $master->user_id,
            'sku' => 'SKU-TEST',
            'stock' => 7,
            'hpp' => 10000,
        ]);
        $group->update(['master_product_variant_id' => $masterVariant->id]);
        $order = $this->createReadyOrder($product, 'MASTER-INVENTORY-SHIPPED');
        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));

        $allocated = $masterVariant->fresh();
        $this->assertSame(7, $allocated->on_hand);
        $this->assertSame(2, $allocated->on_order);
        $this->assertSame(5, $allocated->stock);
        $this->assertSame(5, $group->fresh()->master_stock);

        $order->updateQuietly(['order_status' => 'SHIPPED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $shipped = $masterVariant->fresh();
        $this->assertSame(5, $shipped->on_hand);
        $this->assertSame(0, $shipped->on_order);
        $this->assertSame(5, $shipped->stock);
        $this->assertSame(2, $shipped->inventoryMovements()->count());
    }

    public function test_linked_master_inventory_releases_allocation_when_order_is_cancelled(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $master = MasterProduct::create([
            'user_id' => $product->store->user_id,
            'name' => 'Master Cancellation',
            'status' => 'active',
            'source' => 'manual',
        ]);
        $masterVariant = MasterProductVariant::create([
            'master_product_id' => $master->id,
            'user_id' => $master->user_id,
            'sku' => 'SKU-TEST',
            'stock' => 7,
            'hpp' => 10000,
        ]);
        $group->update(['master_product_variant_id' => $masterVariant->id]);
        $order = $this->createReadyOrder($product, 'MASTER-INVENTORY-CANCELLED');
        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        $order->updateQuietly(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $released = $masterVariant->fresh();
        $this->assertSame(7, $released->on_hand);
        $this->assertSame(0, $released->on_order);
        $this->assertSame(7, $released->stock);
        $this->assertSame(7, $group->fresh()->master_stock);
        $this->assertSame(2, $released->inventoryMovements()->count());
    }

    public function test_bundle_order_deducts_components_and_cancellation_restores_them(): void
    {
        Queue::fake();
        [$marketplaceProduct, , $bundleGroup] = $this->createSyncMember(
            'Shopee',
            '3PCS-DSP-KLR-HHN-M',
            'BUNDLE-PRODUCT',
            'BUNDLE-VARIANT'
        );
        $user = $marketplaceProduct->store->user;
        $master = MasterProduct::create([
            'user_id' => $user->id,
            'name' => 'Master Bundle',
            'status' => 'active',
            'source' => 'manual',
        ]);
        $black = MasterProductVariant::create([
            'master_product_id' => $master->id,
            'user_id' => $user->id,
            'sku' => 'DSP-KLR-HTM-M',
            'stock' => 10,
            'hpp' => 20000,
        ]);
        $navy = MasterProductVariant::create([
            'master_product_id' => $master->id,
            'user_id' => $user->id,
            'sku' => 'DSP-KLR-NVY-M',
            'stock' => 5,
            'hpp' => 22000,
        ]);
        $bundle = MasterProductVariant::create([
            'master_product_id' => $master->id,
            'user_id' => $user->id,
            'sku' => '3PCS-DSP-KLR-HHN-M',
            'stock' => 5,
            'hpp' => 62000,
            'is_bundle' => true,
        ]);
        $bundle->bundleComponents()->createMany([
            ['component_variant_id' => $black->id, 'quantity' => 2],
            ['component_variant_id' => $navy->id, 'quantity' => 1],
        ]);
        $blackGroup = SkuSyncGroup::create([
            'user_id' => $user->id,
            'master_product_variant_id' => $black->id,
            'sku' => $black->sku,
            'master_stock' => 10,
            'is_active' => true,
        ]);
        $navyGroup = SkuSyncGroup::create([
            'user_id' => $user->id,
            'master_product_variant_id' => $navy->id,
            'sku' => $navy->sku,
            'master_stock' => 5,
            'is_active' => true,
        ]);
        $bundleGroup->update([
            'master_product_variant_id' => $bundle->id,
            'master_stock' => 5,
        ]);
        $order = $this->createReadyOrder($marketplaceProduct, 'BUNDLE-ORDER-1');
        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $marketplaceProduct->product_id,
            'product_name' => $marketplaceProduct->product_name,
            'model_name' => 'Black + Navy',
            'sku' => $bundle->sku,
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));

        $this->assertSame(6, $blackGroup->fresh()->master_stock);
        $this->assertSame(3, $navyGroup->fresh()->master_stock);
        $this->assertSame(3, $bundleGroup->fresh()->master_stock);
        $this->assertCount(2, $order->fresh()->stock_sync_deductions);

        $order->updateQuietly(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(10, $blackGroup->fresh()->master_stock);
        $this->assertSame(5, $navyGroup->fresh()->master_stock);
        $this->assertSame(5, $bundleGroup->fresh()->master_stock);
    }

    public function test_tiktok_order_uses_platform_variant_id_when_variant_name_differs(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createSyncMember('Tiktokshop', 'SKU-TIKTOK', '9001', '7001');
        $order = $this->createReadyOrder($product, 'TIKTOK-ORDER-1');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Nama dari order berbeda',
            'platform_variant_id' => '7001',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));

        $this->assertSame(5, $group->fresh()->master_stock);
        $this->assertNotNull($order->fresh()->stock_sync_processed_at);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, 1);
    }

    public function test_shopee_order_uses_model_sku_when_variant_name_differs(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-2');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Nama dari order berbeda',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 1,
        ]));

        event(new OrderStockSyncRequested($order));

        $this->assertSame(6, $group->fresh()->master_stock);
        $this->assertNotNull($order->fresh()->stock_sync_processed_at);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, 1);
    }

    public function test_unresolved_variant_is_left_pending_for_a_later_product_sync(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-PENDING');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Varian yang belum tersinkron',
            'quantity_purchased' => 1,
        ]));

        event(new OrderStockSyncRequested($order));

        $this->assertSame(7, $group->fresh()->master_stock);
        $this->assertNull($order->fresh()->stock_sync_processed_at);
        Queue::assertNothingPushed();
    }

    public function test_final_cancellation_restores_deducted_stock_once(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-CANCELLED');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        $this->assertSame(5, $group->fresh()->master_stock);
        $this->assertSame([
            [
                'group_id' => $group->id,
                'sku' => 'SKU-TEST',
                'quantity' => 2,
            ],
        ], $order->fresh()->stock_sync_deductions);

        $order->updateQuietly(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order->fresh()));
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(7, $group->fresh()->master_stock);
        $this->assertNotNull($order->fresh()->stock_sync_reverted_at);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, 2);
    }

    public function test_pending_cancellation_does_not_restore_stock(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-IN-CANCEL');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        $order->updateQuietly(['order_status' => 'IN_CANCEL']);
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(5, $group->fresh()->master_stock);
        $this->assertNull($order->fresh()->stock_sync_reverted_at);
    }

    public function test_failed_delivery_cancellation_does_not_restore_stock(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-FAILED-DELIVERY');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        OrderPackage::withoutEvents(fn () => OrderPackage::create([
            'order_id' => $order->id,
            'platform' => 'Shopee',
            'package_id' => 'PACKAGE-FAILED',
            'normalized_logistics_status' => 'DELIVERY_FAILED',
        ]));

        $order->updateQuietly(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(5, $group->fresh()->master_stock);
        $this->assertNull($order->fresh()->stock_sync_reverted_at);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, 1);
    }

    public function test_order_that_was_already_shipped_is_not_automatically_restocked(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-SHIPPED-CANCEL');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        $order->updateQuietly(['order_status' => 'SHIPPED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertNotNull($order->fresh()->stock_sync_shipped_at);

        $order->updateQuietly(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(5, $group->fresh()->master_stock);
        $this->assertNull($order->fresh()->stock_sync_reverted_at);
        Queue::assertPushed(SyncStockToMarketplaceJob::class, 1);
    }

    public function test_cancellation_restores_only_the_quantity_actually_deducted(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $group->update(['master_stock' => 1]);
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-PARTIAL-STOCK');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        event(new OrderStockSyncRequested($order));
        $this->assertSame(0, $group->fresh()->master_stock);
        $this->assertSame(1, $order->fresh()->stock_sync_deductions[0]['quantity']);

        $order->updateQuietly(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order->fresh()));

        $this->assertSame(1, $group->fresh()->master_stock);
    }

    public function test_stale_ready_event_cannot_deduct_an_order_that_is_already_cancelled(): void
    {
        Queue::fake();
        [$product, , $group] = $this->createShopeeSyncMember();
        $order = $this->createReadyOrder($product, 'SHOPEE-ORDER-STALE-EVENT');

        OrderProduct::withoutEvents(fn () => OrderProduct::create([
            'order_id' => $order->id,
            'product_id' => $product->product_id,
            'product_name' => $product->product_name,
            'model_name' => 'Black',
            'sku' => 'SKU-TEST',
            'quantity_purchased' => 2,
        ]));

        $order->newQuery()->whereKey($order->id)->update(['order_status' => 'CANCELLED']);
        event(new OrderStockSyncRequested($order));

        $this->assertSame(7, $group->fresh()->master_stock);
        $this->assertNull($order->fresh()->stock_sync_processed_at);
        Queue::assertNothingPushed();
    }

    private function createShopeeSyncMember(): array
    {
        return $this->createSyncMember('Shopee', 'SKU-TEST', '456', '789');
    }

    private function createSyncMember(string $platform, string $sku, string $productId, string $variantId): array
    {
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => $platform,
            'store_name' => 'Test Store',
            'shopee_shop_id' => $platform === 'Shopee' ? '123456' : '0',
        ]);
        $product = Product::create([
            'store_id' => $store->id,
            'platform' => $platform,
            'product_status' => $platform === 'Shopee' ? 'NORMAL' : 'ACTIVATE',
            'product_id' => $productId,
            'product_name' => 'Test Product',
            'product_sku' => $sku,
            'stock' => 7,
        ]);
        $variant = VariantProduct::create([
            'product_id' => $product->id,
            'model_id' => $variantId,
            'model_name' => 'Black',
            'model_sku' => $sku,
            'stock' => 7,
        ]);
        $group = SkuSyncGroup::create([
            'user_id' => $user->id,
            'sku' => $sku,
            'master_stock' => 7,
            'is_active' => true,
        ]);
        $member = SkuSyncMember::create([
            'sku_sync_group_id' => $group->id,
            'store_id' => $store->id,
            'product_id' => $product->id,
            'variant_product_id' => $variant->id,
            'platform_product_id' => $productId,
            'platform_variant_id' => $variantId,
        ]);

        return [$product, $variant, $group, $member];
    }

    private function createReadyOrder(Product $product, string $orderSn): Order
    {
        return Order::withoutEvents(fn () => Order::create([
            'store_id' => $product->store_id,
            'platform' => $product->platform,
            'order_sn' => $orderSn,
            'order_status' => $product->platform === 'Tiktokshop' ? 'AWAITING_SHIPMENT' : 'READY_TO_SHIP',
            'order_time' => now(),
        ]));
    }
}
