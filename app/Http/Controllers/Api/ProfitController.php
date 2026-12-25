<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MarketplaceAdSpend;
use App\Models\Order;
use App\Services\MarketplaceEscrowSnapshotService;
use App\Services\OrderEscrowService;
use App\Services\OrderProfitService;
use App\Services\ProfitAnalyticsService;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\ValidationException;

class ProfitController extends Controller
{
    public function index(
        Request $request,
        OrderEscrowService $escrowService,
        OrderProfitService $profitService,
        MarketplaceEscrowSnapshotService $escrowSnapshotService,
        ProfitAnalyticsService $profitAnalyticsService,
    ) {
        $request->validate([
            'analytics_period' => 'nullable|in:today,date,range,last_3_days,last_7_days,last_14_days,last_30_days,last_60_days,last_90_days,month,year',
            'analytics_date' => 'nullable|date_format:Y-m-d',
            'analytics_start' => 'nullable|date_format:Y-m-d',
            'analytics_end' => 'nullable|date_format:Y-m-d',
            'analytics_month' => 'nullable|date_format:Y-m',
            'analytics_year' => 'nullable|integer|min:2000|max:2100',
            'include_analytics' => 'nullable|boolean',
            'include_realtime' => 'nullable|boolean',
            'store_id' => 'nullable|integer',
        ]);

        $user = Auth::user();
        $allStores = $user->stores()->whereIn('id', app(\App\Services\PlanAccess::class)->activeStoreIds($user))->orderBy('store_name')->get();
        $selectedStoreId = $request->filled('store_id') ? (int) $request->query('store_id') : null;

        if ($selectedStoreId !== null && ! $allStores->contains('id', $selectedStoreId)) {
            throw ValidationException::withMessages([
                'store_id' => 'Toko yang dipilih tidak tersedia.',
            ]);
        }

        $analyticsStores = $selectedStoreId === null
            ? $allStores
            : $allStores->where('id', $selectedStoreId)->values();
        $allStoreIds = $allStores->pluck('id');
        $analyticsStoreIds = $analyticsStores->pluck('id');
        $includeAnalytics = filter_var($request->query('include_analytics', true), FILTER_VALIDATE_BOOLEAN);
        $includeRealtime = filter_var($request->query('include_realtime', true), FILTER_VALIDATE_BOOLEAN);

        $response = [
            'store_options' => $allStores->map(fn ($store) => [
                'id' => $store->id,
                'store_name' => $store->store_name,
                'platform' => $store->platform,
            ])->values(),
            'selected_store_id' => $selectedStoreId,
        ];

        $includePerluDikirim = filter_var($request->query('include_perlu_dikirim', true), FILTER_VALIDATE_BOOLEAN);
        $includeDikirim = filter_var($request->query('include_dikirim', true), FILTER_VALIDATE_BOOLEAN);
        $includeReturn = filter_var($request->query('include_return', false), FILTER_VALIDATE_BOOLEAN);

        if ($includeRealtime) {
            $realtimeOrders = Order::with(['returns', 'packages', 'orderProducts', 'store'])
                ->whereIn('store_id', $allStoreIds)
                ->whereIn('order_status', $escrowService->realtimeStatuses())
                ->orderByDesc('order_time')
                ->get();
            $realtimeFinancialSummaries = $profitService->summaries($realtimeOrders);
            $includedCategories = array_keys(array_filter([
                OrderEscrowService::CATEGORY_NEEDS_SHIPPING => $includePerluDikirim,
                OrderEscrowService::CATEGORY_SHIPPED => $includeDikirim,
                OrderEscrowService::CATEGORY_RETURN_CANCEL => $includeReturn,
            ]));
            $realtimeSnapshot = $escrowSnapshotService->summarize(
                $allStores,
                $realtimeOrders,
                $includedCategories,
                $realtimeFinancialSummaries,
            );
            $escrowStores = $realtimeSnapshot['stores']->keyBy('store_id');

            $storeSummaries = $allStores->map(function ($store) use (
                $realtimeOrders,
                $escrowService,
                $escrowSnapshotService,
                $realtimeFinancialSummaries,
                $includedCategories,
                $escrowStores,
            ) {
                $storeOrders = $realtimeOrders->where('store_id', $store->id);
                $activeIncludedOrders = $storeOrders->filter(function (Order $order) use ($escrowService, $includedCategories) {
                    $category = $escrowService->category($order);

                    return $category !== null && in_array($category, $includedCategories, true);
                });
                $includedOrders = $activeIncludedOrders->reject(
                    fn (Order $order) => $escrowSnapshotService->hasEnteredSellerBalance($order),
                );
                $includedFinance = $includedOrders->map(
                    fn (Order $order) => $realtimeFinancialSummaries->get($order->id),
                )->filter();
                $escrowStore = $escrowStores->get($store->id);
                $escrowAmount = (float) ($escrowStore['amount'] ?? 0);
                $hppAmount = (float) $includedFinance->sum('hpp_amount');

                return [
                    'id' => $store->id,
                    'store_name' => $store->store_name,
                    'platform' => $store->platform,
                    'escrow' => $escrowAmount,
                    'hpp' => $hppAmount,
                    'profit' => $escrowAmount - $hppAmount,
                    'included_order_count' => (int) ($escrowStore['order_count'] ?? 0),
                    'active_order_count' => (int) ($escrowStore['active_order_count'] ?? 0),
                    'settled_order_count' => (int) ($escrowStore['settled_order_count'] ?? 0),
                    'missing_hpp_order_count' => $includedFinance->where('has_missing_hpp', true)->count(),
                    'status_counts' => $escrowStore['status_counts'] ?? [],
                    'status_escrow' => $escrowStore['status_escrow'] ?? [],
                ];
            });

            $totalEscrowAmount = $realtimeSnapshot['total'];
            $totalHppAmount = (float) $storeSummaries->sum('hpp');
            $totalProfitAmount = (float) $storeSummaries->sum('profit');
            $totalOrderCount = $realtimeSnapshot['order_count'];

            if ($includePerluDikirim && $includeDikirim && ! $includeReturn) {
                $escrowSnapshotService->storeExistingAccountSnapshot($user, $realtimeSnapshot);
            }

            $storeSummaries = $storeSummaries
                ->map(function (array $store) use ($totalEscrowAmount) {
                    $store['percent'] = $totalEscrowAmount > 0
                        ? round(($store['escrow'] / $totalEscrowAmount) * 100, 1)
                        : 0;

                    return $store;
                })
                ->sortByDesc('escrow')
                ->values();

            $response = array_merge($response, [
                'total_escrow_amount' => $totalEscrowAmount,
                'total_hpp_amount' => $totalHppAmount,
                'total_profit_amount' => $totalProfitAmount,
                'total_order_count' => $totalOrderCount,
                'total_active_order_count' => (int) $realtimeSnapshot['active_order_count'],
                'total_settled_order_count' => (int) $realtimeSnapshot['settled_order_count'],
                'missing_hpp_order_count' => (int) $storeSummaries->sum('missing_hpp_order_count'),
                'stores' => $storeSummaries,
            ]);

            unset($realtimeOrders, $realtimeFinancialSummaries);
            gc_collect_cycles();
        }

        if ($includeAnalytics) {
            $analyticsPeriod = $this->resolveAnalyticsPeriod($request);
            $analyticsDayCount = (int) floor(
                $analyticsPeriod['start']->copy()->startOfDay()->diffInDays(
                    $analyticsPeriod['end']->copy()->startOfDay(),
                ),
            ) + 1;
            $chunkAnalytics = $analyticsPeriod['key'] === 'year' || $analyticsDayCount >= 14;
            $adStoreCount = $analyticsStores->filter(fn ($store) => in_array(
                strtolower((string) $store->platform),
                ['shopee', 'tiktokshop'],
                true,
            ))->count();

            if ($chunkAnalytics) {
                $response['analytics'] = $this->chunkedAnalytics(
                    $user->id,
                    $analyticsStoreIds,
                    $analyticsPeriod,
                    $escrowService,
                    $profitService,
                    $profitAnalyticsService,
                    $adStoreCount,
                );
            } else {
                $analyticsOrders = $this->analyticsOrders(
                    $analyticsStoreIds,
                    $analyticsPeriod['start'],
                    $analyticsPeriod['end'],
                    $escrowService->profitAnalyticsStatuses(),
                );
                $analyticsFinancialOrders = $analyticsOrders->reject(
                    fn (Order $order) => $escrowService->hasReturnOrFailedDelivery($order),
                );
                $analyticsFinancialSummaries = $profitService->summaries($analyticsFinancialOrders);
                $analyticsAdSpends = $this->analyticsAdSpends(
                    $user->id,
                    $analyticsStoreIds,
                    $analyticsPeriod['start'],
                    $analyticsPeriod['end'],
                );
                $response['analytics'] = $profitAnalyticsService->build(
                    $analyticsOrders,
                    $analyticsFinancialSummaries,
                    $analyticsPeriod,
                    $analyticsAdSpends,
                    $adStoreCount,
                );
            }
        }

        return response()->json($response);
    }

