<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AccessProfile extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'name',
        'layout',
        'permissions',
        'stock_scope',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'permissions' => 'array',
            'stock_scope' => 'array',
            'is_active' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
