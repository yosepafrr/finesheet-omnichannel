<?php

namespace Tests\Unit;

use App\Models\Order;
use App\Models\OrderProduct;
use App\Services\TiktokEscrowAmountResolver;
use Illuminate\Support\Collection;
use PHPUnit\Framework\TestCase;

class TiktokEscrowAmountResolverTest extends TestCase
{
    private TiktokEscrowAmountResolver $resolver;

    protected function setUp(): void
    {
        parent::setUp();
        $this->resolver = new TiktokEscrowAmountResolver;
    }

    public function test_fallback_uses_the_sum_of_line_item_sale_prices(): void
    {
        $amount = $this->resolver->fallbackSalePrice([
            'payment' => ['original_total_product_price' => '250000'],
            'line_items' => [
                ['sale_price' => '98000'],
                ['sale_price' => '125000'],
            ],
        ]);

        $this->assertSame(223000.0, $amount);
    }

    public function test_unsettled_ignores_the_shop_aggregate_and_uses_matching_order_transactions(): void
    {
        $result = $this->resolver->unsettled([
            'code' => 0,
            'data' => [
                'sum_est_settlement_amount' => '16977387',
                'transactions' => [
                    ['order_id' => 'ORDER-1', 'est_settlement_amount' => '100000'],
                    ['order_id' => 'ORDER-1', 'est_settlement_amount' => '25078'],
                    ['order_id' => 'ORDER-2', 'est_settlement_amount' => '999999'],
                ],
            ],
        ], 'ORDER-1');

        $this->assertSame(125078.0, $result['amount']);
        $this->assertSame('unsettled', $result['details']['source']);
    }

    public function test_unsettled_rejects_an_aggregate_when_the_order_is_not_in_the_page(): void
    {
        $result = $this->resolver->unsettled([
            'code' => 0,
            'data' => [
                'sum_est_settlement_amount' => '16977387',
                'transactions' => [
                    ['order_id' => 'ORDER-2', 'est_settlement_amount' => '999999'],
                ],
            ],
        ], 'ORDER-1');

        $this->assertNull($result);
    }

    public function test_unsettled_can_sum_transactions_when_the_aggregate_is_absent(): void
    {
        $result = $this->resolver->unsettled([
            'code' => 0,
            'data' => [
                'transactions' => [
                    ['order_id' => 'ORDER-1', 'est_settlement_amount' => '100000'],
                    ['order_id' => 'ORDER-1', 'est_settlement_amount' => '25078'],
                    ['order_id' => 'ORDER-2', 'est_settlement_amount' => '999999'],
                ],
            ],
        ], 'ORDER-1');

        $this->assertSame(125078.0, $result['amount']);
        $this->assertCount(2, $result['details']['transactions']);
    }

    public function test_settled_reads_the_current_202501_response_shape(): void
    {
        $result = $this->resolver->settled([
            'code' => 0,
            'data' => [
                'order_id' => 'ORDER-1',
                'settlement_amount' => '120500',
                'sku_transactions' => [['sku_id' => 'SKU-1']],
            ],
        ]);

        $this->assertSame(120500.0, $result['amount']);
        $this->assertSame('settled', $result['details']['source']);
    }

    public function test_empty_statement_does_not_confirm_settlement(): void
    {
        $summary = ['order_id' => 'ORDER-1', 'total_count' => 0, 'settlement_amount' => '0', 'revenue_amount' => '0'];
        $this->assertNull($this->resolver->settled(['code' => 0, 'data' => $summary + ['sku_transactions' => []]]));
        $this->assertFalse(TiktokEscrowAmountResolver::isSettled(['source' => 'settled', 'summary' => $summary]));
    }

    public function test_zero_is_a_valid_finance_amount(): void
    {
        $result = $this->resolver->unsettled([
            'code' => 0,
            'data' => [
                'sum_est_settlement_amount' => '0',
                'transactions' => [
                    ['order_id' => 'ORDER-1', 'est_settlement_amount' => '0'],
                ],
            ],
        ], 'ORDER-1');

        $this->assertSame(0.0, $result['amount']);
    }

    public function test_active_order_keeps_positive_fallback_when_finance_zero_is_provisional(): void
    {
        $order = new Order([
            'order_status' => 'IN_TRANSIT',
            'escrow_amount' => 0,
        ]);
        $order->setRelation('orderProducts', new Collection([
            new OrderProduct(['price' => 98_000, 'quantity_purchased' => 2]),
        ]));

        $this->assertSame(196_000.0, $this->resolver->amountForOrder($order, 0));
        $this->assertTrue($this->resolver->needsRefresh([
            'source' => 'unsettled',
            'transactions' => [['est_settlement_amount' => '0']],
        ], 'IN_TRANSIT', 0));
    }

