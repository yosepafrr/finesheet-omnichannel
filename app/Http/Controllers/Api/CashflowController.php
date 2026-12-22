<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\RefreshCashflowDailyProfitJob;
use App\Jobs\RefreshMarketplaceEscrowSnapshotJob;
use App\Models\CashflowProfitSnapshot;
use App\Models\CashflowTransaction;
use App\Models\FinancialAccount;
use App\Models\FinancialTransfer;
use App\Models\FinancialObligation;
use App\Models\Setting;
use App\Models\StockProfile;
use App\Services\AccessControlService;
use App\Services\CashflowService;
use App\Services\MarketplaceEscrowSnapshotService;
use App\Services\StockProfileDashboard;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

class CashflowController extends Controller
{
    private const INVENTORY_INCLUSION_SETTING = 'balance_sheet_inventory_inclusion';

    private const ACCOUNT_BALANCE_RULE = 'required|numeric|min:0|max:999999999999999999';

    public function index(
        Request $request,
        CashflowService $cashflowService,
        MarketplaceEscrowSnapshotService $escrowSnapshotService,
        StockProfileDashboard $stockDashboard,
        AccessControlService $access,
    ) {
        $request->validate([
            'start_date' => 'nullable|date_format:Y-m-d',
            'end_date' => 'nullable|date_format:Y-m-d',
        ]);

        $timezone = config('app.timezone', 'Asia/Jakarta');
        $end = Carbon::createFromFormat(
            'Y-m-d',
            (string) ($request->query('end_date') ?: now($timezone)->toDateString()),
            $timezone,
        )->endOfDay();
        $start = Carbon::createFromFormat(
            'Y-m-d',
            (string) ($request->query('start_date') ?: $end->copy()->subDays(6)->toDateString()),
            $timezone,
        )->startOfDay();

        if ($start->greaterThan($end)) {
            throw ValidationException::withMessages([
                'end_date' => 'Tanggal akhir harus sama atau setelah tanggal mulai.',
            ]);
        }
        if ($start->diffInDays($end) > 366) {
            throw ValidationException::withMessages([
                'end_date' => 'Rentang arus kas maksimal 366 hari.',
            ]);
        }

        $user = Auth::user();
        $accounts = FinancialAccount::query()
            ->where('user_id', $user->id)
            ->where('is_active', true)
            ->orderBy('category')
            ->orderBy('name')
            ->get();
        $escrowAccount = $accounts->firstWhere('source_type', 'marketplace_escrow');
        if ($escrowAccount) {
            $forceRefresh = $request->boolean('refresh_integrations');
            $snapshotIsStale = ! $escrowAccount->synced_at
                || $escrowAccount->synced_at->lt(now()->subMinutes(5));

            if ($forceRefresh || $snapshotIsStale) {
                if (! $escrowSnapshotService->refreshInProgress($escrowAccount)) {
                    try {
                        $this->queueEscrowRefresh($escrowAccount, $escrowSnapshotService);
                    } catch (Throwable $exception) {
                        Log::warning('Cashflow marketplace escrow refresh could not be queued.', [
                            'user_id' => $user->id,
                            'financial_account_id' => $escrowAccount->id,
                            'exception' => $exception,
                        ]);

                        $escrowSnapshotService->markFailed($escrowAccount);
                        $escrowAccount->setAttribute('integration_refresh_failed', true);
                    }
                }
            }
        }
        $obligations = FinancialObligation::query()
            ->where('user_id', $user->id)
            ->orderByRaw("CASE WHEN status = 'open' THEN 0 ELSE 1 END")
            ->orderBy('due_date')
            ->orderByDesc('created_at')
            ->get();
        $supplierPayables = $cashflowService->supplierPayables($user->id);
        $manualTransactions = CashflowTransaction::query()
            ->with('account:id,name,category,subtype')
            ->where('user_id', $user->id)
            ->whereBetween('occurred_at', [$start, $end])
            ->get()
            ->map(fn (CashflowTransaction $transaction) => [
                'id' => $transaction->id,
                'source' => $transaction->manual_order_id ? 'manual_order' : 'manual',
                'direction' => $transaction->direction,
                'category' => $transaction->category,
                'description' => $transaction->description,
                'amount' => (float) $transaction->amount,
                'occurred_at' => $transaction->occurred_at?->toIso8601String(),
                'notes' => $transaction->notes,
                'financial_account_id' => $transaction->financial_account_id,
                'account' => $transaction->account,
                'is_read_only' => $transaction->manual_order_id !== null,
            ]);
        // Profit history can be expensive for users with many orders. It is loaded
        // incrementally through profit() so the main Cashflow payload stays fast.
        $transferTransactions = FinancialTransfer::query()
            ->where('user_id', $user->id)
            ->whereBetween('occurred_at', [$start, $end])
            ->get()
            ->flatMap(function (FinancialTransfer $transfer) {
                $entry = [
                    'id' => $transfer->id,
                    'source' => 'transfer',
                    'direction' => 'transfer',
                    'category' => 'Perpindahan Dana',
                    'description' => 'Perpindahan Dana',
                    'amount' => (float) $transfer->amount,
                    'occurred_at' => $transfer->occurred_at->toIso8601String(),
                    'account' => ['name' => $transfer->source_name.' → '.$transfer->destination_name],
                    'is_read_only' => true,
                ];

                return (float) $transfer->fee > 0
                    ? [$entry, [...$entry, 'source' => 'transfer_fee', 'direction' => 'expense',
                        'category' => 'Biaya transfer', 'description' => 'Biaya transfer', 'amount' => (float) $transfer->fee]]
                    : [$entry];
            });
        $transactions = $manualTransactions->concat($transferTransactions)
            ->sortByDesc('occurred_at')
            ->values();

        $hasStockProfiles = StockProfile::where('user_id', $user->id)->exists();
        $inventoryValue = $hasStockProfiles && $access->allows($request, 'products.hpp.view')
            ? $stockDashboard->warehouseValue($user) : null;
        $includeInventory = $inventoryValue !== null && (Setting::query()
            ->where('user_id', $user->id)
            ->where('key', self::INVENTORY_INCLUSION_SETTING)
            ->first()?->value['included'] ?? true);
        $cashPosition = (float) $accounts->where('category', 'cash')->sum('balance');
        $assets = (float) $accounts->where('category', 'asset')->sum('balance') + ($includeInventory ? $inventoryValue : 0);
        $manualDebt = (float) $obligations
            ->where('kind', 'debt')
            ->where('status', 'open')
            ->sum('amount');
        $receivables = (float) $obligations
            ->where('kind', 'receivable')
            ->where('status', 'open')
            ->sum('amount');
        $supplierDebt = (float) $supplierPayables->sum('amount');
        $totalDebt = $manualDebt + $supplierDebt;

        $chart = $transactions
            ->groupBy(fn (array $transaction) => Carbon::parse($transaction['occurred_at'])->setTimezone($timezone)->toDateString())
            ->map(function ($items, $date) {
                $income = (float) $items->where('direction', 'income')->sum('amount');
                $expense = (float) $items->where('direction', 'expense')->sum('amount');

                return [
                    'date' => $date,
                    'income' => $income,
                    'expense' => $expense,
                    'net' => $income - $expense,
                ];
            })->sortBy('date')->values();

        return response()->json([
            'status' => 'success',
            'data' => [
                'period' => [
                    'start_date' => $start->toDateString(),
                    'end_date' => $end->toDateString(),
                ],
                'summary' => [
                    'cash_position' => $cashPosition,
                    'estimated_marketplace_escrow' => $escrowAccount ? (float) $escrowAccount->balance : null,
                    'inventory_value' => $inventoryValue,
                    'inventory_included' => $includeInventory,
                    'assets' => $assets,
                    'supplier_payable' => $supplierDebt,
                    'manual_debt' => $manualDebt,
                    'total_debt' => $totalDebt,
                    'receivables' => $receivables,
                    'net_worth' => $cashPosition + $assets + $receivables - $totalDebt,
                ],
                'accounts' => $accounts,
                'obligations' => $obligations,
                'supplier_payables' => $supplierPayables,
                'transactions' => $transactions,
                'chart' => $chart,
                'cashflow_totals' => [
                    'income' => (float) $transactions->where('direction', 'income')->sum('amount'),
                    'expense' => (float) $transactions->where('direction', 'expense')->sum('amount'),
                    'net' => (float) $transactions->where('direction', 'income')->sum('amount')
                        - (float) $transactions->where('direction', 'expense')->sum('amount'),
                ],
            ],
        ]);
    }

