<?php

namespace App\Models;

use App\Services\MasterProductClusterService;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class MasterProductVariant extends Model
{
    use HasFactory;

    protected $fillable = [
        'master_product_id',
        'user_id',
        'supplier_id',
        'sku',
        'product_cluster_key',
        'variant_cluster_keys',
        'variant_name',
        'barcode',
        'hpp',
        'stock',
        'on_hand',
        'on_order',
        'reserved_stock',
        'attributes',
        'is_active',
        'is_bundle',
    ];

    protected $casts = [
        'supplier_id' => 'integer',
        'stock_profile_id' => 'integer',
        'attributes' => 'array',
        'variant_cluster_keys' => 'array',
        'hpp' => 'decimal:2',
        'stock' => 'integer',
        'on_hand' => 'integer',
        'on_order' => 'integer',
        'reserved_stock' => 'integer',
        'is_active' => 'boolean',
        'is_bundle' => 'boolean',
    ];

    public function masterProduct()
    {
        return $this->belongsTo(MasterProduct::class);
    }

    public function supplier()
    {
        return $this->belongsTo(Supplier::class);
    }

    public function stockProfile()
    {
        return $this->belongsTo(StockProfile::class);
    }

    public function isDropship(): bool
    {
        return $this->stockProfile?->kind === 'dropship';
    }

    public function syncGroup()
    {
        return $this->hasOne(SkuSyncGroup::class);
    }

    public function bundleComponents()
    {
        return $this->hasMany(MasterProductBundleComponent::class, 'bundle_variant_id');
    }

    public function usedInBundles()
    {
        return $this->hasMany(MasterProductBundleComponent::class, 'component_variant_id');
    }

    public function inventoryMovements()
    {
        return $this->hasMany(InventoryMovement::class);
    }

    public function availableStock(): int
    {
        return max(0, (int) $this->on_hand - (int) $this->on_order - (int) $this->reserved_stock);
    }

    protected static function booted(): void
    {
        static::creating(function (MasterProductVariant $variant) {
            if (! array_key_exists('on_hand', $variant->getAttributes())) {
                $variant->on_hand = max(0, (int) $variant->stock);
            }
        });

        static::saving(function (MasterProductVariant $variant) {
            if (! $variant->isDirty('sku') && $variant->product_cluster_key !== null) {
                return;
            }

            $clusters = app(MasterProductClusterService::class)->fromSku($variant->sku);
            $variant->product_cluster_key = $clusters['product_key'];
            $variant->variant_cluster_keys = $clusters['variant_keys'];
        });
    }
}
