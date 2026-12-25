<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->boolean('plan_preferred')->default(false);
            $table->bigInteger('plan_sync_from')->nullable();
            $table->bigInteger('plan_sync_until')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('stores', function (Blueprint $table) {
            $table->dropColumn(['plan_preferred', 'plan_sync_from', 'plan_sync_until']);
        });
    }
};
