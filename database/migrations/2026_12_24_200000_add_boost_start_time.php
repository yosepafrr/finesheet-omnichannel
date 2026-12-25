<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shopee_product_boosts', function (Blueprint $table) {
            $table->timestamp('boost_started_at')->nullable();
        });
        DB::table('shopee_product_boosts')->where('selected', true)->orWhere('boost_count', '>', 0)
            ->update(['boost_started_at' => DB::raw('created_at')]);
    }

    public function down(): void
    {
        Schema::table('shopee_product_boosts', function (Blueprint $table) {
            $table->dropColumn('boost_started_at');
        });
    }
};
