<?php

namespace App\Services;

use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberFormat;
use libphonenumber\PhoneNumberUtil;

class PhoneNumberService
{
    public function normalize(string $value): ?string
    {
        if (strlen($value) > 40 || ! preg_match('/^\+?[0-9\s().-]+$/', trim($value))) {
            return null;
        }
        try {
            $util = PhoneNumberUtil::getInstance();
            $number = $util->parse(trim($value), 'ID');

            return $util->isValidNumber($number) ? $util->format($number, PhoneNumberFormat::E164) : null;
        } catch (NumberParseException) {
            return null;
        }
    }
}
