<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AccessActivityLog;
use App\Models\AccessProfile;
use App\Models\StockProfile;
use App\Services\AccessControlService;
use App\Services\PlanAccess;
use Illuminate\Support\Facades\DB;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AccessProfileController extends Controller
{
    public function index(Request $request, AccessControlService $access): JsonResponse
    {
        $plans = app(PlanAccess::class);
        $activeIds = $plans->activeOperatorIds($request->user());
        $allowed = array_filter(config('access.permissions'), fn ($key) => $plans->allowsPermission($request->user(), $key), ARRAY_FILTER_USE_KEY);

        return response()->json([
            'profiles' => $request->user()->accessProfiles()->latest()->get()->map(fn (AccessProfile $profile) => [
                ...$profile->toArray(),
                'plan_active' => in_array($profile->id, $activeIds, true),
                'permissions' => array_values(array_intersect($access->effectivePermissions($profile), array_keys($allowed))),
            ]),
            'stock_profiles' => app(PlanAccess::class)->allows($request->user(), 'stock_profiles')
                ? StockProfile::where('user_id', $request->user()->id)->orderBy('name')->get(['id', 'name']) : [],
            'permissions' => $allowed,
            'presets' => collect(config('access.presets'))->map(fn ($preset) => [
                ...$preset,
                'permissions' => array_values(array_intersect($preset['permissions'], array_keys($allowed))),
            ]),
            'activity' => AccessActivityLog::query()
                ->where('user_id', $request->user()->id)
                ->with('profile:id,name')
                ->latest()
                ->limit(20)
                ->get(),
        ]);
    }

    public function store(Request $request, AccessControlService $access): JsonResponse
    {
        $validated = $this->validateProfile($request);
        $profile = DB::transaction(function () use ($request, $validated, $access) {
            $owner = $request->user()->newQuery()->lockForUpdate()->findOrFail($request->user()->id);
            if ($validated['is_active']) {
                app(PlanAccess::class)->assertOperatorSlot($owner);
            }

            return $owner->accessProfiles()->create([
                ...$validated,
                'permissions' => $access->sanitizePermissions($validated['permissions']),
                'stock_scope' => $validated['stock_scope'] ?? ['profile_ids' => null],
            ]);
        });

        $this->log($request, 'profile_created', $profile, ['name' => $profile->name]);

        return response()->json(['message' => 'Profil operator berhasil dibuat.', 'profile' => $profile], 201);
    }

    public function update(Request $request, AccessProfile $profile, AccessControlService $access): JsonResponse
    {
        $this->ensureOwned($request, $profile);
        $validated = $this->validateProfile($request, $profile);
        DB::transaction(function () use ($request, $profile, $validated, $access) {
            $owner = $request->user()->newQuery()->lockForUpdate()->findOrFail($request->user()->id);
            $profile->refresh();
            if ($validated['is_active'] && ! $profile->is_active) {
                app(PlanAccess::class)->assertOperatorSlot($owner);
            }
            $profile->update([
                ...$validated,
                'permissions' => $access->sanitizePermissions($validated['permissions']),
            ]);
        });

        $this->log($request, 'profile_updated', $profile, ['name' => $profile->name]);

        return response()->json(['message' => 'Profil operator berhasil diperbarui.', 'profile' => $profile]);
    }

    public function destroy(Request $request, AccessProfile $profile): JsonResponse
    {
        $this->ensureOwned($request, $profile);
        $this->log($request, 'profile_deleted', $profile, ['name' => $profile->name]);
        $profile->delete();

        return response()->json(['message' => 'Profil operator berhasil dihapus.']);
    }

    private function validateProfile(Request $request, ?AccessProfile $profile = null): array
    {
        $data = $request->validate([
            'name' => [
                'required', 'string', 'max:80',
                Rule::unique('access_profiles', 'name')
                    ->where('user_id', $request->user()->id)
                    ->ignore($profile?->id),
            ],
            'layout' => ['required', Rule::in(['order_operations', 'product_operations', 'finance_operations', 'read_only', 'custom'])],
            'permissions' => ['present', 'array'],
            'permissions.*' => ['string'],
            'stock_scope' => ['sometimes', 'array:profile_ids'],
            'stock_scope.profile_ids' => ['exclude_without:stock_scope', 'present', 'nullable', 'array', 'list'],
            'stock_scope.profile_ids.*' => ['required', 'integer', 'min:0', 'distinct'],
            'is_active' => ['required', 'boolean'],
        ]);

        if (isset($data['stock_scope']['profile_ids'])) {
            $ids = array_map('intval', $data['stock_scope']['profile_ids']);
            $profileIds = array_filter($ids);
            $owned = StockProfile::where('user_id', $request->user()->id)->whereIn('id', $profileIds)->count();
            if ($owned !== count($profileIds)) {
                throw ValidationException::withMessages(['stock_scope.profile_ids' => 'Pilih profil stok milik akun ini.']);
            }
            $data['stock_scope']['profile_ids'] = $ids;
        }

        return $data;
    }

    private function ensureOwned(Request $request, AccessProfile $profile): void
    {
        abort_unless((int) $profile->user_id === (int) $request->user()->id, 404);
    }

    private function log(Request $request, string $action, ?AccessProfile $profile, array $metadata = []): void
    {
        AccessActivityLog::create([
            'user_id' => $request->user()->id,
            'access_profile_id' => $profile?->id,
            'action' => $action,
            'metadata' => $metadata,
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
        ]);
    }
}