    public function profit(Request $request)
    {
        $request->validate([
            'start_date' => 'required|date_format:Y-m-d',
            'end_date' => 'required|date_format:Y-m-d',
        ]);

        $timezone = config('app.timezone', 'Asia/Jakarta');
        $start = Carbon::createFromFormat(
            'Y-m-d',
            (string) $request->query('start_date'),
            $timezone,
        )->startOfDay();
        $end = Carbon::createFromFormat(
            'Y-m-d',
            (string) $request->query('end_date'),
            $timezone,
        )->endOfDay();

        if ($start->greaterThan($end)) {
            throw ValidationException::withMessages([
                'end_date' => 'Tanggal akhir harus sama atau setelah tanggal mulai.',
            ]);
        }
        $calendarDaySpan = (int) $start->diffInDays($end->copy()->startOfDay());
        if ($calendarDaySpan > 89) {
            throw ValidationException::withMessages([
                'end_date' => 'Rentang profit Cashflow maksimal 90 hari.',
            ]);
        }

        $userId = (int) Auth::id();
        $forceRefresh = $request->boolean('refresh');
        $transactions = collect();
        $pendingDates = [];
        $failedDates = [];
        $readyCount = 0;
        $snapshots = CashflowProfitSnapshot::query()
            ->where('user_id', $userId)
            ->whereDate('snapshot_date', '>=', $start->toDateString())
            ->whereDate('snapshot_date', '<=', $end->toDateString())
            ->get()
            ->keyBy(fn (CashflowProfitSnapshot $snapshot) => $snapshot->snapshot_date->toDateString());
        $now = now($timezone);
        $cursor = $start->copy()->startOfDay();

        while ($cursor->lessThanOrEqualTo($end)) {
            $date = $cursor->toDateString();
            $statusKey = RefreshCashflowDailyProfitJob::statusKey($userId, $date);
            /** @var CashflowProfitSnapshot|null $snapshot */
            $snapshot = $snapshots->get($date);

            if ($forceRefresh) {
                Cache::forget($statusKey);
            }

            if ($snapshot && is_array($snapshot->transactions)) {
                $transactions = $transactions->concat($snapshot->transactions);
            }

            $needsRefresh = $forceRefresh || ! $this->cashflowProfitSnapshotIsFresh($snapshot, $cursor, $now);
            if (! $needsRefresh) {
                $readyCount++;
                $cursor->addDay();

                continue;
            }

            $status = Cache::get($statusKey);
            if (($status['status'] ?? null) === 'failed') {
                $failedDates[] = $date;
                if ($snapshot) {
                    $readyCount++;
                }
                $cursor->addDay();

                continue;
            }

            if (! in_array($status['status'] ?? null, ['queued', 'running'], true)) {
                Cache::put($statusKey, [
                    'status' => 'queued',
                    'message' => null,
                    'updated_at' => now()->toIso8601String(),
                ], now()->addHour());

                try {
                    RefreshCashflowDailyProfitJob::dispatch($userId, $date);
                } catch (Throwable $exception) {
                    Cache::put($statusKey, [
                        'status' => 'failed',
                        'message' => 'Perhitungan profit belum dapat dimasukkan ke antrean.',
                        'updated_at' => now()->toIso8601String(),
                    ], now()->addMinutes(10));
                    $failedDates[] = $date;
                    Log::warning('Cashflow daily profit refresh could not be queued.', [
                        'user_id' => $userId,
                        'date' => $date,
                        'exception' => $exception,
                    ]);
                    $cursor->addDay();

                    continue;
                }
            }

            $pendingDates[] = $date;
            $cursor->addDay();
        }

        $totalDays = $calendarDaySpan + 1;
        $responseStatus = ! empty($pendingDates)
            ? 'processing'
            : (! empty($failedDates) ? 'partial' : 'ready');
        $payload = [
            'status' => $responseStatus,
            'data' => [
                'transactions' => $transactions->values(),
                'total_days' => $totalDays,
                'ready_days' => $readyCount,
                'pending_dates' => $pendingDates,
                'failed_dates' => $failedDates,
            ],
        ];

        return response()->json($payload, empty($pendingDates) ? 200 : 202);
    }

