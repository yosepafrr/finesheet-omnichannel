<?php

namespace Tests\Feature;

use App\Jobs\RefreshCashflowDailyProfitJob;
use App\Jobs\RefreshMarketplaceEscrowSnapshotJob;
use App\Models\CashflowProfitSnapshot;
use App\Models\FinancialAccount;
use App\Models\Order;
use App\Models\PayableEvent;
use App\Models\PayablePayment;
use App\Models\PayablePeriod;
use App\Models\Store;
use App\Models\Supplier;
use App\Models\User;
use App\Services\MarketplaceEscrowSnapshotService;
use App\Services\CashflowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class CashflowTest extends TestCase
{
    use RefreshDatabase;

    public function test_manual_transaction_updates_the_selected_account_balance(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::create([
            'user_id' => $user->id,
            'name' => 'BCA Operasional',
            'category' => 'cash',
            'subtype' => 'bank',
            'balance' => 100000,
            'is_active' => true,
        ]);

        $response = $this->actingAs($user)->postJson('/api/cashflow/transactions', [
            'financial_account_id' => $account->id,
            'direction' => 'income',
            'category' => 'Modal',
            'description' => 'Tambahan modal',
            'amount' => 50000,
            'occurred_at' => '2026-10-27 10:00:00',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.description', 'Tambahan modal');
        $this->assertSame(150000.0, (float) $account->fresh()->balance);

        $transactionId = $response->json('data.id');
        $this->actingAs($user)->putJson("/api/cashflow/transactions/{$transactionId}", [
            'financial_account_id' => $account->id,
            'direction' => 'expense',
            'category' => 'Operasional',
            'description' => 'Biaya operasional',
            'amount' => 20000,
            'occurred_at' => '2026-10-27 11:00:00',
        ])->assertOk();

        $this->assertSame(80000.0, (float) $account->fresh()->balance);

        $this->actingAs($user)
            ->deleteJson("/api/cashflow/transactions/{$transactionId}")
            ->assertOk();

        $this->assertSame(100000.0, (float) $account->fresh()->balance);
    }

    public function test_summary_includes_supplier_payable_breakdown_and_net_worth(): void
    {
        $user = User::factory()->create();
        FinancialAccount::create([
            'user_id' => $user->id,
            'name' => 'BCA',
            'category' => 'cash',
            'subtype' => 'bank',
            'balance' => 10000000,
            'is_active' => true,
        ]);
        FinancialAccount::create([
            'user_id' => $user->id,
            'name' => 'Emas',
            'category' => 'asset',
            'subtype' => 'investment',
            'balance' => 2000000,
            'is_active' => true,
        ]);

        $supplier = Supplier::create(['user_id' => $user->id, 'name' => 'Supplier A']);
        $period = PayablePeriod::withoutEvents(fn () => PayablePeriod::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'name' => 'Periode berjalan',
            'start_date' => '2026-10-20 00:00:00',
            'end_date' => '2026-11-02 23:59:59',
            'payment_status' => 'PARTIAL',
            'is_closed' => false,
            'is_manual' => false,
        ]));
        PayableEvent::withoutEvents(fn () => PayableEvent::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'payable_period_id' => $period->id,
            'platform' => 'Shopee',
            'source_id' => 'ORDER-1',
            'source_type' => 'CREATE_ORDER',
            'event_date' => '2026-10-25 10:00:00',
            'amount' => 5000000,
        ]));
        PayablePayment::withoutEvents(fn () => PayablePayment::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'payable_period_id' => $period->id,
            'payment_date' => '2026-10-26 10:00:00',
            'amount' => 2000000,
            'payment_method' => 'Transfer',
        ]));

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-20&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('data.summary.cash_position', 10000000)
            ->assertJsonPath('data.summary.assets', 2000000)
            ->assertJsonPath('data.summary.supplier_payable', 3000000)
            ->assertJsonPath('data.summary.total_debt', 3000000)
            ->assertJsonPath('data.summary.net_worth', 9000000)
            ->assertJsonPath('data.supplier_payables.0.supplier_name', 'Supplier A')
            ->assertJsonPath('data.supplier_payables.0.amount', 3000000)
            ->assertJsonPath('data.supplier_payables.0.source', 'supplier_transactions');
    }

    public function test_paid_supplier_period_is_not_counted_as_current_debt(): void
    {
        $user = User::factory()->create();
        $supplier = Supplier::create(['user_id' => $user->id, 'name' => 'Supplier Lunas']);
        $period = PayablePeriod::withoutEvents(fn () => PayablePeriod::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'name' => 'Periode lunas',
            'start_date' => '2026-10-01 00:00:00',
            'end_date' => '2026-10-31 23:59:59',
            'payment_status' => 'PAID',
            'is_closed' => true,
            'is_manual' => false,
        ]));
        PayableEvent::withoutEvents(fn () => PayableEvent::create([
            'user_id' => $user->id,
            'supplier_id' => $supplier->id,
            'payable_period_id' => $period->id,
            'platform' => 'Shopee',
            'source_id' => 'PAID-ORDER-1',
            'source_type' => 'CREATE_ORDER',
            'event_date' => '2026-10-15 10:00:00',
            'amount' => 1500000,
        ]));

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-01&end_date=2026-10-31')
            ->assertOk()
            ->assertJsonPath('data.summary.supplier_payable', 0)
            ->assertJsonPath('data.summary.total_debt', 0)
            ->assertJsonCount(0, 'data.supplier_payables');
    }

    public function test_quick_balance_edit_preserves_the_other_account_fields(): void
    {
        $user = User::factory()->create();
        $account = FinancialAccount::create([
            'user_id' => $user->id,
            'name' => 'BCA Operasional',
            'category' => 'cash',
            'subtype' => 'bank',
            'balance' => 100000,
            'notes' => 'Rekening operasional',
            'is_active' => true,
        ]);
        $url = "/api/cashflow/accounts/{$account->id}";

        $this->actingAs($user)->patchJson($url, ['balance' => '-1'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('balance');

        $this->patchJson($url, ['balance' => '200000.25', 'name' => 'Nama lama', 'notes' => null])
            ->assertOk()
            ->assertJsonPath('data.balance', '200000.25')
            ->assertJsonPath('data.name', 'BCA Operasional')
            ->assertJsonPath('data.notes', 'Rekening operasional');
    }

    public function test_user_cannot_update_another_users_financial_account(): void
    {
        $owner = User::factory()->create();
        $otherUser = User::factory()->create();
        $account = FinancialAccount::create([
            'user_id' => $owner->id,
            'name' => 'Private Account',
            'category' => 'cash',
            'subtype' => 'bank',
            'balance' => 100000,
            'is_active' => true,
        ]);

        $this->actingAs($otherUser)->putJson("/api/cashflow/accounts/{$account->id}", [
            'name' => 'Taken Over',
            'category' => 'cash',
            'subtype' => 'bank',
            'balance' => 1,
        ])->assertNotFound();

        $this->assertSame('Private Account', $account->fresh()->name);
    }

    public function test_marketplace_escrow_integration_only_counts_active_order_escrow_and_can_be_removed(): void
    {
        Queue::fake();
        $user = User::factory()->create();
        $shopee = Store::create([
            'user_id' => $user->id,
            'platform' => 'Shopee',
            'store_name' => 'Shopee Utama',
            'shopee_shop_id' => 'ESCROW-SHOPEE',
        ]);
        $tiktok = Store::create([
            'user_id' => $user->id,
            'platform' => 'Tiktokshop',
            'store_name' => 'TikTok Utama',
            'shopee_shop_id' => 'ESCROW-TIKTOK-COMPAT',
            'platform_shop_id' => 'ESCROW-TIKTOK',
        ]);

        $this->createEscrowOrder($shopee, 'ACTIVE-SHOPEE', 'READY_TO_SHIP', 100000);
        $this->createEscrowOrder($tiktok, 'ACTIVE-TIKTOK', 'IN_TRANSIT', 200000);
        $snapshotOrder = $this->createEscrowOrder($shopee, 'ACTIVE-SNAPSHOT', 'SHIPPED', 0);
        $snapshotOrder->update(['sale_escrow_amount' => 50000]);
        $this->createEscrowOrder($shopee, 'SELLER-BALANCE', 'COMPLETED', 500000);
        $this->createEscrowOrder($tiktok, 'CANCELLED', 'CANCELLED', 700000);

        $created = $this->actingAs($user)
            ->postJson('/api/cashflow/integrations/marketplace-escrow')
            ->assertAccepted()
            ->assertJsonPath('data.source_type', 'marketplace_escrow')
            ->assertJsonPath('data.balance', '0.00')
            ->assertJsonPath('data.integration_details.sync_status', 'queued');

        $accountId = $created->json('data.id');
        Queue::assertPushed(RefreshMarketplaceEscrowSnapshotJob::class, fn ($job) => (
            $job->userId === $user->id && $job->accountId === $accountId
        ));
        (new RefreshMarketplaceEscrowSnapshotJob($user->id, $accountId))
            ->handle(app(MarketplaceEscrowSnapshotService::class));

        $this->actingAs($user)
            ->postJson('/api/cashflow/integrations/marketplace-escrow')
            ->assertAccepted();

        $this->assertSame(1, FinancialAccount::where('user_id', $user->id)
            ->where('source_type', 'marketplace_escrow')
            ->count());

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-20&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('data.summary.cash_position', 350000)
            ->assertJsonPath('data.accounts.0.balance', '350000.00')
            ->assertJsonPath('data.accounts.0.integration_details.excludes_seller_balance', true)
            ->assertJsonCount(2, 'data.accounts.0.integration_details.stores');

        $this->actingAs($user)
            ->deleteJson("/api/cashflow/accounts/{$accountId}")
            ->assertOk();

        $this->assertDatabaseMissing('financial_accounts', ['id' => $accountId]);
    }

    public function test_marketplace_escrow_uses_its_recent_snapshot_until_a_refresh_is_requested(): void
    {
        Queue::fake();
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => 'Shopee',
            'store_name' => 'Shopee Snapshot',
            'shopee_shop_id' => 'ESCROW-SNAPSHOT',
        ]);
        $order = $this->createEscrowOrder($store, 'SNAPSHOT-ORDER', 'READY_TO_SHIP', 125000);

        $created = $this->actingAs($user)
            ->postJson('/api/cashflow/integrations/marketplace-escrow')
            ->assertAccepted()
            ->assertJsonPath('data.integration_details.sync_status', 'queued');
        $accountId = $created->json('data.id');
        (new RefreshMarketplaceEscrowSnapshotJob($user->id, $accountId))
            ->handle(app(MarketplaceEscrowSnapshotService::class));

        $order->update(['escrow_amount' => 175000]);

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-20&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('data.accounts.0.balance', '125000.00');

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-20&end_date=2026-10-27&refresh_integrations=1')
            ->assertOk()
            ->assertJsonPath('data.accounts.0.balance', '125000.00')
            ->assertJsonPath('data.accounts.0.integration_details.sync_status', 'queued');

        (new RefreshMarketplaceEscrowSnapshotJob($user->id, $accountId))
            ->handle(app(MarketplaceEscrowSnapshotService::class));

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-20&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('data.accounts.0.balance', '175000.00')
            ->assertJsonPath('data.accounts.0.integration_details.stores.0.amount', 175000);
    }

    public function test_cashflow_keeps_the_last_escrow_snapshot_while_background_refresh_is_queued(): void
    {
        Queue::fake();
        $user = User::factory()->create();
        FinancialAccount::create([
            'user_id' => $user->id,
            'name' => 'Escrow Marketplace',
            'category' => 'cash',
            'subtype' => 'marketplace',
            'source_type' => 'marketplace_escrow',
            'balance' => 225000,
            'synced_at' => now()->subMinutes(10),
            'integration_details' => [
                'excludes_seller_balance' => true,
                'stores' => [],
            ],
            'is_active' => true,
        ]);

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-20&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('data.summary.cash_position', 225000)
            ->assertJsonPath('data.accounts.0.balance', '225000.00')
            ->assertJsonPath('data.accounts.0.integration_details.sync_status', 'queued');

        Queue::assertPushed(RefreshMarketplaceEscrowSnapshotJob::class);
    }

    public function test_profit_history_is_prepared_in_daily_background_snapshots(): void
    {
        Queue::fake();
        $user = User::factory()->create();
        $store = Store::create([
            'user_id' => $user->id,
            'platform' => 'Shopee',
            'store_name' => 'Shopee Profit',
            'shopee_shop_id' => 'CASHFLOW-PROFIT',
        ]);
        $order = $this->createEscrowOrder($store, 'CASHFLOW-PROFIT-ORDER', 'COMPLETED', 90000);

        $this->actingAs($user)
            ->getJson('/api/cashflow?start_date=2026-10-27&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonCount(0, 'data.transactions');

        $this->actingAs($user)
            ->getJson('/api/cashflow/profit?start_date=2026-10-27&end_date=2026-10-27')
            ->assertStatus(202)
            ->assertJsonPath('status', 'processing')
            ->assertJsonPath('data.ready_days', 0)
            ->assertJsonPath('data.pending_dates.0', '2026-10-27');

        Queue::assertPushed(RefreshCashflowDailyProfitJob::class, fn ($job) => $job->userId === $user->id
            && $job->date === '2026-10-27');

        (new RefreshCashflowDailyProfitJob($user->id, '2026-10-27'))
            ->handle(app(CashflowService::class));

        $this->assertTrue(CashflowProfitSnapshot::query()
            ->where('user_id', $user->id)
            ->whereDate('snapshot_date', '2026-10-27')
            ->exists());

        $this->actingAs($user)
            ->getJson('/api/cashflow/profit?start_date=2026-10-27&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('status', 'ready')
            ->assertJsonPath('data.transactions.0.source', 'daily_profit')
            ->assertJsonPath('data.transactions.0.amount', 90000);

        Cache::forget(RefreshCashflowDailyProfitJob::statusKey($user->id, '2026-10-27'));
        Queue::fake();

        $this->actingAs($user)
            ->getJson('/api/cashflow/profit?start_date=2026-10-27&end_date=2026-10-27')
            ->assertOk()
            ->assertJsonPath('status', 'ready')
            ->assertJsonPath('data.transactions.0.amount', 90000);
        Queue::assertNothingPushed();

        $order->update(['escrow_amount' => 95000]);
        $this->assertFalse(CashflowProfitSnapshot::query()
            ->where('user_id', $user->id)
            ->whereDate('snapshot_date', '2026-10-27')
            ->exists());

        $this->actingAs($user)
            ->getJson('/api/cashflow/profit?start_date=2026-10-27&end_date=2026-10-27')
            ->assertStatus(202)
            ->assertJsonPath('status', 'processing');
        Queue::assertPushed(RefreshCashflowDailyProfitJob::class);

        $this->actingAs($user)
            ->getJson('/api/cashflow/profit?start_date=2026-10-27&end_date=2026-10-29')
            ->assertStatus(202)
            ->assertJsonPath('data.total_days', 3);

        $this->actingAs($user)
            ->getJson('/api/cashflow/profit?start_date=2026-07-01&end_date=2026-10-01')
            ->assertUnprocessable();

        foreach (['2026-10-27', '2026-10-28', '2026-10-29'] as $date) {
            Cache::forget(RefreshCashflowDailyProfitJob::statusKey($user->id, $date));
            Cache::forget(RefreshCashflowDailyProfitJob::resultKey($user->id, $date));
        }
    }

    private function createEscrowOrder(Store $store, string $orderSn, string $status, int $escrow): Order
    {
        return Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id,
            'platform' => $store->platform,
            'order_sn' => $orderSn,
            'order_status' => $status,
            'order_time' => '2026-10-27 10:00:00',
            'escrow_amount' => $escrow,
        ]));
    }
}
