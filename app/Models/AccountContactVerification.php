<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AccountContactVerification extends Model
{
    public $incrementing = false;

    protected $keyType = 'string';

    protected $guarded = [];

    protected $hidden = ['token_hash', 'auth_fingerprint'];

    protected function casts(): array
    {
        return ['expires_at' => 'datetime', 'attempts' => 'integer'];
    }
}
