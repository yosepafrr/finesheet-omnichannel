<?php

namespace App\Jobs;

use App\Models\Order;
use App\Models\Store;
use App\Services\OrderEscrowService;
use App\Services\TiktokEscrowAmountResolver;
use App\Services\TiktokService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SyncTiktokEscrowJob implements ShouldBeUnique, ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public $tries = 3;

    public $timeout = 60;

    public $uniqueFor = 3600;

    protected $storeId;

    protected $orderId;

    protected $status;

    protected $fallbackSalePrice;

    protected $statementOnly = false;

    // Retained so jobs serialized before this release can still be decoded.
    protected $originalTotalProductPrice;

    /**
     * Create a new job instance.
     */
    public function __construct($storeId, $orderId, $status, $fallbackSalePrice = 0, $statementOnly = false)
    {
        $this->storeId = $storeId;
        $this->orderId = $orderId;
        $this->status = $status;
        $this->fallbackSalePrice = $fallbackSalePrice;
        $this->statementOnly = (bool) $statementOnly;
        $this->originalTotalProductPrice = null;
    }

    public function uniqueId(): string
    {
        return implode(':', [
            $this->storeId,
            $this->orderId,
            strtoupper((string) $this->status),
        ]);
    }

    public function backoff(): array
    {
        return [60, 300, 900];
    }

    /**
     * Execute the job.
     */
    public function handle(
        TiktokService $tiktok,
        TiktokEscrowAmountResolver $resolver,
        OrderEscrowService $escrowService,
    ): void {
        $store = Store::find($this->storeId);
        if (! $store || $store->platform !== 'Tiktokshop' || ! $store->isWithinPlan()) {
            Log::warning('TikTok Escrow Sync Failed: Store not found or invalid', ['store_id' => $this->storeId]);

            return;
        }

        $orderModel = Order::query()
            ->where('store_id', $store->id)
            ->where('platform', 'Tiktokshop')
            ->where('order_sn', $this->orderId)
            ->first();
        if (! $orderModel) {
            Log::warning('TikTok Escrow Sync Failed: Order not found in DB', ['order_id' => $this->orderId]);

            return;
        }

        $tiktok->ensureValidToken($store);

        $financeResult = null;
        $financeResponse = null;
        $currentStatus = strtoupper((string) ($orderModel->order_status ?: $this->status));

        try {
            if ($resolver->shouldTryStatement($currentStatus)) {
                $financeResponse = $tiktok->getStatementTransaction($store, $this->orderId);
                $financeResult = $resolver->settled($financeResponse);
            }

            // Direct/manual syncs can still fall back to the shop-wide unsettled
            // list. Batch reconciliation has already fetched that list once.
            if ($financeResult === null && ! $this->statementOnly && ! TiktokEscrowAmountResolver::isSettled($orderModel->fee_details)) {
                $financeResponse = $tiktok->getUnsettledTransaction($store, $this->orderId);
                $financeResult = $resolver->unsettled($financeResponse, (string) $this->orderId);
            }
        } catch (\Throwable $e) {
            Log::error('TikTok Escrow Sync Error', [
                'order_id' => $this->orderId,
                'message' => $e->getMessage(),
            ]);

            throw $e;
        }

        DB::transaction(function () use ($orderModel, $resolver, $escrowService, $financeResult, $financeResponse) {
            $order = Order::query()->with(['orderProducts', 'returns', 'packages'])
                ->lockForUpdate()
                ->find($orderModel->id);

            // The statement may have been saved by another worker during the API request.
            if (! $order || (TiktokEscrowAmountResolver::isSettled($order->fee_details)
                && ! TiktokEscrowAmountResolver::isSettled($financeResult['details'] ?? null))) {
                return;
            }

            $existingFeeDetails = $order->fee_details;
            $hasValidExistingAmount = $resolver->hasValidStoredAmount($existingFeeDetails, $order->escrow_amount);
            if ($financeResult !== null) {
                $escrowAmount = $resolver->amountForOrder(
                    $order,
                    (float) $financeResult['amount'],
                    $escrowService->hasReturnOrFailedDelivery($order),
                );
            } else {
                // Older workers could attach an empty statement to an existing estimate.
                $keepStoredAmount = $hasValidExistingAmount
                    || (($existingFeeDetails['source'] ?? null) === 'settled' && is_numeric($order->escrow_amount));
                $escrowAmount = $keepStoredAmount
                    ? (float) $order->escrow_amount
                    : $resolver->fallbackForOrder($order);

                if (! $keepStoredAmount && $escrowAmount <= 0 && is_numeric($this->fallbackSalePrice)) {
                    $escrowAmount = (float) $this->fallbackSalePrice;
                }

                Log::warning('TikTok finance data is not available; keeping the best fallback', [
                    'order_id' => $this->orderId,
                    'response_code' => $financeResponse['code'] ?? null,
                    'response_message' => $financeResponse['message'] ?? null,
                ]);
            }

            $updates = [
                'escrow_amount' => $escrowAmount,
                'fee_details' => $financeResult['details'] ?? ($hasValidExistingAmount ? $existingFeeDetails : null),
            ];

            $saleEscrowSnapshot = $resolver->saleSnapshot($order, $financeResult);
            if ($saleEscrowSnapshot !== null) {
                $updates['sale_escrow_amount'] = $saleEscrowSnapshot;
                $updates['sale_escrow_source'] = 'platform_api';
                $updates['sale_escrow_is_estimated'] = false;
                $updates['sale_escrow_sample_size'] = 0;
                $updates['sale_escrow_ratio'] = null;
            }

            $order->update($updates);

            Log::info('TikTok Escrow Synced', [
                'order_id' => $this->orderId,
                'status' => strtoupper((string) ($order->order_status ?: $this->status)),
                'source' => $order->fee_details['source'] ?? 'sale_price_fallback',
                'final_escrow' => $escrowAmount,
            ]);
        });
    }
}
