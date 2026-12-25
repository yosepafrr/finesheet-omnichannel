<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('billing_transactions', function (Blueprint $table) {
            $table->text('checkout_url')->nullable();
            $table->timestamp('voucher_benefit_end')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('billing_transactions', fn (Blueprint $table) => $table->dropColumn(['checkout_url', 'voucher_benefit_end']));
    }
};
