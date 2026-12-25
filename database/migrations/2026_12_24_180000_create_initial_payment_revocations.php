<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('initial_payment_revocations', function (Blueprint $table) {
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('cycle_start');
            $table->unsignedBigInteger('staff_id');
            $table->string('reason', 500);
            $table->timestamp('created_at');
            $table->primary(['user_id', 'cycle_start']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('initial_payment_revocations');
    }
};