    private function cashflowProfitSnapshotIsFresh(
        ?CashflowProfitSnapshot $snapshot,
        Carbon $date,
        Carbon $now,
    ): bool {
        if (! $snapshot?->generated_at) {
            return false;
        }

        if ($date->isSameDay($now)) {
            return $snapshot->generated_at->greaterThanOrEqualTo($now->copy()->subMinutes(10));
        }

        if ($date->greaterThanOrEqualTo($now->copy()->subDays(3)->startOfDay())) {
            return $snapshot->generated_at->greaterThanOrEqualTo($now->copy()->subHours(3));
        }

        return true;
    }

    public function updateInventoryInclusion(Request $request, AccessControlService $access)
    {
        abort_unless($access->allows($request, 'products.hpp.view'), 403);
        $request->validate(['included' => 'required|boolean']);

        Setting::updateOrCreate(
            ['user_id' => $request->user()->id, 'key' => self::INVENTORY_INCLUSION_SETTING],
            ['value' => ['included' => $request->boolean('included')]],
        );

        return response()->noContent();
    }

    public function storeAccount(Request $request)
    {
        $validated = $this->validateAccount($request);
        $account = FinancialAccount::create([
            ...$validated,
            'user_id' => Auth::id(),
            'is_active' => true,
        ]);

        return response()->json(['status' => 'success', 'data' => $account], 201);
    }