    public function breakdown(
        Request $request,
        OrderEscrowService $escrowService,
        OrderProfitService $profitService,
        ProfitAnalyticsService $profitAnalyticsService,
    ) {
        $validated = $request->validate([
            'bucket' => 'required|string',
            'granularity' => 'required|in:day,month',
            'store_id' => 'nullable|integer',
        ]);
        $user = Auth::user();
        $allStores = $user->stores()->whereIn('id', app(\App\Services\PlanAccess::class)->activeStoreIds($user))->orderBy('store_name')->get();
        $selectedStoreId = $request->filled('store_id') ? (int) $request->query('store_id') : null;

        if ($selectedStoreId !== null && ! $allStores->contains('id', $selectedStoreId)) {
            throw ValidationException::withMessages([
                'store_id' => 'Toko yang dipilih tidak tersedia.',
            ]);
        }

        $stores = $selectedStoreId === null
            ? $allStores
            : $allStores->where('id', $selectedStoreId)->values();
        $period = $this->breakdownPeriod($validated['bucket'], $validated['granularity']);
        $orders = $this->analyticsOrders(
            $stores->pluck('id'),
            $period['start'],
            $period['end'],
            $escrowService->profitAnalyticsStatuses(),
        );
        $financialSummaries = $profitService->summaries($orders);
        $adSpends = $this->analyticsAdSpends(
            $user->id,
            $stores->pluck('id'),
            $period['start'],
            $period['end'],
            true,
        );

        return response()->json($profitAnalyticsService->breakdown(
            $orders,
            $financialSummaries,
            $period,
            $adSpends,
        ));
    }

