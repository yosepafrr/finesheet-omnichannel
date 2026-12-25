<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('plans', function (Blueprint $table) {
            $table->string('code', 20)->primary();
            $table->string('name', 40);
            $table->unsignedInteger('monthly_price');
            $table->unsignedInteger('annual_price');
            $table->unsignedInteger('order_limit');
            $table->unsignedInteger('store_limit');
            $table->unsignedInteger('operator_limit');
            $table->json('features');
            $table->unsignedInteger('boost_days')->nullable();
            $table->unsignedInteger('boost_count')->nullable();
        });

        $features = ['orders', 'notifications', 'manual_products', 'single_shipping', 'boost'];
        foreach ([
            ['Free', 0, 100, 2, 0, [], 3, 18],
            ['Starter', 79000, 500, 2, 0, ['master_sku', 'stock_sync', 'bulk_shipping'], 30, null],
            ['Growth', 149000, 5000, 5, 3, ['stock_management', 'profit_tracker', 'hpp', 'operators'], null, null],
            ['Business', 249000, 10000, 10, 5, ['stock_profiles', 'bundles', 'supplier', 'balance_sheet', 'cashflow', 'escrow'], null, null],
        ] as [$name, $price, $orders, $stores, $operators, $extra, $days, $count]) {
            $features = array_merge($features, $extra);
            DB::table('plans')->insert([
                'code' => strtolower($name), 'name' => $name,
                'monthly_price' => $price, 'annual_price' => 10 * $price,
                'order_limit' => $orders, 'store_limit' => $stores, 'operator_limit' => $operators,
                'features' => json_encode($features, JSON_THROW_ON_ERROR),
                'boost_days' => $days, 'boost_count' => $count,
            ]);
        }

        Schema::create('subscriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('plan_code', 20)->references('code')->on('plans');
            $table->string('period', 10);
            $table->string('status', 20);
            $table->timestamp('starts_at');
            $table->timestamp('ends_at');
            $table->boolean('auto_renew')->default(false);
            $table->timestamps();
            $table->index(['user_id', 'status', 'ends_at']);
        });

        Schema::create('subscription_overrides', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('plan_code', 20)->references('code')->on('plans');
            $table->string('kind', 10);
            $table->string('period', 10)->nullable();
            $table->unsignedInteger('price')->nullable();
            $table->timestamp('starts_at');
            $table->timestamp('ends_at')->nullable();
            $table->unsignedBigInteger('created_by');
            $table->timestamp('revoked_at')->nullable();
            $table->unsignedBigInteger('revoked_by')->nullable();
            $table->index(['user_id', 'revoked_at', 'ends_at']);
        });

        Schema::create('vouchers', function (Blueprint $table) {
            $table->id();
            $table->string('code', 40)->unique();
            $table->string('plan_code', 20)->nullable()->references('code')->on('plans');
            $table->string('kind', 10);
            $table->unsignedInteger('discount');
            $table->unsignedInteger('duration_months');
            $table->unsignedInteger('max_uses')->nullable();
            $table->timestamp('starts_at');
            $table->timestamp('ends_at')->nullable();
            $table->unsignedBigInteger('created_by');
            $table->timestamp('revoked_at')->nullable();
            $table->unsignedBigInteger('revoked_by')->nullable();
        });

        Schema::create('voucher_redemptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('voucher_id')->constrained();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('plan_code', 20)->references('code')->on('plans');
            $table->timestamp('redeemed_at');
            $table->timestamp('benefit_ends_at');
            $table->unique(['voucher_id', 'user_id']);
        });

        Schema::create('billing_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->foreignId('subscription_id')->nullable()->unique()->constrained();
            $table->foreignId('voucher_id')->nullable()->constrained();
            $table->foreignId('override_id')->nullable()->constrained('subscription_overrides');
            $table->string('invoice_number', 64)->unique();
            $table->string('receipt_number', 64)->nullable()->unique();
            $table->string('customer_name');
            $table->string('customer_email');
            $table->string('plan_code', 20)->references('code')->on('plans');
            $table->string('plan_name', 40);
            $table->string('period', 10);
            $table->unsignedInteger('list_price');
            $table->unsignedInteger('discount');
            $table->unsignedInteger('amount');
            $table->string('status', 20);
            $table->string('gateway', 40)->nullable();
            $table->string('gateway_reference')->nullable();
            $table->string('payment_method')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();
            $table->unique(['gateway', 'gateway_reference']);
            $table->index(['user_id', 'created_at']);
        });

        Schema::create('billing_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('billing_transaction_id')->nullable()->constrained();
            $table->string('gateway', 40);
            $table->string('event_reference');
            $table->boolean('verified');
            $table->string('status', 30);
            $table->timestamp('received_at');
            $table->unique(['gateway', 'event_reference']);
        });
    }

    public function down(): void
    {
        foreach (['billing_events', 'billing_transactions', 'voucher_redemptions', 'vouchers', 'subscription_overrides', 'subscriptions', 'plans'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
