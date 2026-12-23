<?php

namespace App\Services;

use App\Models\Order;

class TiktokEscrowAmountResolver
{
    private const PROVISIONAL_ZERO_STATUSES = [
        'READY_TO_SHIP',
        'PROCESSED',
        'AWAITING_SHIPMENT',
        'AWAITING_COLLECTION',
        'SHIPPED',
        'IN_TRANSIT',
        'TO_CONFIRM_RECEIVE',
        'DELIVERED',
    ];

    public function shouldTryStatement(?string $status): bool
    {
        return in_array(strtoupper((string) $status), ['DELIVERED', 'COMPLETED'], true);
    }

    public static function isSettled(?array $financeDetails): bool
    {
        if (strtolower(trim((string) ($financeDetails['source'] ?? ''))) !== 'settled') {
            return false;
        }

        $summary = $financeDetails['summary'] ?? [];
        $count = $summary['total_count'] ?? null;
        // TikTok returns a successful response with zero rows for some unpaid orders.
        if (is_numeric($count) && (int) $count === 0) {
            return false;
        }

        $amount = $summary['settlement_amount'] ?? null;
        if (is_numeric($amount) && ((float) $amount !== 0.0 || (int) $count > 0)) {
            return true;
        }

        foreach ($financeDetails['transactions'] ?? [] as $transaction) {
            if (is_array($transaction) && is_numeric($transaction['settlement_amount'] ?? null)) {
                return true;
            }
        }

        return false;
    }

    public function needsRefresh(
        ?array $financeDetails,
        ?string $status,
        $storedAmount = null,
        bool $allowTerminalZero = false,
    ): bool {
        if (! $allowTerminalZero
            && strtoupper((string) $status) === 'COMPLETED'
            && (! is_numeric($storedAmount) || (float) $storedAmount <= 0)) {
            return true;
        }

        if ($this->isProvisionalZeroStatus($status)
            && (! is_numeric($storedAmount) || (float) $storedAmount <= 0)) {
            return true;
        }

        if (! $this->hasValidStoredAmount($financeDetails, $storedAmount)) {
            return true;
        }

        return $this->shouldTryStatement($status)
            && ! self::isSettled($financeDetails);
    }

    public function hasValidStoredAmount(?array $financeDetails, $storedAmount): bool
    {
        if (empty($financeDetails) || ! is_numeric($storedAmount)) {
            return false;
        }

        $source = $financeDetails['source'] ?? null;
        if ($source === 'unsettled') {
            $amounts = $this->transactionAmounts(
                $financeDetails['transactions'] ?? [],
                'est_settlement_amount'
            );

            return $amounts !== []
                && abs(array_sum($amounts) - (float) $storedAmount) < 0.01;
        }

        if ($source === 'settled') {
            $settledAmount = $financeDetails['summary']['settlement_amount'] ?? null;

            return self::isSettled($financeDetails) && is_numeric($settledAmount)
                && abs((float) $settledAmount - (float) $storedAmount) < 0.01;
        }

        // Finance details saved by the previous implementation were a raw list.
        if (array_is_list($financeDetails)) {
            $amounts = $this->transactionAmounts($financeDetails, 'est_settlement_amount');
            if ($amounts === []) {
                $amounts = $this->transactionAmounts($financeDetails, 'settlement_amount');
            }

            return $amounts !== []
                && abs(array_sum($amounts) - (float) $storedAmount) < 0.01;
        }

        return false;
    }

    public function fallbackSalePrice(array $order): float
    {
        return array_reduce(
            $order['line_items'] ?? [],
            fn (float $total, array $item) => $total + $this->numericAmount($item['sale_price'] ?? null),
            0.0
        );
    }

    public function fallbackForOrder(Order $order): float
    {
        $rawFallback = $this->fallbackSalePrice($order->raw_data ?? []);
        if ($rawFallback > 0) {
            return $rawFallback;
        }

        return (float) $order->orderProducts->sum(
            fn ($item) => (float) $item->price * max(1, (int) $item->quantity_purchased)
        );
    }

    public function amountForOrder(
        Order $order,
        float $financeAmount,
        bool $allowTerminalZero = false,
    ): float {
        if ($financeAmount > 0 || $allowTerminalZero) {
            return $financeAmount;
        }

        if (is_numeric($order->escrow_amount) && (float) $order->escrow_amount > 0) {
            return (float) $order->escrow_amount;
        }

        if (is_numeric($order->sale_escrow_amount) && (float) $order->sale_escrow_amount > 0) {
            return (float) $order->sale_escrow_amount;
        }

        return $this->isProvisionalZeroStatus($order->order_status)
            ? $this->fallbackForOrder($order)
            : $financeAmount;
    }

