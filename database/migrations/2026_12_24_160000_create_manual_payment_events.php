<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('manual_payment_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('billing_transaction_id')->constrained()->restrictOnDelete();
            $table->unsignedBigInteger('staff_id');
            $table->string('action', 12);
            $table->string('previous_status', 20);
            $table->string('reason', 500);
            $table->timestamp('created_at');
            $table->index(['billing_transaction_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('manual_payment_events');
    }
};
