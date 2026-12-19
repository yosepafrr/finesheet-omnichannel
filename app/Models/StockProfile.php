<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class StockProfile extends Model
{
    public const KINDS = ['production', 'owned', 'dropship'];

    protected $fillable = ['user_id', 'name', 'kind'];

    public function variants()
    {
        return $this->hasMany(MasterProductVariant::class);
    }
}
