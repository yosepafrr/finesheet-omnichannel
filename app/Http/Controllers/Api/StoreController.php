<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\StorePlanSelection;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Carbon\Carbon;
use Illuminate\Support\Facades\Auth;

class StoreController extends Controller
{
    public function index()
    {
        $plans = app(\App\Services\PlanAccess::class);
        $activeIds = $plans->activeStoreIds(Auth::user());
        $stores = $plans->visibleStores(Auth::user())->get()->map(function ($store) use ($activeIds) {

            $logos = [
                'Shopee' => asset('Marketplace-logo/shopee.png'),
                'Tokopedia' => asset('Marketplace-logo/tokopedia.png'),
                'Tiktokshop' => asset('Marketplace-logo/tts.png'),
            ];

            $authorizationValid = $store->shop_expired_at
                && Carbon::parse($store->shop_expired_at)->isFuture()
                && ! empty($store->refresh_token);
            $tokenNeedsRefresh = ! $store->token_expired_at
                || Carbon::parse($store->token_expired_at)->isPast();

            return [
                'id' => $store->id,
                'platform' => $store->platform,
                'store_name' => $store->store_name,
                'shop_id' => $store->shopee_shop_id,
                'logo' => $logos[$store->platform] ?? null,

                'is_active' => $authorizationValid,
                'plan_active' => in_array($store->id, $activeIds, true),
                'plan_preferred' => (bool) $store->plan_preferred,
                'selection_locked' => (bool) Auth::user()->store_selection_locked_at,
                'plan_resuming' => $store->plan_sync_until !== null,
                'token_needs_refresh' => $tokenNeedsRefresh,
            ];
        });

        return response()->json($stores);
    }

    public function selectForPlan(Request $request, StorePlanSelection $selection)
    {
        abort_unless(app(\App\Services\AccessControlService::class)->isOwnerMode($request), 403);
        $data = $request->validate(['store_ids' => 'required|array|size:2', 'store_ids.*' => 'integer|distinct', 'confirm_selection' => 'required|accepted']);
        $owner = $request->user();
        DB::transaction(function () use ($owner, $data, $selection) {
            $locked = $owner->newQuery()->lockForUpdate()->findOrFail($owner->id);
            $selection->select($locked, $data['store_ids']);
            $selection->reconcile($owner->id);
        });

        $owner->refresh();
        return $this->index();
    }

    public function destroy($id)
    {
        return DB::transaction(function () use ($id) {
            $owner = Auth::user()->newQuery()->lockForUpdate()->findOrFail(Auth::id());
            $store = $owner->stores()->find($id);

            if (! $store) {
                return response()->json(['message' => 'Store not found or unauthorized'], 404);
            }

            abort_if($owner->store_selection_locked_at && $store->plan_preferred, 409, 'Toko prioritas sudah dikunci.');
            $store->delete();
            app(StorePlanSelection::class)->reconcile(Auth::id());

            return response()->json([
                'message' => 'Toko dan data marketplace berhasil dihapus. Produk master tetap dipertahankan.',
            ]);
        });
    }
}
