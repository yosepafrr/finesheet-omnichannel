<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\InventoryMovement;
use App\Models\MasterProductVariant;
use App\Models\Order;
use App\Models\StockProfile;
use App\Services\AccessControlService;
use App\Services\OrderEscrowService;
use App\Services\StockProfileDashboard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StockProfileController extends Controller
{
    public function index(Request $request, AccessControlService $access)
    {
        $allowedIds = $access->stockProfileIds($request);
        $userId = $request->user()->id;
        $canViewProfiles = $access->allows($request, 'stock.profiles.view');
        if (! app(\App\Services\PlanAccess::class)->allows($request->user(), 'stock_profiles')) {
            return response()->json(['profiles' => [], 'include_unclassified' => false, 'unclassified' => null]);
        }
        $includeUnclassified = $allowedIds === null || in_array(0, $allowedIds, true);

        return response()->json([
            'profiles' => StockProfile::where('user_id', $userId)
                ->when($allowedIds !== null, fn ($query) => $query->whereIn('id', $allowedIds))
                ->when($canViewProfiles, fn ($query) => $query->withCount('variants'))
                ->orderBy('name')->get(),
            'include_unclassified' => $includeUnclassified,
            'unclassified' => $canViewProfiles && $includeUnclassified
                ? MasterProductVariant::where('user_id', $userId)->whereNull('stock_profile_id')->count()
                : null,
        ]);
    }

    public function store(Request $request, AccessControlService $access)
    {
        abort_unless($access->stockProfileIds($request) === null, 403, 'Pembuatan profil stok memerlukan cakupan Semua produk.');
        $data = $this->validateProfile($request);

        return response()->json(StockProfile::create([...$data, 'user_id' => $request->user()->id]), 201);
    }

    public function update(Request $request, int $profileId, AccessControlService $access)
    {
        $access->assertStockProfileAllowed($access->stockProfileIds($request), $profileId);
        $profile = StockProfile::where('user_id', $request->user()->id)->findOrFail($profileId);
        $profile->update($this->validateProfile($request, $profile));

        return response()->json($profile);
    }

    private function validateProfile(Request $request, ?StockProfile $profile = null): array
    {
        $name = Rule::unique('stock_profiles')->where('user_id', $request->user()->id);
        $request->merge(['name' => trim((string) $request->input('name'))]);

        return $request->validate([
            'name' => ['required', 'string', 'max:100', $profile ? $name->ignore($profile->id) : $name],
            'kind' => $profile ? ['prohibited'] : ['required', Rule::in(StockProfile::KINDS)],
        ]);
    }

    public function assign(Request $request, AccessControlService $access)
    {
        $data = $request->validate([
            'stock_profile_id' => ['present', 'nullable', 'integer'],
            'variant_ids' => ['required', 'array', 'max:100'],
            'variant_ids.*' => ['required', 'integer', 'distinct', 'min:1'],
        ]);
        $userId = $request->user()->id;
        $allowedIds = $access->stockProfileIds($request);
        $access->assertStockProfileAllowed($allowedIds, $data['stock_profile_id'] === null ? null : (int) $data['stock_profile_id']);
        $profile = isset($data['stock_profile_id'])
            ? StockProfile::where('user_id', $userId)->findOrFail($data['stock_profile_id']) : null;

        DB::transaction(function () use ($data, $userId, $profile, $access, $allowedIds) {
            $query = MasterProductVariant::where('user_id', $userId)->whereIn('id', $data['variant_ids']);
            $variants = (clone $query)->orderBy('id')->lockForUpdate()->get();
            abort_unless($variants->count() === count($data['variant_ids']), 404);
            foreach ($variants as $variant) {
                $access->assertStockProfileAllowed($allowedIds, $variant->stock_profile_id);
            }

            if ($profile?->kind === 'dropship' && $variants->contains(fn ($variant) => $variant->on_order > 0)) {
                throw ValidationException::withMessages(['variant_ids' => 'Selesaikan pesanan yang masih mencadangkan stok sebelum pindah ke Dropship.']);
            }

            $query->update(['stock_profile_id' => $profile?->id]);
        });

        return response()->json(['message' => 'Profil stok SKU diperbarui.']);
    }

    public function dashboard(Request $request, AccessControlService $access, StockProfileDashboard $dashboard)
    {
        $data = $request->validate([
            'period' => ['nullable', Rule::in(['3d', '1w', '2w', '1m', '3m'])],
            'profile_id' => ['nullable', 'integer', 'min:0'],
            'view' => ['nullable', Rule::in(['summary', 'movements'])],
        ]);
        $user = $request->user();
        $isSummary = ($data['view'] ?? 'summary') === 'summary';
        $includeMovements = ! $isSummary || $access->allows($request, 'stock.movements.view');
        $allowedIds = $access->stockProfileIds($request);
        $profileId = isset($data['profile_id']) ? (int) $data['profile_id'] : null;
        if ($profileId !== null) {
            $access->assertStockProfileAllowed($allowedIds, $profileId);
        }
        if ($profileId > 0) {
            StockProfile::where('user_id', $user->id)->findOrFail($profileId);
        }
        $canViewCost = $access->allows($request, 'products.hpp.view');
        $canViewEscrow = $access->allows($request, 'finance.cashflow.manage');
        $today = now(config('app.timezone'))->startOfDay();
        $start = match ($data['period'] ?? '1w') {
            '3d' => $today->copy()->subDays(2),
            '2w' => $today->copy()->subDays(13),
            '1m' => $today->copy()->subMonthNoOverflow()->addDay(),
            '3m' => $today->copy()->subMonthsNoOverflow(3)->addDay(),
            default => $today->copy()->subDays(6),
        };
        $mask = function (array $metrics) use ($canViewCost, $canViewEscrow) {
            $metrics['escrow_total'] = $canViewEscrow ? round($metrics['escrow_needs_shipping'] + $metrics['escrow_shipped'], 2) : null;
            $metrics['projected_value'] = $canViewCost && $canViewEscrow ? round($metrics['available_value'] + $metrics['escrow_total'], 2) : null;
            if (! $canViewCost) {
                $metrics['warehouse_value'] = $metrics['available_value'] = $metrics['unpriced_skus'] = null;
            }
            if (! $canViewEscrow) {
                $metrics['escrow_needs_shipping'] = $metrics['escrow_shipped'] = null;
            }

            return $metrics;
        };
        $current = $isSummary
            ? $mask($this->scopedMetrics($dashboard->metrics($user, $canViewEscrow), $profileId, $allowedIds) ?? StockProfileDashboard::EMPTY_METRICS)
            : null;
        $snapshots = $isSummary
            ? DB::table('stock_daily_snapshots')->where('user_id', $user->id)
                ->whereBetween('snapshot_date', [$start->toDateString(), $today->toDateString()])->pluck('metrics', 'snapshot_date')
            : collect();
        $movements = InventoryMovement::where('user_id', $user->id)
            ->whereBetween('occurred_at', [$start, $today->copy()->endOfDay()])
            ->when($profileId === 0, fn ($query) => $query->whereNull('stock_profile_id'))
            ->when($profileId > 0, fn ($query) => $query->where('stock_profile_id', $profileId));
        $access->scopeStock($movements, $allowedIds);
        $flow = (clone $movements)->toBase()->selectRaw('DATE(occurred_at) AS day')
            ->selectRaw('SUM(CASE WHEN on_hand_delta > 0 THEN on_hand_delta ELSE 0 END) AS units_in')
            ->selectRaw('SUM(CASE WHEN on_hand_delta < 0 THEN -on_hand_delta ELSE 0 END) AS units_out')
            ->groupByRaw('DATE(occurred_at)')->get()->keyBy('day');
        $points = [];
        for ($date = $start->copy(); $date->lte($today); $date->addDay()) {
            $day = $date->toDateString();
            $snapshot = $this->scopedMetrics(json_decode($snapshots->get($day) ?? '[]', true) ?? [], $profileId, $allowedIds);
            $points[] = [
                'date' => $day,
                'units_in' => (int) ($flow->get($day)?->units_in ?? 0),
                'units_out' => (int) ($flow->get($day)?->units_out ?? 0),
                'metrics' => $date->isSameDay($today) ? $current : ($snapshot !== null ? $mask($snapshot) : null),
            ];
        }

        $recent = $includeMovements ? $movements->with(['variant.masterProduct'])->latest('occurred_at')->latest('id')->paginate(25) : null;

        return response()->json([
            'from' => $start->toDateString(),
            'to' => $today->toDateString(),
            'current' => $current,
            'points' => $points,
            'movements' => $recent?->through(fn (InventoryMovement $movement) => [
                'id' => $movement->id,
                'sku' => $movement->variant?->sku,
                'product' => $movement->variant?->masterProduct?->name,
                'type' => $movement->type,
                'on_hand_delta' => $movement->on_hand_delta,
                'on_order_delta' => $movement->on_order_delta,
                'reserved_delta' => $movement->reserved_delta,
                'on_hand_after' => $movement->on_hand_after,
                'notes' => $movement->notes,
                'occurred_at' => $movement->occurred_at?->toIso8601String(),
            ]),
        ]);
    }

    private function scopedMetrics(array $metrics, ?int $profileId, ?array $allowedIds): ?array
    {
        if ($profileId !== null || $allowedIds === null) {
            return $metrics[$profileId ?? 'all'] ?? null;
        }

        $scoped = array_intersect_key($metrics, array_flip($allowedIds));
        if ($scoped === []) {
            return null;
        }

        $totals = StockProfileDashboard::EMPTY_METRICS;
        foreach ($scoped as $profileMetrics) {
            foreach ($totals as $key => $total) {
                $totals[$key] = $total + ($profileMetrics[$key] ?? 0);
            }
        }

        return $totals;
    }

    public function orders(Request $request, int $variantId, AccessControlService $access, OrderEscrowService $orders)
    {
        abort_unless($access->allows($request, 'orders.view'), 403);
        $user = $request->user();
        $variant = MasterProductVariant::where('user_id', $user->id)->findOrFail($variantId);
        $allowedIds = $access->stockProfileIds($request);
        $access->assertStockProfileAllowed($allowedIds, $variant->stock_profile_id);
        $allocations = InventoryMovement::query()->where('user_id', $user->id)
            ->where('master_product_variant_id', $variant->id)->where('reference_type', (new Order)->getMorphClass())
            ->selectRaw('reference_id, SUM(on_order_delta) AS quantity')->groupBy('reference_id')
            ->havingRaw('SUM(on_order_delta) > 0');
        $access->scopeStock($allocations, $allowedIds);

        $pending = Order::query()->whereIn('store_id', $user->stores()->select('stores.id'))
            ->whereIn('order_status', $orders->needsShippingStatuses())
            ->joinSub($allocations, 'allocated', 'orders.id', '=', 'allocated.reference_id')
            ->orderBy('order_time')->orderBy('orders.id')->paginate(25, ['orders.id', 'orders.order_sn', 'allocated.quantity']);

        return response()->json($pending->through(fn (Order $order) => [
            'id' => $order->id, 'order_sn' => $order->order_sn, 'quantity' => (int) $order->quantity,
        ]));
    }
}