    /** @param array{amount?: mixed, details?: array<string, mixed>}|null $financeResult */
    public function saleSnapshot(Order $order, ?array $financeResult): ?float
    {
        if (is_numeric($order->sale_escrow_amount)
            && (float) $order->sale_escrow_amount > 0) {
            return null;
        }

        if ($this->hasValidStoredAmount($order->fee_details, $order->escrow_amount)
            && is_numeric($order->escrow_amount)
            && (float) $order->escrow_amount > 0) {
            return (float) $order->escrow_amount;
        }

        $incomingAmount = $financeResult['amount'] ?? null;

        return is_numeric($incomingAmount) && (float) $incomingAmount > 0
            ? (float) $incomingAmount
            : null;
    }

    public function unsettled(array $response, string $orderId): ?array
    {
        if (($response['code'] ?? null) !== 0 || ! is_array($response['data'] ?? null)) {
            return null;
        }

        $data = $response['data'];
        $allTransactions = array_values(array_filter(
            $data['transactions'] ?? [],
            fn ($transaction) => is_array($transaction)
        ));
        $transactions = array_values(array_filter(
            $allTransactions,
            fn (array $transaction) => isset($transaction['order_id'])
                && (string) $transaction['order_id'] === $orderId
        ));

        // Some response variants omit order_id when exactly one filtered row is
        // returned. Never use the shop-wide aggregate for a multi-row response.
        if ($transactions === [] && count($allTransactions) === 1 && ! isset($allTransactions[0]['order_id'])) {
            $transactions = $allTransactions;
        }

        $amounts = $this->transactionAmounts($transactions, 'est_settlement_amount');
        if ($amounts === []) {
            return null;
        }

        return $this->result(
            array_sum($amounts),
            'unsettled',
            $data,
            $transactions
        );
    }

    public function settled(array $response): ?array
    {
        if (($response['code'] ?? null) !== 0 || ! is_array($response['data'] ?? null)) {
            return null;
        }

        $data = $response['data'];
        if (is_numeric($data['total_count'] ?? null) && (int) $data['total_count'] === 0) {
            return null;
        }

        $topLevelAmount = $this->hasNumericAmount($data, 'settlement_amount')
            ? $this->numericAmount($data['settlement_amount'])
            : null;

        if ($topLevelAmount !== null && $topLevelAmount > 0) {
            return $this->result(
                $topLevelAmount,
                'settled',
                $data,
                $data['sku_transactions'] ?? []
            );
        }

        $transactions = $data['statement_transactions'] ?? [];
        $amounts = $this->transactionAmounts($transactions, 'settlement_amount');

        if ($amounts !== []) {
            return $this->result(
                array_sum($amounts),
                'settled',
                $data,
                $transactions
            );
        }

        $skuTransactions = is_array($data['sku_transactions'] ?? null)
            ? $data['sku_transactions']
            : [];
        $skuAmounts = $this->transactionAmounts($skuTransactions, 'settlement_amount');
        if ($skuAmounts !== []) {
            return $this->result(
                array_sum($skuAmounts),
                'settled',
                $data,
                $skuTransactions
            );
        }

        return $topLevelAmount !== null && ($topLevelAmount !== 0.0 || (int) ($data['total_count'] ?? 0) > 0)
            ? $this->result($topLevelAmount, 'settled', $data, $skuTransactions)
            : null;
    }

    private function result(float $amount, string $source, array $data, array $transactions): array
    {
        return [
            'amount' => $amount,
            'details' => [
                'source' => $source,
                'summary' => array_diff_key($data, [
                    'transactions' => true,
                    'statement_transactions' => true,
                    'sku_transactions' => true,
                ]),
                'transactions' => $transactions,
            ],
        ];
    }

    private function isProvisionalZeroStatus(?string $status): bool
    {
        return in_array(strtoupper((string) $status), self::PROVISIONAL_ZERO_STATUSES, true);
    }

    private function hasNumericAmount(array $data, string $key): bool
    {
        return array_key_exists($key, $data) && is_numeric($data[$key]);
    }

    private function numericAmount($amount): float
    {
        return is_numeric($amount) ? (float) $amount : 0.0;
    }

    private function transactionAmounts(array $transactions, string $key): array
    {
        return array_values(array_map(
            'floatval',
            array_filter(
                array_map(
                    fn ($transaction) => is_array($transaction) ? ($transaction[$key] ?? null) : null,
                    $transactions
                ),
                fn ($amount) => is_numeric($amount)
            )
        ));
    }
}