    public function integrateMarketplaceEscrow(MarketplaceEscrowSnapshotService $escrowSnapshotService)
    {
        $user = Auth::user();
        if (! $user->stores()->exists()) {
            throw ValidationException::withMessages([
                'integration' => 'Hubungkan setidaknya satu toko sebelum mengintegrasikan escrow.',
            ]);
        }

        $account = FinancialAccount::firstOrNew(
            [
                'user_id' => $user->id,
                'source_type' => 'marketplace_escrow',
            ],
            [
                'name' => 'Escrow Marketplace',
                'category' => 'cash',
                'subtype' => 'marketplace',
                'balance' => 0,
                'notes' => 'Escrow pesanan aktif marketplace. Tidak termasuk saldo penjual.',
                'is_active' => true,
            ],
        );
        $wasRecentlyCreated = ! $account->exists;
        $this->queueEscrowRefresh($account, $escrowSnapshotService);

        return response()->json([
            'status' => 'success',
            'data' => $account->fresh(),
            'created' => $wasRecentlyCreated,
        ], 202);
    }

    public function updateAccount(Request $request, int $id)
    {
        $account = $this->account($id);
        if ($account->source_type) {
            throw ValidationException::withMessages([
                'account' => 'Portofolio terintegrasi diperbarui otomatis dan tidak dapat diedit manual.',
            ]);
        }
        $attributes = $request->isMethod('PATCH')
            ? $request->validate(['balance' => self::ACCOUNT_BALANCE_RULE])
            : $this->validateAccount($request);
        $account->update($attributes);

        return response()->json(['status' => 'success', 'data' => $account->fresh()]);
    }

    public function destroyAccount(int $id)
    {
        $this->account($id)->delete();

        return response()->json(['status' => 'success']);
    }