    /**
     * @return array{key: string, start: Carbon, end: Carbon, granularity: string}
     */
    private function resolveAnalyticsPeriod(Request $request): array
    {
        $timezone = 'Asia/Jakarta';
        $today = now($timezone)->startOfDay();
        $key = (string) $request->query('analytics_period', 'last_3_days');

        [$start, $end, $granularity] = match ($key) {
            'today' => [$today->copy(), $today->copy()->endOfDay(), 'day'],
            'date' => $this->singleDayPeriod(
                (string) ($request->query('analytics_date') ?: $today->toDateString()),
                $timezone,
            ),
            'range' => $this->customRangePeriod($request, $timezone),
            'last_3_days' => [$today->copy()->subDays(2), $today->copy()->endOfDay(), 'day'],
            'last_7_days' => [$today->copy()->subDays(6), $today->copy()->endOfDay(), 'day'],
            'last_14_days' => [$today->copy()->subDays(13), $today->copy()->endOfDay(), 'day'],
            'last_30_days' => [$today->copy()->subDays(29), $today->copy()->endOfDay(), 'day'],
            'last_60_days' => [$today->copy()->subDays(59), $today->copy()->endOfDay(), 'day'],
            'last_90_days' => [$today->copy()->subDays(89), $today->copy()->endOfDay(), 'day'],
            'month' => $this->monthPeriod(
                (string) ($request->query('analytics_month') ?: $today->format('Y-m')),
                $timezone,
            ),
            'year' => $this->yearPeriod(
                (int) ($request->query('analytics_year') ?: $today->year),
                $timezone,
            ),
            default => [$today->copy()->subDays(2), $today->copy()->endOfDay(), 'day'],
        };

        return compact('key', 'start', 'end', 'granularity');
    }

    /** @return array{Carbon, Carbon, string} */
    private function singleDayPeriod(string $date, string $timezone): array
    {
        $day = Carbon::createFromFormat('Y-m-d', $date, $timezone)->startOfDay();

        return [$day, $day->copy()->endOfDay(), 'day'];
    }

    /** @return array{Carbon, Carbon, string} */
    private function customRangePeriod(Request $request, string $timezone): array
    {
        $fallback = now($timezone)->startOfDay();
        $start = Carbon::createFromFormat(
            'Y-m-d',
            (string) ($request->query('analytics_start') ?: $fallback->copy()->subDays(29)->toDateString()),
            $timezone,
        )->startOfDay();
        $end = Carbon::createFromFormat(
            'Y-m-d',
            (string) ($request->query('analytics_end') ?: $fallback->toDateString()),
            $timezone,
        )->endOfDay();

        if ($start->greaterThan($end)) {
            throw ValidationException::withMessages([
                'analytics_end' => 'Tanggal akhir harus sama atau setelah tanggal mulai.',
            ]);
        }

        if ($start->diffInDays($end) > 366) {
            throw ValidationException::withMessages([
                'analytics_end' => 'Rentang analitik maksimal 366 hari.',
            ]);
        }

        return [$start, $end, 'day'];
    }

