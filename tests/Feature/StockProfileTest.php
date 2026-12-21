<?php

namespace Tests\Feature;

use App\Models\FinancialAccount;
use App\Models\InventoryMovement;
use App\Models\MasterProduct;
use App\Models\MasterProductVariant;
use App\Models\Order;
use App\Models\OrderProduct;
use App\Models\StockProfile;
use App\Models\Store;
use App\Models\User;
use App\Services\AccessControlService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StockProfileTest extends TestCase
{
    use RefreshDatabase;

    public function test_dashboard_keeps_booked_units_in_warehouse_and_allocates_escrow_across_profiles(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 17)->setTime(11, 30));
        $user = User::factory()->create();
        $owned = StockProfile::create(['user_id' => $user->id, 'name' => 'Sportswear', 'kind' => 'production']);
        $dropship = StockProfile::create(['user_id' => $user->id, 'name' => 'Jas', 'kind' => 'dropship']);
        $shirt = $this->variant($user, $owned, 'KAUS', 10, 1);
        $jacket = $this->variant($user, $dropship, 'JAS', 30);
        $this->variant($user, null, 'LAMA', 30);
        $store = Store::create(['user_id' => $user->id, 'platform' => 'Shopee', 'store_name' => 'Toko', 'shopee_shop_id' => 'STORE-1']);
        $order = Order::withoutEvents(fn () => Order::create([
            'store_id' => $store->id, 'platform' => 'Shopee', 'order_sn' => 'ORDER-1',
            'order_status' => 'READY_TO_SHIP', 'order_time' => now(), 'escrow_amount' => 200000,
        ]));
        OrderProduct::withoutEvents(function () use ($order, $shirt, $jacket) {
            foreach ([[$shirt, 100000], [$jacket, 150000]] as [$variant, $price]) {
                OrderProduct::create(['order_id' => $order->id, 'product_id' => $variant->id, 'product_name' => $variant->sku,
                    'sku' => $variant->sku, 'price' => $price, 'quantity_purchased' => 1]);
            }
        });
        InventoryMovement::create(['user_id' => $user->id, 'master_product_variant_id' => $shirt->id,
            'stock_profile_id' => $owned->id, 'type' => 'order_allocated', 'on_hand_delta' => 0, 'on_order_delta' => 1,
            'reserved_delta' => 0, 'on_hand_after' => 10, 'on_order_after' => 1, 'reserved_after' => 0, 'available_after' => 9,
            'reference_type' => $order->getMorphClass(), 'reference_id' => $order->id, 'occurred_at' => now()]);

        $this->actingAs($user)->getJson('/api/master-products/stock-dashboard?period=3d')
            ->assertOk()->assertJsonCount(3, 'points')
            ->assertJsonPath('current.warehouse_value', 600000)
            ->assertJsonPath('current.available_value', 540000)
            ->assertJsonPath('current.escrow_total', 200000)
            ->assertJsonPath('current.projected_value', 740000);
        $this->getJson('/api/master-products/stock-dashboard?profile_id='.$owned->id)
            ->assertOk()->assertJsonPath('current.escrow_total', 80000)->assertJsonPath('current.projected_value', 620000);
        $shirt->update(['on_order' => 0]);
        $this->getJson('/api/master-products/stock-dashboard?profile_id='.$owned->id)
            ->assertOk()->assertJsonPath('current.available_units', 9)->assertJsonPath('current.projected_value', 620000);
        $this->getJson('/api/master-products/stock-dashboard?profile_id='.$dropship->id)
            ->assertOk()->assertJsonPath('current.warehouse_value', 0)->assertJsonPath('current.escrow_total', 120000);
        $this->getJson('/api/master-products/stock-dashboard/orders/'.$shirt->id)
            ->assertOk()->assertJsonPath('data.0.order_sn', 'ORDER-1')->assertJsonPath('data.0.quantity', 1);

        FinancialAccount::create(['user_id' => $user->id, 'name' => 'Escrow', 'category' => 'cash', 'subtype' => 'marketplace',
            'source_type' => 'marketplace_escrow', 'is_active' => true, 'balance' => 200000, 'synced_at' => now()]);
        FinancialAccount::create(['user_id' => $user->id, 'name' => 'Bank', 'category' => 'cash', 'subtype' => 'bank',
            'is_active' => true, 'balance' => 300000]);
        FinancialAccount::create(['user_id' => $user->id, 'name' => 'Aset usaha', 'category' => 'asset', 'subtype' => 'equipment',
            'is_active' => true, 'balance' => 100000]);
        $this->getJson('/api/cashflow')->assertOk()
            ->assertJsonPath('data.summary.cash_position', 500000)
            ->assertJsonPath('data.summary.estimated_marketplace_escrow', 200000)
            ->assertJsonPath('data.summary.inventory_included', true)
            ->assertJsonPath('data.summary.assets', 700000)
            ->assertJsonPath('data.summary.net_worth', 1200000);

        $this->putJson('/api/cashflow/inventory-inclusion', ['included' => false])->assertNoContent();
        $this->getJson('/api/cashflow')->assertOk()
            ->assertJsonPath('data.summary.cash_position', 500000)
            ->assertJsonPath('data.summary.inventory_value', 600000)
            ->assertJsonPath('data.summary.inventory_included', false)
            ->assertJsonPath('data.summary.assets', 100000)
            ->assertJsonPath('data.summary.net_worth', 600000);

        $this->putJson('/api/cashflow/inventory-inclusion', ['included' => true])->assertNoContent();
        $this->getJson('/api/cashflow')->assertOk()
            ->assertJsonPath('data.summary.inventory_included', true)
            ->assertJsonPath('data.summary.assets', 700000);
    }

    public function test_snapshots_preserve_previous_hpp_and_movements_keep_their_profile(): void
    {
        $this->travelTo(now()->setDate(2026, 12, 16)->setTime(11, 30));
        $user = User::factory()->create();
        $profile = StockProfile::create(['user_id' => $user->id, 'name' => 'Sportswear', 'kind' => 'production']);
        $variant = $this->variant($user, $profile, 'KAUS', 10);
        $path = '/api/master-products/'.$variant->master_product_id.'/variants/'.$variant->id.'/inventory/adjustments';
        $this->actingAs($user)->postJson($path, ['action' => 'production_in', 'quantity' => 2])->assertOk();
        $this->assertDatabaseHas('inventory_movements', ['type' => 'production_in', 'stock_profile_id' => $profile->id, 'on_hand_delta' => 2]);
        $this->artisan('stock:snapshot', ['--user_id' => $user->id])->assertSuccessful();

        $this->travel(1)->day();
        $variant->update(['hpp' => 80000]);
        $this->putJson('/api/master-products/stock-profiles/assign', ['variant_ids' => [$variant->id], 'stock_profile_id' => null])->assertOk();
        $this->getJson('/api/master-products/stock-dashboard?period=3d&profile_id='.$profile->id)
            ->assertOk()->assertJsonPath('points.0.metrics', null)
            ->assertJsonPath('points.1.metrics.warehouse_value', 720000)
            ->assertJsonPath('points.1.units_in', 2)
            ->assertJsonPath('current.warehouse_value', 0)
            ->assertJsonPath('movements.data.0.type', 'production_in');

        foreach (['1w' => 7, '2w' => 14, '1m' => 30, '3m' => 91] as $period => $length) {
            $this->getJson('/api/master-products/stock-dashboard?period='.$period)->assertOk()->assertJsonCount($length, 'points');
        }
        $this->assertSame(1, InventoryMovement::count());
    }

    public function test_bulk_assignment_is_owner_scoped_and_blocks_dropship_with_allocated_orders(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $foreign = $this->variant($other, null, 'OTHER', 0);
        $allocated = $this->variant($user, null, 'LOCAL', 10, 2);
        $profileId = $this->actingAs($user)->postJson('/api/master-products/stock-profiles', ['name' => 'Supplier', 'kind' => 'dropship'])
            ->assertCreated()->json('id');
        $url = '/api/master-products/stock-profiles/assign';
        $this->putJson($url, ['stock_profile_id' => $profileId, 'variant_ids' => [$foreign->id, $allocated->id]])->assertNotFound();
        $this->putJson($url, ['stock_profile_id' => $profileId, 'variant_ids' => [$allocated->id]])->assertUnprocessable();
        $this->assertNull($allocated->fresh()->stock_profile_id);
    }

    public function test_owner_can_save_stock_permissions_and_multiple_profile_scopes(): void
    {
        $user = User::factory()->create();
        $payload = [
            'name' => 'Operator Stok', 'layout' => 'custom', 'is_active' => true,
            'permissions' => ['stock.profiles.assign'], 'stock_scope' => ['profile_ids' => null],
        ];

        $this->actingAs($user)->getJson('/api/access-profiles')->assertOk()->assertJsonCount(0, 'stock_profiles');
        $id = $this->postJson('/api/access-profiles', $payload)->assertCreated()
            ->assertJsonPath('profile.stock_scope.profile_ids', null)
            ->assertJsonPath('profile.permissions', ['stock.profiles.assign', 'stock.skus.view'])->json('profile.id');

        $first = StockProfile::create(['user_id' => $user->id, 'name' => 'Sportswear', 'kind' => 'production']);
        $second = StockProfile::create(['user_id' => $user->id, 'name' => 'Kemeja', 'kind' => 'owned']);
        $foreign = StockProfile::create(['user_id' => User::factory()->create()->id, 'name' => 'Jas', 'kind' => 'dropship']);

        $payload['stock_scope']['profile_ids'] = [$first->id, $second->id, 0];
        $this->putJson('/api/access-profiles/'.$id, $payload)->assertOk()
            ->assertJsonPath('profile.stock_scope.profile_ids', [$first->id, $second->id, 0]);
        $payload['stock_scope']['profile_ids'] = [$first->id, $foreign->id];
        $this->putJson('/api/access-profiles/'.$id, $payload)->assertUnprocessable()->assertJsonValidationErrors('stock_scope.profile_ids');
    }

    public function test_stock_views_and_classification_enforce_profile_scope(): void
    {
        $user = User::factory()->create();
        $first = StockProfile::create(['user_id' => $user->id, 'name' => 'Sportswear', 'kind' => 'production']);
        $second = StockProfile::create(['user_id' => $user->id, 'name' => 'Kemeja', 'kind' => 'owned']);
        $blocked = StockProfile::create(['user_id' => $user->id, 'name' => 'Jas', 'kind' => 'owned']);
        $visible = $this->variant($user, $first, 'KAUS', 10);
        $this->variant($user, $second, 'KEMEJA', 20);
        $hidden = $this->variant($user, $blocked, 'JAS', 50);
        $operator = $user->accessProfiles()->create([
            'name' => 'Operator', 'layout' => 'custom', 'is_active' => true,
            'permissions' => ['stock.dashboard.view'], 'stock_scope' => ['profile_ids' => [$first->id, $second->id]],
        ]);
        $this->actingAs($user)->withSession([AccessControlService::SESSION_KEY => $operator->id]);

        $this->getJson('/api/master-products/inventory')->assertForbidden();
        $this->getJson('/api/master-products/inventory/filters')->assertForbidden();
        $this->getJson('/api/master-products/stock-dashboard/orders/'.$visible->id)->assertForbidden();
        $this->getJson('/api/master-products/stock-dashboard')->assertOk()
            ->assertJsonPath('current.physical_units', 30)->assertJsonPath('current.warehouse_value', null)->assertJsonPath('movements', null);
        $this->getJson('/api/master-products/stock-dashboard?profile_id='.$blocked->id)->assertForbidden();
        $this->getJson('/api/master-products/stock-dashboard?view=movements')->assertForbidden();
        $this->getJson('/api/master-products/stock-profiles')->assertOk()->assertJsonCount(2, 'profiles')->assertJsonPath('unclassified', null);

        $operator->update(['permissions' => ['stock.skus.view']]);
        $this->getJson('/api/master-products/stock-dashboard')->assertForbidden();
        $this->getJson('/api/master-products/inventory')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('summary.total_available', 30);
        $this->getJson('/api/master-products/inventory/filters')->assertOk();
        $this->getJson('/api/master-products/inventory?stock_profile_id='.$blocked->id)->assertForbidden();
        $this->getJson('/api/master-products/'.$hidden->master_product_id.'/variants/'.$hidden->id.'/inventory')->assertForbidden();

        $assign = '/api/master-products/stock-profiles/assign';
        $this->putJson($assign, ['stock_profile_id' => $second->id, 'variant_ids' => [$visible->id]])->assertForbidden();
        $operator->update(['permissions' => ['stock.skus.view', 'stock.profiles.assign']]);
        $this->putJson($assign, ['stock_profile_id' => $blocked->id, 'variant_ids' => [$visible->id]])->assertForbidden();
        $this->putJson($assign, ['stock_profile_id' => $second->id, 'variant_ids' => [$visible->id, $hidden->id]])->assertForbidden();
        $this->assertEquals($first->id, $visible->fresh()->stock_profile_id);
        $this->putJson($assign, ['stock_profile_id' => $second->id, 'variant_ids' => [$visible->id]])->assertOk();
        $this->assertEquals($second->id, $visible->fresh()->stock_profile_id);

        $operator->update(['permissions' => ['stock.movements.view']]);
        $this->getJson('/api/master-products/inventory')->assertForbidden();
        $this->getJson('/api/master-products/stock-dashboard')->assertForbidden();
        $this->getJson('/api/master-products/stock-dashboard?view=movements')->assertOk()->assertJsonPath('current', null)->assertJsonPath('points.0.metrics', null);

        $operator->update(['permissions' => ['stock.profiles.view', 'stock.profiles.manage']]);
        $this->postJson('/api/master-products/stock-profiles', ['name' => 'Baru', 'kind' => 'owned'])->assertForbidden();
        $this->putJson('/api/master-products/stock-profiles/'.$blocked->id, ['name' => 'Dilarang'])->assertForbidden();
        $this->putJson('/api/master-products/stock-profiles/'.$second->id, ['name' => 'Kemeja Baru'])->assertOk();
    }

    private function variant(User $user, ?StockProfile $profile, string $sku, int $stock, int $ordered = 0): MasterProductVariant
    {
        $product = MasterProduct::create(['user_id' => $user->id, 'name' => $sku, 'status' => 'active', 'source' => 'manual']);
        $variant = $product->variants()->make(['user_id' => $user->id, 'sku' => $sku, 'hpp' => 60000, 'on_hand' => $stock, 'on_order' => $ordered]);
        $variant->stockProfile()->associate($profile);
        $variant->save();

        return $variant;
    }
}