    public function storeObligation(Request $request)
    {
        $obligation = FinancialObligation::create([
            ...$this->validateObligation($request),
            'user_id' => Auth::id(),
        ]);

        return response()->json(['status' => 'success', 'data' => $obligation], 201);
    }

    public function updateObligation(Request $request, int $id)
    {
        $obligation = $this->obligation($id);
        $obligation->update($this->validateObligation($request));

        return response()->json(['status' => 'success', 'data' => $obligation->fresh()]);
    }

    public function destroyObligation(int $id)
    {
        $this->obligation($id)->delete();

        return response()->json(['status' => 'success']);
    }

    public function storeTransfer(Request $request)
    {
        $validated = $request->validate([
            'source_account_id' => 'required|integer',
            'destination_account_id' => 'required|integer|different:source_account_id',
            'amount' => 'required|numeric|min:0.01|max:999999999999|decimal:0,2',
            'fee' => 'required|numeric|min:0|max:999999999999|decimal:0,2',
            'occurred_at' => 'required|date|before_or_equal:now',
            'request_key' => 'required|uuid',
        ]);

        $transfer = DB::transaction(function () use ($validated) {
            // Lock both accounts in a stable order, including opposite-direction transfers.
            $accounts = FinancialAccount::query()->where('user_id', Auth::id())
                ->whereIn('id', [$validated['source_account_id'], $validated['destination_account_id']])
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            foreach (['source_account_id', 'destination_account_id'] as $field) {
                $account = $accounts->get($validated[$field]);
                if (! $account || ! $account->is_active || $account->category !== 'cash' || $account->source_type) {
                    throw ValidationException::withMessages([
                        $field => 'Pilih akun kas aktif milik Anda yang tidak terintegrasi otomatis.',
                    ]);
                }
            }

            $existing = FinancialTransfer::where('user_id', Auth::id())
                ->where('request_key', $validated['request_key'])->first();
            if ($existing) {
                if ((int) $existing->source_account_id !== (int) $validated['source_account_id']
                    || (int) $existing->destination_account_id !== (int) $validated['destination_account_id']
                    || (string) $existing->amount !== number_format((float) $validated['amount'], 2, '.', '')
                    || (string) $existing->fee !== number_format((float) $validated['fee'], 2, '.', '')) {
                    throw ValidationException::withMessages(['request_key' => 'Permintaan ini sudah digunakan untuk transfer lain.']);
                }

                return $existing;
            }

            $source = $accounts[$validated['source_account_id']];
            $destination = $accounts[$validated['destination_account_id']];
            $amount = (int) round((float) $validated['amount'] * 100);
            $fee = (int) round((float) $validated['fee'] * 100);
            $sourceBalance = (int) round((float) $source->balance * 100);
            if ($sourceBalance < $amount + $fee) {
                throw ValidationException::withMessages(['amount' => 'Saldo sumber tidak cukup untuk nominal dan biaya transfer.']);
            }

            $source->update(['balance' => ($sourceBalance - $amount - $fee) / 100]);
            $destination->update(['balance' => ((int) round((float) $destination->balance * 100) + $amount) / 100]);

            return FinancialTransfer::create([
                ...$validated, 'user_id' => Auth::id(),
                'source_name' => $source->name, 'destination_name' => $destination->name,
            ]);
        });

        return response()->json(['status' => 'success', 'data' => $transfer], 201);
    }

    public function storeTransaction(Request $request)
    {
        $validated = $this->validateTransaction($request);
        $transaction = DB::transaction(function () use ($validated) {
            $account = $this->transactionAccount($validated['financial_account_id'] ?? null, true);
            $transaction = CashflowTransaction::create([
                ...$validated,
                'user_id' => Auth::id(),
            ]);
            $this->applyToBalance($account, $transaction->direction, (float) $transaction->amount);

            return $transaction;
        });

        return response()->json(['status' => 'success', 'data' => $transaction->load('account')], 201);
    }

