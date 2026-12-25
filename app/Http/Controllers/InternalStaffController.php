<?php

namespace App\Http\Controllers;

use App\Models\InternalStaff;
use App\Models\Store;
use App\Models\User;
use App\Services\SubscriptionService;
use Illuminate\Support\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class InternalStaffController extends Controller
{
    public function __construct(private readonly SubscriptionService $subscriptions) {}

    private function current(Request $request): ?InternalStaff
    {
        $staff = Auth::guard('staff')->user();
        if (! $staff || ! $staff->active || $staff->session_version !== $request->session()->get('staff_version')) {
            return null;
        }

        return $staff;
    }

    private function startSession(Request $request, InternalStaff $staff): void
    {
        Auth::guard('staff')->login($staff);
        $request->session()->regenerate();
        $request->session()->put('staff_version', $staff->session_version);
    }

    public function loginPage(Request $request)
    {
        return $this->current($request) ? redirect('/admin') : $this->page(['screen' => 'login']);
    }

    public function login(Request $request)
    {
        $credentials = $request->validate(['email' => 'required|email|max:255', 'password' => 'required|string|max:72']);
        $credentials['email'] = strtolower($credentials['email']);
        $guard = Auth::guard('staff');
        if (! $guard->validate($credentials + ['active' => true])) {
            throw ValidationException::withMessages(['email' => 'Email atau kata sandi tidak sesuai, atau akun telah dinonaktifkan.']);
        }

        $this->startSession($request, $guard->getLastAttempted());

        return response()->noContent();
    }

    public function logout(Request $request)
    {
        Auth::guard('staff')->logout();
        $request->session()->forget('staff_version');
        $request->session()->regenerate(true);

        return response()->noContent();
    }

    private function page(array $data)
    {
        return response()->view('internal', compact('data'))->header('Cache-Control', 'private, no-store');
    }

    public function dashboard(Request $request)
    {
        $staff = $this->current($request);
        if (! $staff) {
            return redirect('/admin/login');
        }

        $data = ['user' => $staff, 'roles' => InternalStaff::ROLES];
        if ($staff->must_change_password) {
            return $this->page($data + ['screen' => 'password']);
        }
        if ($request->is('admin/finance')) {
            abort_unless($staff->role === 'finance', 403);

            return $this->page($data + [
                'screen' => 'finance',
                'finance' => [
                    'owners' => User::count(),
                    'newOwners' => User::whereBetween('created_at', [now()->startOfMonth(), now()])->count(),
                    'stores' => Store::count(),
                    'today' => today()->toDateString(),
                    'bills' => $this->bills(),
                    'plans' => $this->subscriptions->plans(),
                    'vouchers' => $this->vouchers(),
                ],
            ]);
        }
        if ($staff->role === 'finance') {
            return redirect('/admin/finance');
        }
        if ($staff->role !== 'superadmin') {
            return $this->page($data + ['screen' => 'profile']);
        }

        return $this->page($data + ['screen' => 'staff', 'accounts' => $this->accounts()]);
    }

    private function accounts()
    {
        return InternalStaff::orderBy('name')->orderBy('id')->get();
    }

    private function bills()
    {
        return DB::table('service_bills')
            ->select('id', 'service', 'amount', 'due_date', 'paid_at')
            ->orderByRaw('paid_at IS NOT NULL')
            ->orderBy('due_date')->orderBy('id')->get();
    }

    private function financeActor(Request $request): InternalStaff
    {
        $staff = $this->current($request);
        abort_unless($staff, 401);
        abort_unless($staff->role === 'finance' && ! $staff->must_change_password, 403);

        return $staff;
    }

    public function customers(Request $request)
    {
        $this->financeActor($request);
        $filters = $request->validate([
            'search' => 'nullable|string|max:255',
            'page' => 'sometimes|integer|min:1',
            'per_page' => 'sometimes|integer|in:30,50,100',
        ]);
        $search = trim($filters['search'] ?? '');
        $customers = User::select('id', 'name', 'email', 'created_at', 'store_selection_locked_at')
            ->withCount('stores')
            ->with('stores:id,user_id,store_name,platform,plan_preferred')
            ->addSelect([
                'grant_plan' => $this->subscriptions->overrides()->select('plan_code')
                    ->whereColumn('user_id', 'users.id')->where('kind', 'free')->latest('id')->limit(1),
                'assigned_plan' => $this->subscriptions->overrides()->select('plan_code')
                    ->whereColumn('user_id', 'users.id')->where('kind', 'plan')->latest('id')->limit(1),
                'subscription_plan' => $this->subscriptions->subscriptions()->select('plan_code')
                    ->whereColumn('user_id', 'users.id')->latest('id')->limit(1),
                'transition_plan' => $this->subscriptions->overrides()->select('plan_code')
                    ->whereColumn('user_id', 'users.id')->where('kind', 'transition')->latest('id')->limit(1),
            ])
            ->when($search !== '', function ($query) use ($search) {
                $term = '%'.addcslashes($search, '\\%_').'%';
                $query->where(fn ($q) => $q->whereLike('name', $term)->orWhereLike('email', $term));
            })
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 30, page: $filters['page'] ?? 1);
        $usage = $this->subscriptions->orderUsage($customers->items());
        $histories = $this->subscriptions->paymentHistories($customers->items());
        $customers->through(fn (User $user) => [
            ...$this->subscriptions->paymentStatus($histories[$user->id]),
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'stores' => $user->store_selection_locked_at
                ? count(app(\App\Services\PlanAccess::class)->activeStoreIds($user))
                : $user->stores_count,
            'store_selection_locked' => (bool) $user->store_selection_locked_at,
            'store_options' => $user->store_selection_locked_at ? [] : $user->stores->map->only(['id', 'store_name', 'platform', 'plan_preferred']),
            'monthly_orders' => $usage[$user->id]['orders'],
            'cycle_start' => $usage[$user->id]['cycle_start'],
            'reset_date' => $usage[$user->id]['reset_date'],
            'registered' => $user->created_at?->toDateString(),
            'plan' => $user->grant_plan ?? $user->assigned_plan ?? $user->subscription_plan ?? $user->transition_plan ?? 'free',
            'complimentary' => $user->grant_plan !== null,
        ]);

        return response()->json($customers)->header('Cache-Control', 'private, no-store');
    }

    public function paymentHistory(Request $request, int $ownerId)
    {
        $this->financeActor($request);

        return response()->json($this->subscriptions->paymentHistory(User::findOrFail($ownerId)))
            ->header('Cache-Control', 'private, no-store');
    }

    public function settlePayment(Request $request, int $ownerId)
    {
        $staff = $this->financeActor($request);
        $data = $request->validate([
            'start' => 'required|date_format:Y-m-d',
            'transaction_id' => 'nullable|integer|min:1',
            'plan_code' => 'required_without:transaction_id|in:starter,growth,business',
            'amount' => 'required|integer|min:1|max:249000',
            'received' => 'required|integer|min:0',
            'reason' => 'required|string|max:500',
        ]);
        if (isset($data['transaction_id'])) {
            $data['transaction_id'] = (int) $data['transaction_id'];
        }
        $this->subscriptions->settlePeriod($ownerId, $staff->id, $data);

        return $this->paymentResult($ownerId);
    }

    public function revokePayment(Request $request, int $ownerId, int $id)
    {
        $staff = $this->financeActor($request);
        $data = $request->validate(['reason' => 'required|string|max:500']);
        $this->subscriptions->revokeSettlement($ownerId, $staff->id, $id, $data['reason']);

        return $this->paymentResult($ownerId);
    }

    public function revokeInitialPayment(Request $request, int $ownerId)
    {
        $staff = $this->financeActor($request);
        $data = $request->validate(['start' => 'required|date_format:Y-m-d', 'reason' => 'required|string|max:500']);
        $this->subscriptions->revokeInitialPayment($ownerId, $staff->id, $data);

        return $this->paymentResult($ownerId);
    }

    private function paymentResult(int $ownerId)
    {
        app(\App\Services\StorePlanSelection::class)->reconcile($ownerId);
        $owner = User::findOrFail($ownerId);
        $current = $this->subscriptions->current($ownerId);
        $history = $this->subscriptions->paymentHistory($owner);
        return response()->json([
            'history' => $history,
            'current' => $current + $this->subscriptions->paymentStatus($history),
        ])->header('Cache-Control', 'private, no-store');
    }

    private function customerRules(int $ownerId)
    {
        return $this->subscriptions->overrides()->where('user_id', $ownerId)
            ->select('id', 'plan_code', 'period', 'price', 'kind', 'ends_at')->latest('id')->get();
    }

    public function subscriptionRules(Request $request, int $ownerId)
    {
        $this->financeActor($request);
        User::findOrFail($ownerId);

        return response()->json($this->customerRules($ownerId))->header('Cache-Control', 'private, no-store');
    }

    public function storeOverride(Request $request, int $ownerId)
    {
        $staff = $this->financeActor($request);
        $data = $request->validate([
            'plan_code' => 'required|in:free,starter,growth,business',
            'kind' => 'required|in:plan,price,free',
            'store_ids' => 'sometimes|array|size:2',
            'store_ids.*' => 'integer|distinct',
            'confirm_selection' => 'exclude_without:store_ids|required|accepted',
            'period' => 'exclude_unless:kind,price|required|in:monthly,annual',
            'price' => 'exclude_unless:kind,price|required|integer|min:1',
            'end_date' => 'nullable|date_format:Y-m-d|after_or_equal:today',
        ]);
        if ($data['plan_code'] === 'free' && $data['kind'] !== 'plan') {
            throw ValidationException::withMessages(['plan_code' => 'Pilih paket berbayar untuk harga khusus atau akses gratis.']);
        }
        if ($data['kind'] === 'price') {
            $price = DB::table('plans')->where('code', $data['plan_code'])->value($data['period'].'_price');
            if ($data['price'] >= $price) {
                throw ValidationException::withMessages(['price' => 'Harga khusus harus lebih rendah dari harga paket.']);
            }
        }

        DB::transaction(function () use ($ownerId, $data, $staff) {
            $owner = User::lockForUpdate()->findOrFail($ownerId);
            $selection = app(\App\Services\StorePlanSelection::class);
            if (isset($data['store_ids'])) {
                abort_unless($data['kind'] !== 'price' && in_array($data['plan_code'], ['free', 'starter'], true), 422);
                $selection->select($owner, $data['store_ids']);
            }
            $existing = $this->subscriptions->overrides()->where('user_id', $ownerId);
            if ($data['kind'] === 'price') {
                $existing->where('kind', 'price')->where('plan_code', $data['plan_code'])->where('period', $data['period']);
            } else {
                $existing->where(fn ($query) => $query->whereIn('kind', ['free', 'plan'])
                    ->orWhere(fn ($price) => $price->where('kind', 'price')->where('plan_code', $data['plan_code'])));
            }
            $existing->update(['revoked_at' => now(), 'revoked_by' => $staff->id]);
            DB::table('subscription_overrides')->insert([
                'user_id' => $ownerId, 'kind' => $data['kind'], 'plan_code' => $data['plan_code'],
                'period' => $data['period'] ?? null, 'price' => $data['price'] ?? null,
                'starts_at' => now(), 'created_by' => $staff->id,
                'ends_at' => $this->exclusiveEnd($data['end_date'] ?? null),
            ]);
            $selection->reconcile($ownerId);
        });

        return response()->json($this->customerRules($ownerId));
    }

    private function exclusiveEnd(?string $date): ?Carbon
    {
        return $date ? Carbon::parse($date)->startOfDay()->addDay() : null;
    }

    public function revokeOverride(Request $request, int $ownerId, int $id)
    {
        $staff = $this->financeActor($request);
        DB::table('subscription_overrides')->where('user_id', $ownerId)->where('id', $id)
            ->whereNull('revoked_at')->update(['revoked_at' => now(), 'revoked_by' => $staff->id]);
        app(\App\Services\StorePlanSelection::class)->reconcile($ownerId);

        return response()->json($this->customerRules($ownerId));
    }

    private function vouchers()
    {
        return DB::table('vouchers')->select('id', 'code', 'kind', 'discount', 'duration_months',
            'plan_code', 'max_uses', 'starts_at', 'ends_at', 'revoked_at')
            ->selectSub(DB::table('voucher_redemptions')->selectRaw('count(*)')
                ->whereColumn('voucher_id', 'vouchers.id'), 'uses')
            ->latest('id')->get();
    }

    public function storeVoucher(Request $request)
    {
        $staff = $this->financeActor($request);
        $request->merge(['code' => strtoupper(trim((string) $request->input('code')))]);
        $data = $request->validate([
            'code' => 'required|string|max:40|regex:/^[A-Z0-9_-]+$/|unique:vouchers,code',
            'plan_code' => 'nullable|in:starter,growth,business',
            'kind' => 'required|in:amount,percent',
            'discount' => 'required|integer|min:1|max:'.($request->input('kind') === 'percent' ? 100 : 249000),
            'duration_months' => 'required|integer|min:1|max:120',
            'max_uses' => 'nullable|integer|min:1|max:1000000',
            'start_date' => 'required|date_format:Y-m-d',
            'end_date' => 'nullable|date_format:Y-m-d|after_or_equal:start_date|after_or_equal:today',
        ]);
        DB::table('vouchers')->insert([
            ...collect($data)->except(['start_date', 'end_date'])->all(),
            'starts_at' => Carbon::parse($data['start_date'])->startOfDay(),
            'ends_at' => $this->exclusiveEnd($data['end_date'] ?? null),
            'created_by' => $staff->id,
        ]);

        return response()->json($this->vouchers());
    }

    public function revokeVoucher(Request $request, int $id)
    {
        $staff = $this->financeActor($request);
        DB::table('vouchers')->where('id', $id)->whereNull('revoked_at')
            ->update(['revoked_at' => now(), 'revoked_by' => $staff->id]);

        return response()->json($this->vouchers());
    }

    public function storeBill(Request $request)
    {
        $staff = $this->financeActor($request);
        $bill = $request->validate([
            'service' => 'required|string|max:100',
            'amount' => 'required|integer|min:1|max:999999999999',
            'due_date' => 'required|date_format:Y-m-d',
        ]);
        DB::table('service_bills')->insert($bill + ['created_by' => $staff->id, 'created_at' => now()]);

        return response()->json($this->bills());
    }

    public function markBillPaid(Request $request, int $id)
    {
        $staff = $this->financeActor($request);
        DB::table('service_bills')->where('id', $id)->whereNull('paid_at')
            ->update(['paid_at' => now(), 'paid_by' => $staff->id]);

        return response()->json($this->bills());
    }

    public function changePassword(Request $request)
    {
        $staff = $this->current($request);
        abort_unless($staff, 401);
        $data = $request->validate([
            'current_password' => 'required|string|current_password:staff',
            'password' => ['required', 'confirmed', 'different:current_password', Password::min(12), 'max:72'],
        ]);
        DB::transaction(function () use ($staff, $data) {
            $active = InternalStaff::lockForUpdate()->findOrFail($staff->id);
            abort_unless($active->session_version === $staff->session_version, 401);
            $staff->password = $data['password'];
            $staff->must_change_password = false;
            $staff->session_version++;
            $staff->save();
            $staff->recordEvent($staff->id, 'password_changed');
        });
        $this->startSession($request, $staff);

        return response()->noContent();
    }

    private function validateAccount(Request $request, ?int $id = null): array
    {
        $request->merge(['email' => strtolower(trim((string) $request->input('email')))]);
        return $request->validate([
            'name' => 'required|string|max:100',
            'email' => ['required', 'email', 'max:255', Rule::unique('internal_staff')->ignore($id)],
            'role' => ['required', Rule::in(array_keys(InternalStaff::ROLES))],
            'active' => 'required|boolean',
            'password' => [$id ? 'nullable' : 'required', 'confirmed', Password::min(12), 'max:72'],
        ]);
    }

    private function manage(Request $request, ?int $id, string $action)
    {
        $actor = $this->current($request);
        abort_unless($actor, 401);
        abort_unless($actor->role === 'superadmin' && ! $actor->must_change_password, 403);
        abort_if($actor->id === $id, 403, 'Gunakan menu Ganti kata sandi untuk akun Anda sendiri.');

        return DB::transaction(function () use ($actor, $request, $id, $action) {
            // Serialize concurrent changes, including revoking another administrator.
            $locked = InternalStaff::orderBy('id')->lockForUpdate()->get()->keyBy('id');
            abort_unless($locked->get($actor->id)?->session_version === $actor->session_version, 401);
            $staff = $id ? $locked->get($id) : new InternalStaff();
            abort_unless($staff, 404);
            $previous = $staff->toArray();

            if ($action === 'deleted') {
                $staff->delete();
            } else {
                $values = $this->validateAccount($request, $id);
                if (empty($values['password'])) {
                    unset($values['password']);
                } else {
                    $staff->must_change_password = true;
                }
                $staff->fill($values);
                if ($id && $staff->isDirty(['password', 'role', 'active', 'email'])) {
                    $staff->session_version++;
                }
                $staff->save();
            }
            $staff->recordEvent($actor->id, $action, $previous);

            return response()->json($this->accounts())->header('Cache-Control', 'private, no-store');
        });
    }

    public function store(Request $request)
    {
        return $this->manage($request, null, 'created');
    }

    public function update(Request $request, int $id)
    {
        return $this->manage($request, $id, 'updated');
    }

    public function destroy(Request $request, int $id)
    {
        return $this->manage($request, $id, 'deleted');
    }
}
