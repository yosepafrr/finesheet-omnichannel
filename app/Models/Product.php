<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

class Product extends Model
{
    public const LISTING_STATUSES = [
        'active' => ['NORMAL', 'ACTIVATE'],
        'review' => ['REVIEWING', 'PENDING'],
        'action_required' => ['BANNED', 'FAILED', 'FREEZE', 'PLATFORM_DEACTIVATED'],
        'inactive' => ['UNLIST', 'SELLER_DEACTIVATED', 'DEACTIVATED'],
        'draft' => ['DRAFT'],
        'deleted' => ['DELETED', 'SELLER_DELETE', 'SHOPEE_DELETE'],
    ];

    public const UNAVAILABLE_STATUS = 'UNAVAILABLE';

    protected $fillable = [
        'store_id',
        'platform',
        'product_id',
        'product_name',
        'product_sku',
        'product_status',
        'stock',
        'price',
        'category',
        'image',
        'supplier_id',
    ];

    public function supplier()
    {
        return $this->belongsTo(Supplier::class);
    }

    public function listingStatus(): string
    {
        $status = strtoupper(trim((string) $this->product_status));

        foreach (self::LISTING_STATUSES as $category => $statuses) {
            if (in_array($status, $statuses, true)) {
                return $category;
            }
        }

        return 'unknown';
    }

    public function scopeListingStatus(Builder $query, string $category): Builder
    {
        $status = DB::raw('UPPER(TRIM(product_status))');
        if ($category === 'unknown') {
            $knownStatuses = array_merge(...array_values(self::LISTING_STATUSES));

            return $query->where(fn (Builder $query) => $query
                ->whereNull('product_status')
                ->orWhereNotIn($status, $knownStatuses));
        }

        return $query->whereIn($status, self::LISTING_STATUSES[$category]);
    }

    public function store()
    {
        return $this->belongsTo(Store::class);
    }

    public function orders()
    {
        return $this->hasMany(Order::class, 'product_id', 'product_id');
    }

    public function variantProducts()
    {
        return $this->hasMany(VariantProduct::class, 'product_id', 'id')
            ->orderBy('tier_index->0')
            ->orderBy('tier_index->1');
    }

    public function skuSyncMember()
    {
        return $this->hasOne(SkuSyncMember::class)
            ->whereNull('variant_product_id');
    }

    public function supplierMappings()
    {
        return $this->hasMany(SupplierProductMapping::class);
    }

    protected static function booted()
    {
        static::saving(function ($product) {
            if (empty($product->supplier_id)) {
                $userId = null;
                if ($product->store) {
                    $userId = $product->store->user_id;
                } elseif ($product->store_id) {
                    $userId = Store::where('id', $product->store_id)->value('user_id');
                }
                if ($userId) {
                    $mapping = null;
                    if (! empty($product->product_sku)) {
                        $mappingQuery = SupplierProductMapping::where('user_id', $userId)
                            ->whereRaw('LOWER(sku) = ?', [mb_strtolower(trim((string) $product->product_sku))]);
                        $mapping = (clone $mappingQuery)->where('product_id', $product->id)->first()
                            ?? (clone $mappingQuery)->whereNull('product_id')->first();
                    }
                    if (! $mapping && ! empty($product->product_id)) {
                        $mappingQuery = SupplierProductMapping::where('user_id', $userId)
                            ->where('platform_product_id', (string) $product->product_id);
                        $mapping = (clone $mappingQuery)->where('product_id', $product->id)->first()
                            ?? (clone $mappingQuery)->whereNull('product_id')->first();
                    }
                    if ($mapping) {
                        $product->supplier_id = $mapping->supplier_id;
                    }
                }
            }
        });
    }
}
