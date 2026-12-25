<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('subscription_overrides')
            ->whereNull('created_by')->where('plan_code', 'business')->where('kind', 'free')
            ->update(['kind' => 'transition']);
    }

    public function down(): void
    {
        DB::table('subscription_overrides')
            ->whereNull('created_by')->where('plan_code', 'business')->where('kind', 'transition')
            ->update(['kind' => 'free']);
    }
};