    public function test_completed_order_does_not_erase_a_positive_escrow_with_zero(): void
    {
        $order = new Order([
            'order_status' => 'COMPLETED',
            'escrow_amount' => 125_000,
        ]);
        $order->setRelation('orderProducts', new Collection);

        $this->assertSame(125_000.0, $this->resolver->amountForOrder($order, 0));
    }

    public function test_completed_correction_can_accept_a_final_zero_amount(): void
    {
        $order = new Order([
            'order_status' => 'COMPLETED',
            'escrow_amount' => 125_000,
        ]);
        $order->setRelation('orderProducts', new Collection);

        $this->assertSame(0.0, $this->resolver->amountForOrder($order, 0, true));
    }

    public function test_settled_uses_sku_transactions_when_top_level_amount_is_zero(): void
    {
        $result = $this->resolver->settled([
            'code' => 0,
            'data' => [
                'settlement_amount' => 0,
                'sku_transactions' => [
                    ['settlement_amount' => 80_000],
                    ['settlement_amount' => 25_000],
                ],
            ],
        ]);

        $this->assertSame(105_000.0, $result['amount']);
    }

    public function test_sale_snapshot_uses_the_existing_valid_net_escrow_before_it_is_replaced(): void
    {
        $order = new Order([
            'escrow_amount' => 53_000,
            'fee_details' => [
                'source' => 'settled',
                'summary' => ['settlement_amount' => 53_000],
            ],
        ]);

        $this->assertSame(
            53_000.0,
            $this->resolver->saleSnapshot($order, [
                'amount' => 0,
                'details' => ['source' => 'settled'],
            ]),
        );
    }

    public function test_sale_snapshot_uses_positive_platform_finance_instead_of_sale_price_fallback(): void
    {
        $order = new Order([
            'escrow_amount' => 61_934,
            'fee_details' => null,
        ]);

        $this->assertSame(
            53_000.0,
            $this->resolver->saleSnapshot($order, [
                'amount' => 53_000,
                'details' => ['source' => 'unsettled'],
            ]),
        );
    }

    public function test_sale_snapshot_is_not_overwritten_after_it_has_been_recorded(): void
    {
        $order = new Order([
            'escrow_amount' => -13_200,
            'sale_escrow_amount' => 244_562,
        ]);

        $this->assertNull($this->resolver->saleSnapshot($order, [
            'amount' => 285_000,
            'details' => ['source' => 'settled'],
        ]));
    }

    public function test_completed_order_keeps_refreshing_until_settled_data_is_available(): void
    {
        $unsettled = [
            'source' => 'unsettled',
            'transactions' => [['est_settlement_amount' => '125078']],
        ];
        $settled = [
            'source' => 'settled',
            'summary' => ['settlement_amount' => '120500'],
        ];

        $this->assertTrue($this->resolver->needsRefresh(null, 'IN_TRANSIT', 125078));
        $this->assertFalse($this->resolver->needsRefresh($unsettled, 'IN_TRANSIT', 125078));
        $this->assertTrue($this->resolver->needsRefresh($unsettled, 'DELIVERED', 125078));
        $this->assertTrue($this->resolver->needsRefresh($unsettled, 'COMPLETED', 125078));
        $this->assertFalse($this->resolver->needsRefresh($settled, 'COMPLETED', 120500));
        $this->assertTrue($this->resolver->needsRefresh([
            'source' => 'settled',
            'summary' => ['settlement_amount' => 0],
        ], 'COMPLETED', 0));
        $this->assertFalse($this->resolver->needsRefresh([
            'source' => 'settled',
            'summary' => ['settlement_amount' => 0, 'total_count' => 1],
        ], 'COMPLETED', 0, true));
    }

    public function test_delivered_and_completed_orders_can_use_statement_data(): void
    {
        $this->assertTrue($this->resolver->shouldTryStatement('DELIVERED'));
        $this->assertTrue($this->resolver->shouldTryStatement('completed'));
        $this->assertFalse($this->resolver->shouldTryStatement('IN_TRANSIT'));
    }

    public function test_shop_aggregate_saved_as_order_escrow_is_invalid(): void
    {
        $corruptedDetails = [
            'source' => 'unsettled',
            'summary' => ['sum_est_settlement_amount' => '16977387'],
            'transactions' => [['est_settlement_amount' => '125078']],
        ];

        $this->assertFalse(
            $this->resolver->hasValidStoredAmount($corruptedDetails, 16977387)
        );
        $this->assertTrue(
            $this->resolver->needsRefresh($corruptedDetails, 'IN_TRANSIT', 16977387)
        );
    }
}