    /** @return array{Carbon, Carbon, string} */
    private function monthPeriod(string $month, string $timezone): array
    {
        $start = Carbon::createFromFormat('Y-m-d', $month.'-01', $timezone)->startOfMonth();

        return [$start, $start->copy()->endOfMonth(), 'day'];
    }

    /** @return array{Carbon, Carbon, string} */
    private function yearPeriod(int $year, string $timezone): array
    {
        $start = Carbon::create($year, 1, 1, 0, 0, 0, $timezone)->startOfYear();
        $end = $start->copy()->endOfYear();
        $today = now($timezone);

        if ($year === (int) $today->year) {
            $end = $today->copy()->endOfDay();
        }

        return [$start, $end, 'month'];
    }

    private function breakdownPeriod(string $bucket, string $granularity): array
    {
        $timezone = 'Asia/Jakarta';

        try {
            $start = $granularity === 'month'
                ? Carbon::createFromFormat('Y-m-d', $bucket.'-01', $timezone)->startOfMonth()
                : Carbon::createFromFormat('Y-m-d', $bucket, $timezone)->startOfDay();
        } catch (\Throwable) {
            throw ValidationException::withMessages([
                'bucket' => 'Periode rincian tidak valid.',
            ]);
        }

        return [
            'key' => $bucket,
            'start' => $start,
            'end' => $granularity === 'month'
                ? $start->copy()->endOfMonth()
                : $start->copy()->endOfDay(),
            'granularity' => $granularity,
        ];
    }

    /** @param array<int, string> $saleStatuses */
    private function analyticsOrders(
        $storeIds,
        Carbon $start,
        Carbon $end,
        array $saleStatuses,
    ) {
        return Order::with(['returns.items', 'packages', 'orderProducts', 'store'])
            ->whereIn('store_id', $storeIds)
            ->where(function ($eligibilityQuery) use ($saleStatuses) {
                $eligibilityQuery->whereIn('order_status', $saleStatuses)
                    ->orWhereHas('returns')
                    ->orWhereHas('packages', fn ($packageQuery) => $packageQuery
                        ->where('normalized_logistics_status', 'DELIVERY_FAILED'));
            })
            ->where(function ($query) use ($start, $end) {
                $query->whereBetween('order_time', [$start, $end])
                    ->orWhereHas('returns', function ($returnQuery) use ($start, $end) {
                        $returnQuery->where(function ($dateQuery) use ($start, $end) {
                            $dateQuery->whereBetween('created_at_platform', [$start, $end])
                                ->orWhere(function ($fallbackQuery) use ($start, $end) {
                                    $fallbackQuery->whereNull('created_at_platform')
                                        ->whereBetween('created_at', [$start, $end]);
                                });
                        });
                    })
                    ->orWhereHas('packages', function ($packageQuery) use ($start, $end) {
                        $packageQuery->where('normalized_logistics_status', 'DELIVERY_FAILED')
                            ->where(function ($dateQuery) use ($start, $end) {
                                $dateQuery->whereBetween('failed_at', [$start, $end])
                                    ->orWhere(function ($fallbackQuery) use ($start, $end) {
                                        $fallbackQuery->whereNull('failed_at')
                                            ->whereBetween('updated_at', [$start, $end]);
                                    });
                            });
                    });
            })
            ->orderBy('order_time')
            ->get();
    }

    private function analyticsAdSpends(
        int $userId,
        $storeIds,
        Carbon $start,
        Carbon $end,
        bool $includeCampaigns = false,
    ) {
        return MarketplaceAdSpend::query()
            ->with($includeCampaigns ? ['store', 'campaigns'] : ['store'])
            ->where('user_id', $userId)
            ->whereIn('store_id', $storeIds)
            ->whereDate('spend_date', '>=', $start->toDateString())
            ->whereDate('spend_date', '<=', $end->toDateString())
            ->orderBy('spend_date')
            ->get();
    }

