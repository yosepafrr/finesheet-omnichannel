<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'token' => env('POSTMARK_TOKEN'),
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI', rtrim(env('APP_URL', 'http://localhost:8000'), '/').'/auth/google/callback'),
        'guzzle' => [
            'connect_timeout' => 5,
            'timeout' => 15,
            'verify' => true,
            // Windows PHP may not ship a CA bundle; use the OS trust store.
            'curl' => PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')
                ? [CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA]
                : [],
        ],
    ],

    'whatsapp' => [
        'token' => env('WHATSAPP_ACCESS_TOKEN'),
        'phone_number_id' => env('WHATSAPP_PHONE_NUMBER_ID'),
        'template' => env('WHATSAPP_OTP_TEMPLATE'),
        'language' => env('WHATSAPP_OTP_LANGUAGE', 'id'),
        'version' => env('WHATSAPP_API_VERSION', 'v23.0'),
    ],

    'resend' => [
        'key' => env('RESEND_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],
    'shopee' => [
        'partner_id' => env('SHOPEE_PARTNER_ID'),
        'partner_key' => env('SHOPEE_PARTNER_KEY'),
    ],

    'tiktok' => [
        'app_key' => env('TIKTOK_APP_KEY'),
        'app_secret' => env('TIKTOK_APP_SECRET'),
        'redirect_uri' => env('TIKTOK_REDIRECT_URI'),
        'open_url' => env('APP_ENV') === 'production'
            ? env('TIKTOK_OPEN_URL_PRODUCTION', 'https://services.tiktokshop.com/open/authorize')
            : env('TIKTOK_OPEN_URL_SANDBOX', 'https://services.tiktokshop.com/open/authorize'),
        'api_url' => env('APP_ENV') === 'production'
            ? env('TIKTOK_API_URL_PRODUCTION', 'https://open-api.tiktokglobalshop.com')
            : env('TIKTOK_API_URL_SANDBOX', 'https://open-api.tiktokglobalshop.com'),
        'auth_url' => env('APP_ENV') === 'production'
            ? env('TIKTOK_AUTH_URL_PRODUCTION', 'https://auth.tiktok-shops.com')
            : env('TIKTOK_AUTH_URL_SANDBOX', 'https://auth.tiktok-shops.com'),
    ],

    'tiktok_ads' => [
        'app_id' => env('TIKTOK_ADS_APP_ID'),
        'app_secret' => env('TIKTOK_ADS_APP_SECRET'),
        'authorization_url' => env(
            'TIKTOK_ADS_AUTHORIZATION_URL',
            'https://business-api.tiktok.com/portal/auth',
        ),
        'redirect_uri' => env(
            'TIKTOK_ADS_REDIRECT_URI',
            rtrim((string) env('APP_URL'), '/').'/tiktok-ads/callback',
        ),
        'api_url' => env('TIKTOK_ADS_API_URL', 'https://business-api.tiktok.com/open_api'),
        'api_version' => env('TIKTOK_ADS_API_VERSION', 'v2.0'),
    ],

    'midtrans' => [
        'client_key' => env('MIDTRANS_CLIENT_KEY'),
        'server_key' => env('MIDTRANS_SERVER_KEY'),
        'signature_secret' => env('MIDTRANS_SIGNATURE_SECRET_KEY'),
        'production' => env('MIDTRANS_PRODUCTION', false),
    ],

    'shipping_labels' => [
        'pdfunite_binary' => env('PDFUNITE_BINARY'),
        'cache_ttl_days' => (int) env('SHIPPING_LABEL_CACHE_TTL_DAYS', 14),
    ],

];
