<?php

namespace App\Services;

use App\Models\AccessProfile;
use App\Models\Store;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class PlanAccess
{
    private const MENUS = [
        '/stock-management' => 'stock_management',
        '/team-access' => 'operators',
        '/profit-tracker' => 'profit_tracker',
        '/payable' => 'supplier',
        '/balance-sheet' => 'balance_sheet',
        '/cashflow' => 'cashflow',
    ];

    private array $accounts = [];
    private array $storeIds = [];

    public function __construct(private readonly SubscriptionService $subscriptions) {}

    public function account(User $owner): array
    {
        if (isset($this->accounts[$owner->id])) {
            return $this->accounts[$owner->id];
        }

        $current = $this->subscriptions->current($owner->id);
        $status = $current['plan'] === 'free' || $current['complimentary']
            ? ['overdue' => false]
            : $this->subscriptions->paymentStatus($this->subscriptions->paymentHistory($owner));
        $effective = $status['overdue'] && ! $current['complimentary'] ? 'free' : $current['plan'];
        $plan = $this->subscriptions->plans()->firstWhere('code', $effective);
        $features = json_decode($plan->features, true, flags: JSON_THROW_ON_ERROR);

        return $this->accounts[$owner->id] = [
            'plan' => $plan->code,
            'name' => $plan->name,
            'features' => $features,
            'restricted_routes' => array_keys(array_diff(self::MENUS, $features)),
            'store_limit' => (int) $plan->store_limit,
            'store_selection_locked' => (bool) $owner->store_selection_locked_at,
            'operator_limit' => (int) $plan->operator_limit,
            'order_limit' => (int) $plan->order_limit,
            'boost_days' => $plan->boost_days,
            'boost_count' => $plan->boost_count,
            'overdue' => $status['overdue'],
            'simulation' => config('subscriptions.simulate_access'),
        ];
    }

    public function allows(User $owner, string $feature): bool
    {
        return config('subscriptions.simulate_access') || in_array($feature, $this->account($owner)['features'], true);
    }

    public function allowsPermission(User $owner, string $permission): bool
    {
        $feature = match ($permission) {
            'products.hpp.view', 'products.hpp.edit' => 'hpp',
            'products.supplier.manage', 'finance.payable.manage' => 'supplier',
            'products.stock.manage', 'stock.view', 'stock.dashboard.view', 'stock.movements.view', 'stock.skus.view' => 'stock_management',
            'stock.profiles.view', 'stock.profiles.manage', 'stock.profiles.assign' => 'stock_profiles',
            'finance.profit.view', 'orders.finance.view' => 'profit_tracker',
            'finance.cashflow.manage', 'orders.manual.manage' => 'cashflow',
            default => null,
        };

        return ! $feature || $this->allows($owner, $feature);
    }

    public function refresh(User $owner): void
    {
        unset($this->accounts[$owner->id], $this->storeIds[$owner->id]);
    }

    public function activeStoreIds(User $owner): array
    {
        if (isset($this->storeIds[$owner->id])) {
            return $this->storeIds[$owner->id];
        }

        $query = $owner->stores()->orderByDesc('plan_preferred')
            ->orderByRaw("CASE WHEN shop_expired_at > ? AND refresh_token IS NOT NULL AND refresh_token <> '' THEN 0 ELSE 1 END", [now()])
            ->orderBy('id');
        if (! config('subscriptions.simulate_access')) {
            $query->limit($this->account($owner)['store_limit']);
        }

        return $this->storeIds[$owner->id] = $query->pluck('id')->all();
    }

    public function visibleStores(User $owner): \Illuminate\Database\Eloquent\Relations\HasMany
    {
        $stores = $owner->stores();
        if ($owner->store_selection_locked_at) {
            $stores->whereIn('id', $this->activeStoreIds($owner));
        }

        return $stores;
    }

    public function storeAllowed(Store $store): bool
    {
        return $store->platform === 'Manual' || ($store->user && in_array($store->id, $this->activeStoreIds($store->user), true));
    }

    public function activeOperatorIds(User $owner): array
    {
        $query = $owner->accessProfiles()->where('is_active', true)->orderBy('id');
        if (! config('subscriptions.simulate_access')) {
            $query->limit($this->account($owner)['operator_limit']);
        }

        return $query->pluck('id')->all();
    }

    public function request(Request $request, ?AccessProfile $profile): void
    {
        $owner = $request->user();
        if ($profile && ! $request->is('api/access/context', 'api/access/switch-owner', 'api/user')
            && ! in_array($profile->id, $this->activeOperatorIds($owner), true)) {
            abort(403, 'Profil operator ini berada di luar batas paket. Kembali ke mode Owner.');
        }

        $features = $this->features($request, $request->path());
        if (! $features) {
            return;
        }
        $plan = $this->account($owner);
        $missing = array_values(array_diff($features, $plan['features']));
        if (! $missing) {
            return;
        }
        if ($plan['simulation']) {
            Log::info('subscription.simulation', ['owner_id' => $owner->id, 'plan' => $plan['plan'], 'reasons' => $missing]);

            return;
        }
        abort(403, 'Fitur ini tidak tersedia pada paket '.$plan['name'].'. Lihat halaman Langganan untuk pilihan paket.');
    }

    public function canAddStore(User $owner): bool
    {
        if ($owner->store_selection_locked_at && $this->account($owner)['store_limit'] === 2) {
            return false;
        }
        return config('subscriptions.simulate_access') || $owner->stores()->count() < $this->account($owner)['store_limit'];
    }

    public function assertOperatorSlot(User $owner): void
    {
        abort_if(! config('subscriptions.simulate_access') && $owner->accessProfiles()->where('is_active', true)->count()
            >= $this->account($owner)['operator_limit'], 403, 'Batas profil operator aktif sudah tercapai.');
    }

    private function features(Request $request, string $path): array
    {
        if ($request->is('api/manual-orders*')) {
            return ['cashflow', 'supplier'];
        }
        if ($request->filled('stock_profile_id') && $request->is('api/master-products/*')) {
            return ['stock_profiles'];
        }
        if ($request->is('api/payable*')) {
            return ['supplier'];
        }
        if ($request->is('api/cashflow*')) {
            return ['cashflow'];
        }
        if ($request->is('api/profit-tracker*', 'api/tiktok-ads*', 'connect/tiktok-ads', 'tiktok-ads/callback')) {
            return ['profit_tracker'];
        }
        if ($request->is('api/master-products/stock-profiles*')) {
            if ($request->isMethod('get')) {
                return ['stock_management'];
            }
            return ['stock_profiles'];
        }
        if ($request->is('api/master-products/stock-dashboard*', 'api/master-products/inventory*', 'api/master-products/*/inventory*')) {
            return ['stock_management'];
        }
        if ($request->is('api/access-profiles*', 'api/access/switch-profile') && ! $request->isMethod('delete')) {
            return $request->filled('stock_scope.profile_ids') ? ['operators', 'stock_profiles'] : ['operators'];
        }
        if ($request->is('api/orders/fulfillment/*')) {
            $ids = $request->input('order_ids');
            return $request->is('api/orders/fulfillment/shipping-label*') || (is_array($ids) && count($ids) > 1) ? ['bulk_shipping'] : [];
        }
        if ($request->is('api/sku-sync*', 'api/master-products/*/push')) {
            return ['stock_sync'];
        }
        if ($request->is('api/products/*/hpp', 'api/variants/*/hpp')
            || ($request->input('field') === 'hpp' && $request->is('api/master-products/*'))) {
            return ['hpp'];
        }
        if ($request->is('api/products/supplier', 'api/master-products/variants/supplier')) {
            return ['supplier'];
        }
        if ($request->is('api/master-products/variants/bulk') && $request->input('field') === 'stock') {
            return ['stock_management'];
        }
        if (! $request->is('api/master-products*')) {
            return [];
        }
        $features = $path === 'api/master-products' && $request->isMethod('post') ? ['manual_products'] : ['master_sku'];
        if ($path === 'api/master-products/components' || $request->boolean('is_bundle') || $request->filled('components')) {
            $features[] = 'bundles';
        }
        if ($request->filled('supplier_id')) {
            $features[] = 'supplier';
        }
        if ((float) $request->input('hpp') > 0) {
            $features[] = 'hpp';
        }
        foreach ((array) $request->input('variants', []) as $variant) {
            if (! is_array($variant)) {
                continue;
            }
            if (! empty($variant['is_bundle'])) {
                $features[] = 'bundles';
            }
            if (! empty($variant['supplier_id'])) {
                $features[] = 'supplier';
            }
            if ((float) ($variant['hpp'] ?? 0) > 0) {
                $features[] = 'hpp';
            }
        }

        return array_unique($features);
    }
}