    /**
     * Build longer analytics ranges in bounded chunks so PHP-FPM never needs
     * to hydrate all orders, products, returns, and packages at once.
     *
     * @param  array{key: string, start: Carbon, end: Carbon, granularity: string}  $period
     */
    private function chunkedAnalytics(
        int $userId,
        $storeIds,
        array $period,
        OrderEscrowService $escrowService,
        OrderProfitService $profitService,
        ProfitAnalyticsService $profitAnalyticsService,
        int $adStoreCount,
    ): array {
        $points = collect();
        $platformsIncluded = collect();
        $syncedRecords = 0;
        $lastSyncedAt = null;
        $coverageComplete = $adStoreCount > 0;
        $monthly = $period['granularity'] === 'month';
        $cursor = $monthly
            ? $period['start']->copy()->startOfMonth()
            : $period['start']->copy()->startOfDay();

        while ($cursor->lessThanOrEqualTo($period['end'])) {
            $chunkStart = $monthly
                ? $cursor->copy()->startOfMonth()->max($period['start'])
                : $cursor->copy()->startOfDay()->max($period['start']);
            $chunkEnd = $monthly
                ? $cursor->copy()->endOfMonth()->min($period['end'])
                : $cursor->copy()->addDays(6)->endOfDay()->min($period['end']);
            $chunkPeriod = [
                'key' => $period['key'],
                'start' => $chunkStart,
                'end' => $chunkEnd,
                'granularity' => $period['granularity'],
            ];
            $orders = $this->analyticsOrders(
                $storeIds,
                $chunkStart,
                $chunkEnd,
                $escrowService->profitAnalyticsStatuses(),
            );
            $financialOrders = $orders->reject(
                fn (Order $order) => $escrowService->hasReturnOrFailedDelivery($order),
            );
            $financialSummaries = $profitService->summaries($financialOrders);
            $adSpends = $this->analyticsAdSpends($userId, $storeIds, $chunkStart, $chunkEnd);
            $chunk = $profitAnalyticsService->build(
                $orders,
                $financialSummaries,
                $chunkPeriod,
                $adSpends,
                $adStoreCount,
            );

            $points = $points->concat($chunk['points']);
            $platformsIncluded = $platformsIncluded
                ->concat($chunk['ad_spend']['platforms_included'])
                ->unique()
                ->values();
            $syncedRecords += (int) $chunk['ad_spend']['synced_records'];
            $coverageComplete = $coverageComplete && (bool) $chunk['ad_spend']['coverage_complete'];
            if ($chunk['ad_spend']['last_synced_at']
                && ($lastSyncedAt === null || $chunk['ad_spend']['last_synced_at'] > $lastSyncedAt)) {
                $lastSyncedAt = $chunk['ad_spend']['last_synced_at'];
            }

            unset($orders, $financialOrders, $financialSummaries, $adSpends, $chunk);
            gc_collect_cycles();

            $monthly
                ? $cursor->addMonthNoOverflow()->startOfMonth()
                : $cursor->addDays(7)->startOfDay();
        }

        return [
            'period' => $period['key'],
            'start_date' => $period['start']->toDateString(),
            'end_date' => $period['end']->toDateString(),
            'granularity' => $period['granularity'],
            'totals' => [
                'order_count' => (int) $points->sum('order_count'),
                'correction_count' => 0,
                'potential_adjustment_count' => (int) $points->sum('potential_adjustment_count'),
                'estimated_escrow_count' => (int) $points->sum('estimated_escrow_count'),
                'hpp_amount' => (float) $points->sum('hpp_amount'),
                'escrow_amount' => (float) $points->sum('escrow_amount'),
                'gross_profit_amount' => (float) $points->sum('gross_profit_amount'),
                'correction_profit_amount' => 0.0,
                'ad_spend_amount' => (float) $points->sum('ad_spend_amount'),
                'profit_amount' => (float) $points->sum('profit_amount'),
            ],
            'points' => $points->values(),
            'ad_spend' => [
                'available' => $syncedRecords > 0,
                'amount' => (float) $points->sum('ad_spend_amount'),
                'platforms_included' => $platformsIncluded->all(),
                'platforms_pending' => collect(['Shopee', 'Tiktokshop'])
                    ->reject(fn (string $platform) => $platformsIncluded->contains($platform))
                    ->values()
                    ->all(),
                'is_partial' => $platformsIncluded->count() < 2,
                'coverage_complete' => $coverageComplete,
                'synced_records' => $syncedRecords,
                'last_synced_at' => $lastSyncedAt,
            ],
        ];
    }
}
