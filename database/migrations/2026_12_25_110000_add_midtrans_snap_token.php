<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('billing_transactions', fn (Blueprint $table) => $table->text('snap_token')->nullable());
    }

    public function down(): void
    {
        Schema::table('billing_transactions', fn (Blueprint $table) => $table->dropColumn('snap_token'));
    }
};
