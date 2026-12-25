<?php

namespace App\Services;

use App\Jobs\ResumeStoreOrders;
use App\Models\Store;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class StorePlanSelection
{
    public function connect(User $owner, string $shopId, array $attributes): ?Store
    {
        return DB::transaction(function () use ($owner, $shopId, $attributes) {
            $owner = User::lockForUpdate()->findOrFail($owner->id);
            $plans = app(PlanAccess::class);
            $plans->refresh($owner);
            $store = $owner->stores()->withoutGlobalScope('linked')->where('shopee_shop_id', $shopId)->first();
            if ((! $store || $store->plan_unlinked_at) && ! $plans->canAddStore($owner)) {
                return null;
            }
            if ($store && $owner->store_selection_locked_at && ! $store->plan_preferred
                && $plans->account($owner)['store_limit'] === 2) {
                return null;
            }
            $store ??= $owner->stores()->make(['shopee_shop_id' => $shopId]);
            $store->fill($attributes)->forceFill(['plan_unlinked_at' => null])->save();
            $this->reconcile($owner->id);

            return $store;
        });
    }

    public function select(User $owner, array $ids): void
    {
        if ($owner->store_selection_locked_at) {
            throw ValidationException::withMessages(['store_ids' => 'Pilihan dua toko sudah dikunci dan tidak dapat diubah.']);
        }
        $stores = $owner->stores()->lockForUpdate()->get(['id']);
        if ($stores->count() <= 2 || count($ids) !== 2 || $stores->whereIn('id', $ids)->count() !== 2) {
            throw ValidationException::withMessages(['store_ids' => 'Pilih tepat dua toko milik akun ini.']);
        }

        $owner->stores()->where('plan_preferred', true)->update(['plan_preferred' => false]);
        $owner->stores()->whereIn('id', $ids)->update(['plan_preferred' => true]);
        $owner->forceFill(['store_selection_locked_at' => now()])->saveQuietly();
    }

    public function reconcile(int $ownerId): void
    {
        DB::transaction(function () use ($ownerId) {
            $owner = User::lockForUpdate()->find($ownerId);
            if (! $owner) {
                return;
            }

            // Recalculate after billing or selection changes, even within the same request.
            $plans = app(PlanAccess::class);
            $plans->refresh($owner);
            $ids = $plans->activeStoreIds($owner);
            $unlink = app()->environment('production') && $owner->store_selection_locked_at
                && $plans->account($owner)['store_limit'] === 2 && ! $plans->account($owner)['simulation'];
            $now = now()->timestamp;
            foreach ($owner->stores()->lockForUpdate()->get() as $store) {
                if (! in_array($store->id, $ids, true)) {
                    if ($unlink) {
                        $store->forceFill([
                            'plan_unlinked_at' => now(),
                            'access_token' => null,
                            'refresh_token' => null,
                            'token_expired_at' => null,
                            'shop_expired_at' => null,
                            'plan_sync_from' => $store->plan_sync_from ?? $now,
                            'plan_sync_until' => null,
                        ])->saveQuietly();
                        continue;
                    }
                    if ($store->plan_sync_from === null || $store->plan_sync_until !== null) {
                        $store->forceFill(['plan_sync_from' => $store->plan_sync_from ?? $now, 'plan_sync_until' => null])->saveQuietly();
                    }
                    continue;
                }
                if ($store->plan_sync_from === null) {
                    continue;
                }
                if ($store->plan_sync_until === null) {
                    $store->forceFill(['plan_sync_until' => $now + 1])->saveQuietly();
                }
                ResumeStoreOrders::dispatch($store->id)->onQueue('orders-low')->afterCommit();
            }
        });
    }
}
