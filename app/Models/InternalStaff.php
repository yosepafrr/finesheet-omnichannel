<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Support\Facades\DB;

class InternalStaff extends Authenticatable
{
    public const ROLES = [
        'superadmin' => 'Superadmin',
        'finance' => 'Admin Finance',
        'admin' => 'Admin Finesheet',
    ];

    protected $table = 'internal_staff';

    protected $fillable = ['name', 'email', 'role', 'active', 'password'];

    protected $visible = ['id', 'name', 'email', 'role', 'active'];

    protected $casts = [
        'active' => 'boolean',
        'password' => 'hashed',
        'must_change_password' => 'boolean',
    ];

    public function recordEvent(int $actor, string $action, array $previous = []): void
    {
        DB::table('internal_staff_events')->insert([
            'actor_id' => $actor,
            'staff_id' => $this->id,
            'action' => $action,
            'details' => json_encode(['previous' => $previous, 'staff' => $this->toArray()], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }
}
