<?php

namespace App\Jobs;

use App\Models\Order;
use App\Models\Store;
use App\Services\OrderEscrowService;
use App\Services\ShopeeEscrowAmountResolver;
use App\Services\ShopeeEscrowReturnService;
use App\Services\ShopeeService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;

class SyncShopeeEscrowJob implements ShouldBeUnique, ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public $tries = 3;

    public $timeout = 60;

    public $uniqueFor = 900;

    public function __construct(
        protected int $storeId,
        protected string $orderSn
    ) {}

    public function uniqueId(): string
    {
        return "{$this->storeId}:{$this->orderSn}";
    }

    public function backoff(): array
    {
        return [60, 300, 900];
    }

    public function handle(
        ShopeeService $shopee,
        ShopeeEscrowAmountResolver $resolver,
        ShopeeEscrowReturnService $returnService,
    ): void {
        $store = Store::query()
            ->whereKey($this->storeId)
            ->whereRaw('LOWER(platform) = ?', ['shopee'])
            ->first();

        $order = Order::query()
            ->with(['returns', 'packages'])
            ->where('store_id', $this->storeId)
            ->where('order_sn', $this->orderSn)
            ->first();

        if (! $store || ! $order || ! $store->isWithinPlan()) {
            Log::warning('Shopee escrow sync skipped because store or order was not found', [
                'store_id' => $this->storeId,
                'order_sn' => $this->orderSn,
            ]);

            return;
        }

        $response = $shopee->getEscrowDetail($store, $this->orderSn);
        $escrow = $response['response'] ?? [];
        $income = $escrow['order_income'] ?? null;
        $returnService->sync($order, $escrow);

        if (! is_array($income) || $income === []) {
            Log::warning('Shopee escrow detail is not available from the platform', [
                'store_id' => $this->storeId,
                'order_sn' => $this->orderSn,
                'error' => $response['error'] ?? null,
                'message' => $response['message'] ?? null,
                'request_id' => $response['request_id'] ?? null,
            ]);

            return;
        }

        $allowTerminalZero = app(OrderEscrowService::class)
            ->hasReturnOrFailedDelivery($order);

        $order->update($resolver->updates(
            $order,
            $income,
            $escrow,
            $allowTerminalZero,
        ));
    }
}
