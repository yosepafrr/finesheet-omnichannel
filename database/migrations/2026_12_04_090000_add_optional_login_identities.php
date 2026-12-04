<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('phone', 20)->nullable()->unique();
            $table->timestamp('phone_verified_at')->nullable();
            $table->string('google_id')->nullable()->unique();
            $table->string('google_email')->nullable();
            $table->timestamp('google_linked_at')->nullable();
            $table->boolean('password_login_enabled')->default(true);
        });

        Schema::create('account_contact_verifications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 10);
            $table->string('target');
            $table->string('token_hash');
            $table->string('auth_fingerprint', 64);
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->string('status', 12)->default('queued');
            $table->timestamp('expires_at');
            $table->timestamps();
            $table->unique(['user_id', 'kind']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_contact_verifications');
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['phone']);
            $table->dropUnique(['google_id']);
            $table->dropColumn(['phone', 'phone_verified_at', 'google_id', 'google_email', 'google_linked_at', 'password_login_enabled']);
        });
    }
};
