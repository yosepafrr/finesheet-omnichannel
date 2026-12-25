<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('billing_transactions', function (Blueprint $table) {
            $table->timestamp('period_start')->nullable();
            $table->timestamp('period_end')->nullable();
        });

        DB::table('billing_transactions')->whereNotNull('subscription_id')->update([
            'period_start' => DB::raw('(select starts_at from subscriptions where id = billing_transactions.subscription_id)'),
            'period_end' => DB::raw('(select ends_at from subscriptions where id = billing_transactions.subscription_id)'),
        ]);
    }

    public function down(): void
    {
        Schema::table('billing_transactions', function (Blueprint $table) {
            $table->dropColumn(['period_start', 'period_end']);
        });
    }
};
