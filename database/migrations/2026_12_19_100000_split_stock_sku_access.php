<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('access_profiles')->select('id', 'permissions')->chunkById(100, function ($profiles) {
            foreach ($profiles as $profile) {
                $permissions = json_decode($profile->permissions ?? '[]', true, flags: JSON_THROW_ON_ERROR) ?? [];
                if (in_array('stock.dashboard.view', $permissions, true) && ! in_array('stock.skus.view', $permissions, true)) {
                    $permissions[] = 'stock.skus.view';
                    DB::table('access_profiles')->where('id', $profile->id)->update([
                        'permissions' => json_encode($permissions, JSON_THROW_ON_ERROR),
                    ]);
                }
            }
        });
    }

    public function down(): void
    {
        // Older versions ignore the new permission. Keep the operator's selection.
    }
};
