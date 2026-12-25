<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('store_selection_locked_at')->nullable();
        });
        Schema::table('stores', function (Blueprint $table) {
            $table->timestamp('plan_unlinked_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('stores', fn (Blueprint $table) => $table->dropColumn('plan_unlinked_at'));
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('store_selection_locked_at'));
    }
};
