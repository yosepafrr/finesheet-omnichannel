<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name', 100);
            $table->string('kind', 20);
            $table->timestamps();
            $table->unique(['user_id', 'name']);
        });

        Schema::table('master_product_variants', function (Blueprint $table) {
            $table->foreignId('stock_profile_id')->nullable()->constrained()->nullOnDelete();
            $table->index(['user_id', 'stock_profile_id']);
        });

        Schema::table('inventory_movements', function (Blueprint $table) {
            $table->foreignId('stock_profile_id')->nullable()->constrained()->nullOnDelete();
            $table->index(['user_id', 'stock_profile_id', 'occurred_at']);
        });

        Schema::create('stock_daily_snapshots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('snapshot_date');
            $table->json('metrics');
            $table->unique(['user_id', 'snapshot_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_daily_snapshots');

        Schema::table('inventory_movements', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'stock_profile_id', 'occurred_at']);
            $table->dropConstrainedForeignId('stock_profile_id');
        });

        Schema::table('master_product_variants', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'stock_profile_id']);
            $table->dropConstrainedForeignId('stock_profile_id');
        });

        Schema::dropIfExists('stock_profiles');
    }
};
