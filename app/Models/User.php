<?php

namespace App\Models;

// use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

/**
 * @property Collection|Store[] $stores
 */
class User extends Authenticatable
{
    protected $attributes = ['password_login_enabled' => true];

    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    /**
     * The attributes that are mass assignable.
     *
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'remember_token',
        'google_id',
    ];

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'phone_verified_at' => 'datetime',
            'google_linked_at' => 'datetime',
            'password_login_enabled' => 'boolean',
        ];
    }

    public function sendPasswordResetNotification($token): void
    {
        $this->notify(new \App\Notifications\ResetPasswordLink($token));
    }

    public function stores(): HasMany
    {
        return $this->hasMany(Store::class, 'user_id');
    }

    public function tiktokAdsConnections(): HasMany
    {
        return $this->hasMany(TiktokAdsConnection::class, 'user_id');
    }

    public function tiktokAdAccounts(): HasMany
    {
        return $this->hasMany(TiktokAdAccount::class, 'user_id');
    }

    public function payablePeriods(): HasMany
    {
        return $this->hasMany(PayablePeriod::class, 'user_id');
    }

    public function payableEvents(): HasMany
    {
        return $this->hasMany(PayableEvent::class, 'user_id');
    }

    public function payablePayments(): HasMany
    {
        return $this->hasMany(PayablePayment::class, 'user_id');
    }

    public function suppliers(): HasMany
    {
        return $this->hasMany(Supplier::class, 'user_id');
    }

    public function supplierProductMappings(): HasMany
    {
        return $this->hasMany(SupplierProductMapping::class, 'user_id');
    }

    public function masterProducts(): HasMany
    {
        return $this->hasMany(MasterProduct::class, 'user_id');
    }

    public function financialAccounts(): HasMany
    {
        return $this->hasMany(FinancialAccount::class, 'user_id');
    }

    public function financialObligations(): HasMany
    {
        return $this->hasMany(FinancialObligation::class, 'user_id');
    }

    public function cashflowTransactions(): HasMany
    {
        return $this->hasMany(CashflowTransaction::class, 'user_id');
    }

    public function accessProfiles(): HasMany
    {
        return $this->hasMany(AccessProfile::class, 'user_id');
    }
}
