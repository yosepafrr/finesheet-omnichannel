<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subscription_overrides', function (Blueprint $table) {
            $table->date('paid_through')->nullable();
        });

        DB::table('subscription_overrides')->where('kind', 'transition')
            ->whereNull('created_by')->whereNull('revoked_at')
            ->update(['paid_through' => today()->toDateString()]);
    }

    public function down(): void
    {
        Schema::table('subscription_overrides', function (Blueprint $table) {
            $table->dropColumn('paid_through');
        });
    }
};
