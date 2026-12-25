<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('service_bills', function (Blueprint $table) {
            $table->id();
            $table->string('service', 100);
            $table->unsignedBigInteger('amount');
            $table->date('due_date')->index();
            $table->unsignedBigInteger('created_by');
            $table->timestamp('created_at');
            $table->timestamp('paid_at')->nullable();
            $table->unsignedBigInteger('paid_by')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('service_bills');
    }
};
