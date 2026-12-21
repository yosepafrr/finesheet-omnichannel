<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class VariantProduct extends Model
{
    public function isAvailableForStockSync(): bool
    {
        return self::allowsStockSync($this->status);
    }

    public static function allowsStockSync(?string $status): bool
    {
        return in_array(strtoupper(trim((string) $status)), ['', 'NORMAL', 'MODEL_NORMAL'], true);
    }

    protected $fillable = [
        'product_id',
        'model_id',
        'model_name',
        'model_sku',
        'price',
        'stock',
        'status',
        'hpp',
        'tier_index',
        'variant_name',
        'variant_options',
        'variant_image',
    ];

    protected $casts = [
        'tier_index' => 'array',
        'variant_options' => 'array',
    ];

    public function product()
    {
        return $this->belongsTo(Product::class);
    }

    public function skuSyncMember()
    {
        return $this->hasOne(SkuSyncMember::class, 'variant_product_id');
    }
}
