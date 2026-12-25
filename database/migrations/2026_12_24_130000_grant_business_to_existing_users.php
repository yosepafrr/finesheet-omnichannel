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
            // A null creator identifies a system grant rather than a Finance decision.
            $table->unsignedBigInteger('created_by')->nullable()->change();
        });

        $at = now();
        $owners = DB::table('users')
            ->select('users.id')
            ->selectRaw('? as plan_code, ? as kind, ? as starts_at', ['business', 'free', $at])
            ->whereNotExists(function ($query) use ($at) {
                $query->selectRaw('1')->from('subscription_overrides')
                    ->whereColumn('user_id', 'users.id')->where('kind', 'free')
                    ->whereNull('revoked_at')->where('starts_at', '<=', $at)
                    ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', $at));
            })
            ->whereNotExists(function ($query) use ($at) {
                $query->selectRaw('1')->from('subscriptions')
                    ->whereColumn('user_id', 'users.id')->where('status', 'active')
                    ->where('starts_at', '<=', $at)->where('ends_at', '>', $at);
            });

        DB::table('subscription_overrides')->insertUsing(['user_id', 'plan_code', 'kind', 'starts_at'], $owners);
    }

    public function down(): void
    {
        DB::table('subscription_overrides')->whereNull('created_by')->delete();
        Schema::table('subscription_overrides', function (Blueprint $table) {
            $table->unsignedBigInteger('created_by')->nullable(false)->change();
        });
    }
};
