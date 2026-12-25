<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Store extends Model
{
    protected static function booted(): void
    {
        // Internal order sources are not authorized marketplace stores.
        static::addGlobalScope('marketplace', fn ($query) => $query->where('stores.platform', '!=', 'Manual'));
        static::addGlobalScope('linked', fn ($query) => $query->whereNull('stores.plan_unlinked_at'));
        static::creating(function (Store $store) {
            $normalizedPlatform = strtolower(preg_replace('/[\s_-]+/', '', (string) $store->platform));

            if ($normalizedPlatform === 'tiktokshop'
                && ! array_key_exists('print_packing_list', $store->getAttributes())) {
                $store->print_packing_list = true;
            }
        });
    }

    protected $fillable = [
        'platform',
        'store_name',
        'shop_expired_at',
        'access_token',
        'refresh_token',
        'token_expired_at',
        'shopee_shop_id',
        'platform_shop_id',
        'fulfillment_handover_method',
        'shipping_label_template',
        'shopee_thermal_printing',
        'print_shipping_label',
        'print_packing_list',
        'shipping_label_size',
        'packing_list_size',
        'printing_layout',
        'printing_file_format',
        'user_id',
    ];

    protected $casts = [
        'print_shipping_label' => 'boolean',
        'print_packing_list' => 'boolean',
        'shopee_thermal_printing' => 'boolean',
    ];

    public function user()
    {
        return $this->belongsTo(User::class);
    }

    public function isWithinPlan(): bool
    {
        return app(\App\Services\PlanAccess::class)->storeAllowed($this);
    }

    public function orders()
    {
        return $this->hasMany(Order::class, 'store_id', 'id')->orderBy('order_time', 'desc');
    }

    public function tiktokAdAccounts()
    {
        return $this->hasMany(TiktokAdAccount::class, 'store_id');
    }
}
