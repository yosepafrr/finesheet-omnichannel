<?php

namespace Tests\Feature;

use App\Jobs\SyncTiktokEscrowJob;
use App\Jobs\SyncTiktokUnsettledJob;
use App\Models\Order;
use App\Models\Store;
use App\Models\User;
use App\Services\MarketplaceEscrowSnapshotService;
use App\Services\OrderEscrowService;
use App\Services\TiktokEscrowAmountResolver;
use App\Services\TiktokService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Tests\TestCase;

class TiktokEscrowSyncTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private Store $store;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->store = Store::create([
            'user_id' => $this->user->id,
            'store_name' => 'TikTok Shop',
            'platform' => 'Tiktokshop',
            'shopee_shop_id' => 'TIKTOK-SHOP',
        ]);
    }

    public function test_batch_unsettled_sync_keeps_settled_orders_out_of_escrow(): void
    {
        $settled = $this->createOrder('SETTLED', [
            'escrow_amount' => 90000,
            'fee_details' => ['source' => 'settled', 'summary' => ['settlement_amount' => '90000']],
            'sale_escrow_amount' => 95000,
        ]);
        $pending = $this->createOrder('PENDING', ['order_status' => 'IN_TRANSIT']);
        $tiktok = Mockery::mock(TiktokService::class);
        $tiktok->shouldReceive('getUnsettledTransactions')->once()->andReturn([
            'code' => 0,
            'data' => ['transactions' => [
                ['order_id' => $settled->order_sn, 'est_settlement_amount' => '120000'],
                ['order_id' => $pending->order_sn, 'est_settlement_amount' => '75000'],
            ]],
        ]);

        (new SyncTiktokUnsettledJob($this->store->id))->handle($tiktok, app(TiktokEscrowAmountResolver::class));

        $this->assertSame('settled', $settled->fresh()->fee_details['source']);
        $this->assertSame(90000.0, (float) $settled->fresh()->escrow_amount);
        $this->assertSame(95000.0, (float) $settled->fresh()->sale_escrow_amount);
        $this->assertSame('unsettled', $pending->fresh()->fee_details['source']);
        $snapshot = app(MarketplaceEscrowSnapshotService::class)->forUser($this->user);
        $this->assertSame(1, $snapshot['order_count']);
        $this->assertSame(1, $snapshot['settled_order_count']);
        $this->assertSame(75000.0, $snapshot['total']);
    }

    public function test_individual_sync_can_update_a_settlement_but_skips_fallback_when_statement_is_unavailable(): void
    {
        $order = $this->createOrder('SETTLED', [
            'escrow_amount' => 90000,
            'fee_details' => ['source' => 'settled', 'summary' => ['settlement_amount' => '90000']],
        ]);
        $tiktok = Mockery::mock(TiktokService::class);
        $tiktok->shouldReceive('ensureValidToken')->twice();
        $tiktok->shouldReceive('getStatementTransaction')->twice()->andReturn(
            ['code' => 0, 'data' => []],
            ['code' => 0, 'data' => ['settlement_amount' => '91000']],
        );
        $tiktok->shouldNotReceive('getUnsettledTransaction');

        $this->syncOneOrder($order, $tiktok);
        $this->assertSame(90000.0, (float) $order->fresh()->escrow_amount);
        $this->assertSame('settled', $order->fresh()->fee_details['source']);

        $this->syncOneOrder($order, $tiktok);
        $this->assertSame(91000.0, (float) $order->fresh()->escrow_amount);
        $this->assertSame('settled', $order->fresh()->fee_details['source']);
    }

    public function test_an_empty_statement_keeps_the_order_in_escrow_and_replaces_the_old_false_marker(): void
    {
        $emptyStatement = ['total_count' => 0, 'settlement_amount' => '0', 'revenue_amount' => '0'];
        $order = $this->createOrder('DELIVERED', [
            'escrow_amount' => 235584,
            'fee_details' => ['source' => 'settled', 'summary' => $emptyStatement, 'transactions' => []],
        ]);
        $snapshot = app(MarketplaceEscrowSnapshotService::class);
        $this->assertSame(1, $snapshot->forUser($this->user)['order_count']);
        $this->assertSame(235584.0, $snapshot->forUser($this->user)['total']);

        $tiktok = Mockery::mock(TiktokService::class);
        $tiktok->shouldReceive('ensureValidToken')->once();
        $tiktok->shouldReceive('getStatementTransaction')->once()->andReturn(['code' => 0, 'data' => $emptyStatement]);
        $tiktok->shouldReceive('getUnsettledTransaction')->once()->andReturn([
            'code' => 0,
            'data' => ['transactions' => [['order_id' => $order->order_sn, 'est_settlement_amount' => '235584']]],
        ]);

        $this->syncOneOrder($order, $tiktok);

        $this->assertSame('unsettled', $order->fresh()->fee_details['source']);
        $this->assertSame(1, $snapshot->forUser($this->user)['order_count']);
    }

    public function test_an_in_flight_estimate_cannot_replace_a_settlement_saved_by_another_job(): void
    {
        $order = $this->createOrder('DELIVERED');
        $tiktok = Mockery::mock(TiktokService::class);
        $tiktok->shouldReceive('ensureValidToken')->once();
        $tiktok->shouldReceive('getStatementTransaction')->once()->andReturn(['code' => 0, 'data' => []]);
        $tiktok->shouldReceive('getUnsettledTransaction')->once()->andReturnUsing(function () use ($order) {
            $statementApi = Mockery::mock(TiktokService::class);
            $statementApi->shouldReceive('ensureValidToken')->once();
            $statementApi->shouldReceive('getStatementTransaction')->once()->andReturn([
                'code' => 0,
                'data' => ['settlement_amount' => '90000'],
            ]);
            $this->syncOneOrder($order, $statementApi);

            return ['code' => 0, 'data' => ['transactions' => [
                ['order_id' => $order->order_sn, 'est_settlement_amount' => '120000'],
            ]]];
        });

        $this->syncOneOrder($order, $tiktok);

        $this->assertSame('settled', $order->fresh()->fee_details['source']);
        $this->assertSame(90000.0, (float) $order->fresh()->escrow_amount);
        $this->assertSame(90000.0, (float) $order->fresh()->sale_escrow_amount);
        $this->assertSame(0, app(MarketplaceEscrowSnapshotService::class)->forUser($this->user)['order_count']);
    }

    private function createOrder(string $orderSn, array $attributes = []): Order
    {
        return Order::withoutEvents(fn () => Order::create([
            'store_id' => $this->store->id,
            'platform' => 'Tiktokshop',
            'order_sn' => $orderSn,
            'order_status' => 'DELIVERED',
            'order_time' => now(),
            ...$attributes,
        ]));
    }

    private function syncOneOrder(Order $order, TiktokService $tiktok): void
    {
        (new SyncTiktokEscrowJob($order->store_id, $order->order_sn, $order->order_status))->handle(
            $tiktok,
            app(TiktokEscrowAmountResolver::class),
            app(OrderEscrowService::class),
        );
    }
}
