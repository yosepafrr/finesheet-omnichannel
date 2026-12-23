<?php

namespace Tests\Feature;

use App\Events\OrderStockSyncRequested;
use App\Jobs\HandleShopeeOrderWebhookJob;
use App\Jobs\SyncShopeeOrderJob;
use App\Models\Order;
use App\Models\PayableEvent;
use App\Models\PayablePeriod;
use App\Models\Store;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Tests\TestCase;

class ShopeeOrderSyncTest extends TestCase
{
    use RefreshDatabase;

    private Store $store;

    private Order $existingOrder;

    private PayableEvent $payableEvent;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'shopee.base_url' => 'https://shopee.test',
            'services.shopee.partner_id' => 123,
            'services.shopee.partner_key' => 'test-key',
        ]);
        Http::preventStrayRequests();
        Event::fake([OrderStockSyncRequested::class]);

        $user = User::factory()->create();
        $this->store = Store::create([
            'user_id' => $user->id,
            'platform' => 'Shopee',
            'store_name' => 'Test store',
            'shopee_shop_id' => 456,
            'access_token' => 'test-token',
            'token_expired_at' => now()->addHours(3),
        ]);
        $this->existingOrder = Order::withoutEvents(fn () => Order::create([
            'store_id' => $this->store->id,
            'platform' => 'Shopee',
            'order_sn' => 'EXISTING',
            'order_status' => 'SHIPPED',
            'order_time' => '2026-12-22 08:00:00',
            'raw_data' => ['order_status' => 'SHIPPED'],
        ]));
        $period = PayablePeriod::create([
            'user_id' => $user->id,
            'name' => 'Test period',
            'start_date' => '2026-12-19 00:00:00',
            'end_date' => '2026-12-31 23:59:59',
        ]);
        $this->payableEvent = PayableEvent::withoutEvents(fn () => PayableEvent::create([
            'user_id' => $user->id,
            'payable_period_id' => $period->id,
            'platform' => 'Shopee',
            'source_id' => $this->existingOrder->order_sn,
            'source_type' => 'CREATE_ORDER',
            'event_date' => $this->existingOrder->order_time,
            'amount' => 65000,
        ]));
    }

    public function test_empty_details_preserve_the_order_and_payable_event(): void
    {
        Http::fake([
            '*/get_order_list*' => Http::response([
                'response' => ['order_list' => [['order_sn' => 'EXISTING'], ['order_sn' => 'NEW']]],
            ]),
            '*/get_order_detail*' => Http::response(['response' => ['order_list' => []]]),
        ]);

        $this->assertIncompleteSync(2);

        $this->assertExistingOrderPreserved();
        $this->assertDatabaseMissing('orders', ['order_sn' => 'NEW']);
    }

    public function test_partial_response_saves_valid_details_and_retries_incomplete_orders(): void
    {
        $createdAt = Carbon::parse('2026-12-23 08:00:00', config('app.timezone'));
        Http::fake([
            '*/get_order_list*' => Http::response([
                'response' => ['order_list' => [['order_sn' => 'EXISTING'], ['order_sn' => 'NEW']]],
            ]),
            '*/get_order_detail*' => Http::sequence()
                ->push(['response' => ['order_list' => [
                    ['order_sn' => 'EXISTING', 'create_time' => $createdAt->timestamp],
                    ['order_sn' => 'NEW', 'order_status' => 'SHIPPED', 'create_time' => $createdAt->timestamp],
                    ['order_sn' => 'UNREQUESTED', 'order_status' => 'SHIPPED', 'create_time' => $createdAt->timestamp],
                ]]])
                ->push(['response' => ['order_list' => [
                    ['order_sn' => 'EXISTING', 'order_status' => 'COMPLETED', 'create_time' => $this->existingOrder->order_time->timestamp],
                    ['order_sn' => 'NEW', 'order_status' => 'SHIPPED', 'create_time' => $createdAt->timestamp],
                ]]]),
            '*/get_escrow_detail*' => Http::response(['response' => []]),
        ]);

        $this->assertIncompleteSync(1);

        $this->assertExistingOrderPreserved();
        $this->assertDatabaseHas('orders', ['order_sn' => 'NEW', 'order_status' => 'SHIPPED', 'order_time' => $createdAt->toDateTimeString()]);
        $this->assertDatabaseMissing('orders', ['order_sn' => 'UNREQUESTED']);

        app()->call([new SyncShopeeOrderJob($this->store->id, 1), 'handle']);

        $this->assertSame('COMPLETED', $this->existingOrder->fresh()->order_status);
        $this->assertSame(1, Order::where('order_sn', 'NEW')->count());
    }

    public function test_webhook_with_missing_creation_time_preserves_existing_order(): void
    {
        Http::fake([
            '*/get_order_detail*' => Http::response(['response' => ['order_list' => [
                ['order_sn' => 'EXISTING', 'order_status' => 'COMPLETED'],
            ]]]),
        ]);

        try {
            app()->call([new HandleShopeeOrderWebhookJob($this->store->shopee_shop_id, 'EXISTING'), 'handle']);
            $this->fail('An incomplete webhook response must be retried.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Shopee order detail unavailable', $exception->getMessage());
        }

        $this->assertExistingOrderPreserved();
    }

    public function test_legacy_sync_with_incomplete_details_preserves_existing_order(): void
    {
        Http::fake([
            '*/get_order_list*' => Http::sequence()
                ->push(['response' => ['order_list' => [
                    ['order_sn' => 'EXISTING'],
                    ['order_sn' => 'NEW'],
                ]]])
                ->whenEmpty(Http::response(['response' => ['order_list' => []]])),
            '*/get_order_detail*' => Http::response(['response' => ['order_list' => [
                ['order_sn' => 'EXISTING', 'order_status' => 'COMPLETED'],
            ]]]),
        ]);

        $this->actingAs($this->store->user)->get(route('shopee.orders', ['store_id' => $this->store->id]))
            ->assertRedirect('/profit-tracker');

        $this->assertExistingOrderPreserved();
        $this->assertDatabaseMissing('orders', ['order_sn' => 'NEW']);
    }

    private function assertIncompleteSync(int $orders): void
    {
        try {
            app()->call([new SyncShopeeOrderJob($this->store->id, 1), 'handle']);
            $this->fail('A sync with incomplete details must be retried.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString("{$orders} orders require valid details", $exception->getMessage());
        }
    }

    private function assertExistingOrderPreserved(): void
    {
        $order = $this->existingOrder->fresh();
        $this->assertSame('SHIPPED', $order->order_status);
        $this->assertSame('2026-12-22 08:00:00', $order->order_time->toDateTimeString());
        $this->assertSame(['order_status' => 'SHIPPED'], $order->raw_data);
        $this->assertDatabaseHas('payable_events', [
            'id' => $this->payableEvent->id,
            'source_type' => 'CREATE_ORDER',
            'amount' => 65000,
        ]);
    }
}
