<?php

namespace App\Services;

use App\Models\AccessProfile;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cookie;

class AccessControlService
{
    public const SESSION_KEY = 'active_access_profile_id';

    public const REVOKED_SESSION_KEY = 'access_profile_revoked';

    public const DEVICE_COOKIE_KEY = 'finesheet_access_profile';

    public const STOCK_TABS = ['stock.dashboard.view', 'stock.skus.view', 'stock.movements.view', 'stock.profiles.view'];

    private const DEVICE_COOKIE_MINUTES = 60 * 24 * 365 * 5;

    public function profile(Request $request): ?AccessProfile
    {
        $sessionProfileId = $request->session()->get(self::SESSION_KEY);
        $profileId = $sessionProfileId;

        if (! $profileId && $request->user()) {
            [$cookieUserId, $cookieProfileId] = array_pad(
                explode(':', (string) $request->cookie(self::DEVICE_COOKIE_KEY), 2),
                2,
                null
            );

            if ($cookieProfileId && (int) $cookieUserId === (int) $request->user()->id) {
                $profileId = $cookieProfileId;
            } elseif ($request->cookie(self::DEVICE_COOKIE_KEY)) {
                $this->forgetDeviceProfile();
            }
        }

        if (! $profileId || ! $request->user()) {
            return null;
        }

        $profile = AccessProfile::query()
            ->whereKey($profileId)
            ->where('user_id', $request->user()->id)
            ->where('is_active', true)
            ->first();

        if (! $profile) {
            $request->session()->forget(self::SESSION_KEY);
            if ($profileId) {
                $request->session()->put(self::REVOKED_SESSION_KEY, true);
            }
            $this->forgetDeviceProfile();
        } elseif (! $request->session()->has(self::SESSION_KEY)) {
            $request->session()->put(self::SESSION_KEY, $profile->id);
        }

        return $profile;
    }

    public function isOwnerMode(Request $request): bool
    {
        return ! $this->isRevoked($request) && $this->profile($request) === null;
    }

    public function isRevoked(Request $request): bool
    {
        return (bool) $request->session()->get(self::REVOKED_SESSION_KEY, false);
    }

    public function allows(Request $request, string $permission): bool
    {
        if ($request->user() && ! app(PlanAccess::class)->allowsPermission($request->user(), $permission)) {
            return false;
        }
        $profile = $this->profile($request);

        if ($this->isRevoked($request)) {
            return false;
        }
        if ($profile === null) {
            return true;
        }

        $permissions = $this->effectivePermissions($profile);

        return $permission === 'stock.view'
            ? array_intersect(self::STOCK_TABS, $permissions) !== []
            : in_array($permission, $permissions, true);
    }

    public function effectivePermissions(AccessProfile $profile): array
    {
        $permissions = $profile->permissions ?? [];
        if ($profile->stock_scope === null && in_array('products.view', $permissions, true)) {
            $permissions = [...$permissions, ...self::STOCK_TABS];
            if (in_array('products.stock.manage', $permissions, true)) {
                $permissions = [...$permissions, 'stock.profiles.assign', 'stock.profiles.manage'];
            }
        }

        return array_values(array_unique($permissions));
    }

    public function stockProfileIds(Request $request): ?array
    {
        $ids = $this->profile($request)?->stock_scope['profile_ids'] ?? null;

        return $ids === null ? null : array_map('intval', $ids);
    }

    public function assertStockProfileAllowed(?array $allowedIds, ?int $profileId): void
    {
        abort_unless($allowedIds === null || in_array($profileId ?? 0, $allowedIds, true), 403, 'Profil stok ini di luar cakupan operator.');
    }

    public function scopeStock(Builder $query, ?array $allowedIds): void
    {
        if ($allowedIds !== null) {
            $query->where(function (Builder $query) use ($allowedIds) {
                $query->whereIn('stock_profile_id', $allowedIds);
                if (in_array(0, $allowedIds, true)) {
                    $query->orWhereNull('stock_profile_id');
                }
            });
        }
    }

    public function allowedPermissions(): array
    {
        return array_keys(config('access.permissions', []));
    }

    public function rememberDeviceProfile(int $userId, int $profileId): void
    {
        Cookie::queue(
            self::DEVICE_COOKIE_KEY,
            $userId.':'.$profileId,
            self::DEVICE_COOKIE_MINUTES,
            '/',
            null,
            null,
            true,
            false,
            'lax'
        );
    }

    public function forgetDeviceProfile(): void
    {
        Cookie::queue(Cookie::forget(self::DEVICE_COOKIE_KEY));
    }

    public function sanitizePermissions(array $permissions): array
    {
        $permissions = array_values(array_unique(array_intersect($permissions, $this->allowedPermissions())));
        $dependencies = [
            'orders.manual.manage' => 'orders.view',
            'stores.manage' => 'stores.view',
            'products.edit' => 'products.view',
            'products.stock.manage' => 'products.view',
            'products.hpp.view' => 'products.view',
            'products.hpp.edit' => 'products.hpp.view',
            'products.supplier.manage' => 'products.view',
            'products.sync' => 'products.view',
            'products.boost.manage' => 'products.view',
            'stock.profiles.assign' => 'stock.skus.view',
            'stock.profiles.manage' => 'stock.profiles.view',
            'orders.process' => 'orders.view',
            'orders.ship' => 'orders.view',
            'orders.print' => 'orders.view',
            'orders.sync' => 'orders.view',
            'orders.finance.view' => 'orders.view',
            'fulfillment.settings.manage' => 'orders.view',
        ];

        do {
            $before = count($permissions);
            foreach ($dependencies as $permission => $dependency) {
                if (in_array($permission, $permissions, true) && ! in_array($dependency, $permissions, true)) {
                    $permissions[] = $dependency;
                }
            }
        } while (count($permissions) !== $before);

        return array_values(array_unique($permissions));
    }
}