    public function updateTransaction(Request $request, int $id)
    {
        $validated = $this->validateTransaction($request);
        $transaction = DB::transaction(function () use ($validated, $id) {
            $transaction = CashflowTransaction::query()
                ->where('user_id', Auth::id())
                ->whereNull('manual_order_id')
                ->lockForUpdate()
                ->findOrFail($id);
            $oldAccount = $this->transactionAccount($transaction->financial_account_id, true);
            $this->applyToBalance($oldAccount, $transaction->direction, -(float) $transaction->amount);

            $newAccount = $this->transactionAccount($validated['financial_account_id'] ?? null, true);
            $transaction->update($validated);
            $this->applyToBalance($newAccount, $transaction->direction, (float) $transaction->amount);

            return $transaction;
        });

        return response()->json(['status' => 'success', 'data' => $transaction->load('account')]);
    }

    public function destroyTransaction(int $id)
    {
        DB::transaction(function () use ($id) {
            $transaction = CashflowTransaction::query()
                ->where('user_id', Auth::id())
                ->whereNull('manual_order_id')
                ->lockForUpdate()
                ->findOrFail($id);
            $account = $this->transactionAccount($transaction->financial_account_id, true);
            $this->applyToBalance($account, $transaction->direction, -(float) $transaction->amount);
            $transaction->delete();
        });

        return response()->json(['status' => 'success']);
    }

    private function validateAccount(Request $request): array
    {
        return $request->validate([
            'name' => 'required|string|max:100',
            'category' => 'required|in:cash,asset',
            'subtype' => 'required|in:cash,bank,ewallet,marketplace,investment,property,other_asset',
            'balance' => self::ACCOUNT_BALANCE_RULE,
            'notes' => 'nullable|string|max:1000',
        ]);
    }

    private function validateObligation(Request $request): array
    {
        return $request->validate([
            'kind' => 'required|in:debt,receivable',
            'title' => 'required|string|max:150',
            'counterparty' => 'nullable|string|max:150',
            'amount' => 'required|numeric|min:0.01|max:999999999999999999',
            'due_date' => 'nullable|date_format:Y-m-d',
            'status' => 'required|in:open,settled',
            'notes' => 'nullable|string|max:1000',
        ]);
    }

    private function validateTransaction(Request $request): array
    {
        return $request->validate([
            'financial_account_id' => 'nullable|integer',
            'direction' => 'required|in:income,expense',
            'category' => 'nullable|string|max:100',
            'description' => 'required|string|max:180',
            'amount' => 'required|numeric|min:0.01|max:999999999999999999',
            'occurred_at' => 'required|date',
            'notes' => 'nullable|string|max:1000',
        ]);
    }

    private function account(int $id): FinancialAccount
    {
        return FinancialAccount::where('user_id', Auth::id())->findOrFail($id);
    }

    private function obligation(int $id): FinancialObligation
    {
        return FinancialObligation::where('user_id', Auth::id())->findOrFail($id);
    }

    private function transactionAccount(?int $id, bool $lock = false): ?FinancialAccount
    {
        if (! $id) {
            return null;
        }

        $query = FinancialAccount::query()->where('user_id', Auth::id());
        if ($lock) {
            $query->lockForUpdate();
        }

        $account = $query->findOrFail($id);
        if ($account->source_type) {
            throw ValidationException::withMessages([
                'financial_account_id' => 'Portofolio terintegrasi tidak dapat digunakan untuk transaksi manual.',
            ]);
        }

        return $account;
    }

    private function applyToBalance(?FinancialAccount $account, string $direction, float $amount): void
    {
        if (! $account) {
            return;
        }

        $delta = $direction === 'income' ? $amount : -$amount;
        $account->balance = (float) $account->balance + $delta;
        $account->save();
    }

    private function queueEscrowRefresh(
        FinancialAccount $account,
        MarketplaceEscrowSnapshotService $snapshotService,
    ): void {
        $snapshotService->markQueued($account);

        RefreshMarketplaceEscrowSnapshotJob::dispatch($account->user_id, $account->id)
            ->onQueue('default');
    }
}
