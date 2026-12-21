<?php

namespace App\Exceptions;

use RuntimeException;

class MarketplaceListingUnavailable extends RuntimeException
{
    public function __construct(public readonly string $status, public readonly bool $variant = false)
    {
        parent::__construct("Listing marketplace tidak aktif ({$status}).");
    }
}
