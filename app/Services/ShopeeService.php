<?php

namespace App\Services;

use App\Exceptions\MarketplaceListingUnavailable;
use App\Models\Store;
use App\Models\VariantProduct;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class ShopeeService
{
    private const ORDER_DETAIL_OPTIONAL_FIELDS = [
        'buyer_user_id',
        'buyer_username',
        'estimated_shipping_fee',
        'recipient_address',
        'actual_shipping_fee',
        'actual_shipping_fee_confirmed',
        'goods_to_declare',
        'note',
        'note_update_time',
        'item_list',
        'pay_time',
        'dropshipper',
        'dropshipper_phone',
        'split_up',
        'buyer_cancel_reason',
        'cancel_by',
        'cancel_reason',
        'fulfillment_flag',
        'pickup_done_time',
        'package_list',
        'shipping_carrier',
        'payment_method',
        'total_amount',
        'invoice_data',
        'checkout_shipping_carrier',
    ];

    protected $partnerId;

    protected $partnerKey;

    protected $baseUrl;

    public function __construct()
    {
        $this->partnerId = config('services.shopee.partner_id');
        $this->partnerKey = config('services.shopee.partner_key');
        $this->baseUrl = config('shopee.base_url');
        Log::info('ShopeeService constructed', [
            'partner_id' => $this->partnerId,
        ]);
    }

    /**
     * Get HTTP Client with conditional SSL Verification
     */
    protected function httpClient()
    {
        $client = Http::timeout(30)->connectTimeout(10);

        return app()->isLocal() ? $client->withoutVerifying() : $client;
    }

    public function ensureValidToken(Store $store)
    {
        $expiresAt = $store->token_expired_at ? Carbon::parse($store->token_expired_at) : null;
        if (! $expiresAt || now()->addMinutes(60)->gte($expiresAt)) {
            $this->refreshAccessToken($store);

            if ($store->exists) {
                $store->refresh();
                $expiresAt = $store->token_expired_at ? Carbon::parse($store->token_expired_at) : null;
            }
        }

        if (empty($store->access_token) || ! $expiresAt || $expiresAt->isPast()) {
            throw new RuntimeException("Token Shopee untuk toko {$store->shopee_shop_id} sudah kedaluwarsa dan gagal diperbarui.");
        }

        return $store->access_token;
    }

    public function exchangeAuthorizationCode(string $code, int $shopId): array
    {
        $path = '/api/v2/auth/token/get';
        $timestamp = time();
        $baseString = $this->partnerId.$path.$timestamp;
        $sign = hash_hmac('sha256', $baseString, $this->partnerKey);
        $url = "{$this->baseUrl}{$path}"
            ."?partner_id={$this->partnerId}"
            ."&timestamp={$timestamp}"
            ."&sign={$sign}";
        $body = [
            'code' => $code,
            'shop_id' => $shopId,
        ];

        $response = $this->httpClient()
            ->withBody(json_encode($body, JSON_THROW_ON_ERROR), 'application/json')
            ->post($url);
        $result = $response->json() ?? [];

        Log::info('Shopee - Token exchange response', [
            'shop_id' => $shopId,
            'status' => $response->status(),
            'has_access_token' => ! empty($result['access_token']),
            'has_refresh_token' => ! empty($result['refresh_token']),
            'error' => $result['error'] ?? null,
            'message' => $result['message'] ?? null,
            'request_id' => $result['request_id'] ?? null,
        ]);

        return $result;
    }

    // FUNGSI AMBIL INFORMASI TOKO
    public function getShopProfile(Store $store)
    {
        $shop_id = $store->shopee_shop_id;
        $access_token = $this->ensureValidToken($store);

        $path = '/api/v2/shop/get_shop_info';
        $timestamp = time();
        $base_string = $this->partnerId.$path.$timestamp.$access_token.$shop_id;
        $sign = hash_hmac('sha256', $base_string, $this->partnerKey);

        $url = "{$this->baseUrl}{$path}";
        $params = [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $sign,
            'shop_id' => $shop_id,
            'access_token' => $access_token,
        ];

        $response = $this->httpClient()->get($url, $params);

        return $response->json();
    }

    /**
     * Get shop-level Shopee CPC ads performance for each hour of one day.
     */
    public function getAdsHourlyPerformance(Store $store, CarbonInterface $date): array
    {
        $shopId = (string) $store->shopee_shop_id;
        $accessToken = $this->ensureValidToken($store);
        $path = '/api/v2/ads/get_all_cpc_ads_hourly_performance';
        $timestamp = time();

        $response = $this->httpClient()->get("{$this->baseUrl}{$path}", [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $this->generateSign($path, $timestamp, $accessToken, $shopId),
            'access_token' => $accessToken,
            'shop_id' => $shopId,
            'performance_date' => $date->format('d-m-Y'),
        ]);

        $result = $response->json();
        if (! is_array($result)) {
            throw new RuntimeException('Shopee mengembalikan respons laporan iklan yang tidak valid.');
        }

        Log::info('Shopee - Ads hourly performance', [
            'store_id' => $store->id,
            'shop_id' => $shopId,
            'performance_date' => $date->toDateString(),
            'status' => $response->status(),
            'records' => count($result['response'] ?? []),
            'error' => $result['error'] ?? null,
            'message' => $result['message'] ?? null,
            'request_id' => $result['request_id'] ?? null,
        ]);

        return $result;
    }

    // FUNGSI REFRESH ACCESS TOKEN
    public function refreshAccessToken(Store $store, bool $force = false)
    {
        $shopId = (int) $store->shopee_shop_id;

        try {
            return Cache::lock("shopee-token-refresh:{$shopId}", 30)->block(10, function () use ($store, $shopId, $force) {
                if ($store->exists) {
                    $store->refresh();
                }

                $expiresAt = $store->token_expired_at ? Carbon::parse($store->token_expired_at) : null;
                if (! $force && $expiresAt && now()->addMinutes(60)->lt($expiresAt)) {
                    return true;
                }

                $refreshToken = $store->refresh_token;
                if (empty($refreshToken)) {
                    Log::warning('Shopee token refresh skipped: missing refresh token', [
                        'store_id' => $store->id,
                        'shop_id' => $shopId,
                    ]);

                    return false;
                }

                $path = '/api/v2/auth/access_token/get';
                $timestamp = time();
                $baseString = $this->partnerId.$path.$timestamp;
                $refreshSign = hash_hmac('sha256', $baseString, $this->partnerKey);
                $url = "{$this->baseUrl}{$path}"
                    ."?partner_id={$this->partnerId}"
                    ."&timestamp={$timestamp}"
                    ."&sign={$refreshSign}";
                $body = [
                    'partner_id' => (int) $this->partnerId,
                    'shop_id' => $shopId,
                    'refresh_token' => $refreshToken,
                ];

                $response = $this->httpClient()
                    ->withBody(json_encode($body, JSON_THROW_ON_ERROR), 'application/json')
                    ->post($url);
                $json = $response->json() ?? [];
                $data = $json['response'] ?? $json;

                Log::info('Shopee - Refresh Access Token Response', [
                    'store_id' => $store->id,
                    'shop_id' => $shopId,
                    'status' => $response->status(),
                    'has_access_token' => ! empty($data['access_token']),
                    'has_refresh_token' => ! empty($data['refresh_token']),
                    'error' => $json['error'] ?? null,
                    'message' => $json['message'] ?? null,
                    'request_id' => $json['request_id'] ?? null,
                ]);

                if (! empty($data['access_token']) && ! empty($data['refresh_token'])) {
                    $store->update([
                        'access_token' => $data['access_token'],
                        'refresh_token' => $data['refresh_token'],
                        'token_expired_at' => now()->addSeconds((int) ($data['expire_in'] ?? 14400)),
                    ]);

                    return true;
                }

                return false;
            });
        } catch (\Throwable $e) {
            Log::error('Shopee token refresh failed', [
                'store_id' => $store->id,
                'shop_id' => $shopId,
                'error' => $e->getMessage(),
            ]);

            return false;
        }
    }

    protected function generateSign($path, $timestamp, $accessToken, $shopId)
    {
        $baseString = $this->partnerId.$path.$timestamp.$accessToken.$shopId;

        return hash_hmac('sha256', $baseString, $this->partnerKey);
    }

    // AMBIL DATA LIST ORDER
    public function getOrderList(string $accessToken, string $shopId, int $timeFrom, int $timeTo)
    {
        $path = '/api/v2/order/get_order_list';
        Log::info('Shopee - Fetching Order List', [
            'partner_id' => $this->partnerId,
            'shop_id' => $shopId,
            'time_from' => $timeFrom,
            'time_to' => $timeTo,
        ]);

        $cursor = '';
        $allOrders = [];
        $result = [];
        $page = 0;

        do {
            $page++;
            $timestamp = time();
            $params = [
                'partner_id' => $this->partnerId,
                'timestamp' => $timestamp,
                'sign' => $this->generateSign($path, $timestamp, $accessToken, $shopId),
                'access_token' => $accessToken,
                'shop_id' => $shopId,
                'time_range_field' => 'update_time',
                'time_from' => $timeFrom,
                'time_to' => $timeTo,
                'page_size' => 100,
            ];

            if ($cursor !== '') {
                $params['cursor'] = $cursor;
            }

            $response = $this->httpClient()->get("{$this->baseUrl}{$path}", $params);
            $result = $response->json() ?? [];

            if (! empty($result['error'])) {
                return $result;
            }

            $pageOrders = $result['response']['order_list'] ?? [];
            foreach ($pageOrders as $order) {
                if (! empty($order['order_sn'])) {
                    $allOrders[$order['order_sn']] = $order;
                }
            }

            $hasMore = (bool) ($result['response']['more'] ?? false);
            $nextCursor = (string) ($result['response']['next_cursor'] ?? '');

            if ($hasMore && ($nextCursor === '' || $nextCursor === $cursor)) {
                Log::warning('Shopee order pagination stopped because cursor did not advance', [
                    'shop_id' => $shopId,
                    'page' => $page,
                ]);
                break;
            }

            $cursor = $nextCursor;
        } while ($hasMore && $page < 100);

        data_set($result, 'response.order_list', array_values($allOrders));
        data_set($result, 'response.more', false);

        Log::info('Shopee - Order List fetched', [
            'shop_id' => $shopId,
            'pages' => $page,
            'orders' => count($allOrders),
        ]);

        return $result;
    }

    // AMBIL DATA LIST RETURN
    public function getReturnList(
        string $accessToken,
        string $shopId,
        int $pageNo,
        int $pageSize = 100,
        ?int $timeFrom = null,
        ?int $timeTo = null
    ) {
        $timestamp = time();
        $path = '/api/v2/returns/get_return_list';
        $sign = $this->generateSign($path, $timestamp, $accessToken, $shopId);

        $query = array_filter([
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $sign,
            'access_token' => $accessToken,
            'shop_id' => $shopId,
            'page_no' => $pageNo,
            'page_size' => $pageSize,
            'create_time_from' => $timeFrom,
            'create_time_to' => $timeTo,
        ], fn ($value) => $value !== null);

        $url = "{$this->baseUrl}{$path}?".http_build_query($query, '', '&', PHP_QUERY_RFC3986);

        $response = $this->httpClient()->get($url);

        return $response->json();
    }

    // AMBIL DATA DETAIL RETURN
    public function getReturnDetail(string $accessToken, string $shopId, string $returnSn)
    {
        $timestamp = time();
        $path = '/api/v2/returns/get_return_detail';
        $sign = $this->generateSign($path, $timestamp, $accessToken, $shopId);

        $url = "{$this->baseUrl}{$path}"
            ."?partner_id={$this->partnerId}"
            ."&timestamp={$timestamp}"
            ."&sign={$sign}"
            ."&access_token={$accessToken}"
            ."&shop_id={$shopId}"
            ."&return_sn={$returnSn}";

        $response = $this->httpClient()->get($url);

        return $response->json();
    }

    public function getReverseTrackingInfo(string $accessToken, string $shopId, string $returnSn): array
    {
        $timestamp = time();
        $path = '/api/v2/returns/get_reverse_tracking_info';
        $sign = $this->generateSign($path, $timestamp, $accessToken, $shopId);

        $url = "{$this->baseUrl}{$path}?".http_build_query([
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $sign,
            'access_token' => $accessToken,
            'shop_id' => $shopId,
            'return_sn' => $returnSn,
        ], '', '&', PHP_QUERY_RFC3986);

        return $this->httpClient()->get($url)->json();
    }

    // AMBIL DATA DETAIL ORDER
    public function getOrderDetails($store, $orderSnList)
    {
        $shop_id = $store->shopee_shop_id;
        $access_token = $this->ensureValidToken($store);

        $path = '/api/v2/order/get_order_detail';
        $timestamp = time();

        $base_string = $this->partnerId.$path.$timestamp.$access_token.$shop_id;
        $sign = hash_hmac('sha256', $base_string, $this->partnerKey);

        $response = $this->httpClient()->get("{$this->baseUrl}{$path}", [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $sign,
            'shop_id' => $shop_id,
            'access_token' => $access_token,
            'order_sn_list' => implode(',', $orderSnList),
            'response_optional_fields' => implode(',', self::ORDER_DETAIL_OPTIONAL_FIELDS),
        ]);

        $result = $response->json() ?? [];

        if (! empty($result['error'])) {
            Log::warning('Shopee order detail API returned an error', [
                'shop_id' => $shop_id,
                'order_count' => count($orderSnList),
                'error' => $result['error'],
                'message' => $result['message'] ?? null,
                'request_id' => $result['request_id'] ?? null,
            ]);
        }

        return $result;
    }

    public static function orderDetailsForSync(mixed $response, array $requestedOrderSns): array
    {
        if (! is_array($response) || ! empty($response['error'])) {
            return [];
        }

        $orders = $response['response']['order_list'] ?? null;
        if (! is_array($orders)) {
            return [];
        }

        $requested = array_fill_keys($requestedOrderSns, true);
        $details = [];
        foreach ($orders as $order) {
            if (! is_array($order)) {
                continue;
            }

            $orderSn = $order['order_sn'] ?? null;
            $status = $order['order_status'] ?? null;
            if (! is_string($orderSn) || ! isset($requested[$orderSn])
                || ! is_string($status) || trim($status) === ''
                || filter_var($order['create_time'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]) === false) {
                continue;
            }

            $details[$orderSn] = $order;
        }

        return $details;
    }

    // AMBIL DATA UANG SETELAH DIPOTONG
    public function getEscrowDetail($store, $orderSnList)
    {
        $shop_id = $store->shopee_shop_id;
        $access_token = $this->ensureValidToken($store);

        $path = '/api/v2/payment/get_escrow_detail';
        $timestamp = time();
        $base_string = $this->partnerId.$path.$timestamp.$access_token.$shop_id;
        $sign = hash_hmac('sha256', $base_string, $this->partnerKey);

        $response = $this->httpClient()->get("{$this->baseUrl}/api/v2/payment/get_escrow_detail", [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $sign,
            'shop_id' => $shop_id,
            'access_token' => $access_token,
            'order_sn' => $orderSnList,
        ]);
        Log::info('Escrow Response', ['body' => $response->body()]);

        return $response->json();
    }

    // AMBIL DATA PRODUCT
    public function getItemList($store)
    {
        $shopId = $store->shopee_shop_id;
        $accessToken = $this->ensureValidToken($store);
        $path = '/api/v2/product/get_item_list';
        $offset = 0;
        $items = [];

        for ($page = 1; $page <= 100; $page++) {
            $timestamp = time();
            $sign = $this->generateSign($path, $timestamp, $accessToken, $shopId);
            $url = "{$this->baseUrl}{$path}"
                ."?partner_id={$this->partnerId}"
                ."&timestamp={$timestamp}"
                ."&sign={$sign}"
                ."&access_token={$accessToken}"
                ."&shop_id={$shopId}"
                ."&offset={$offset}"
                .'&page_size=100'
                .'&item_status=NORMAL'
                .'&item_status=BANNED'
                .'&item_status=UNLIST'
                .'&item_status=REVIEWING'
                .'&item_status=SELLER_DELETE'
                .'&item_status=SHOPEE_DELETE';

            $response = $this->httpClient()->get($url);
            $result = $response->json();

            if (! $response->successful() || ! is_array($result) || ! empty($result['error'])) {
                $message = is_array($result) ? ($result['message'] ?? $result['error'] ?? null) : null;
                throw new RuntimeException('Gagal mengambil daftar produk Shopee'.($message ? ": {$message}" : '.'));
            }

            $pageItems = data_get($result, 'response.item');
            $hasNextPage = data_get($result, 'response.has_next_page');
            if (
                ! is_array($pageItems) || ! is_bool($hasNextPage)
                || collect($pageItems)->contains(fn ($item) => empty($item['item_id']))
            ) {
                throw new RuntimeException('Daftar produk Shopee tidak lengkap.');
            }
            $items = array_merge($items, $pageItems);

            Log::info('Shopee - Item List Page', [
                'store_id' => $store->id,
                'page' => $page,
                'count' => count($pageItems),
                'has_next_page' => $hasNextPage,
            ]);

            if (! $hasNextPage) {
                return $items;
            }

            $nextOffset = (int) data_get($result, 'response.next_offset', $offset + count($pageItems));
            if ($nextOffset <= $offset) {
                throw new RuntimeException('Offset daftar produk Shopee tidak bergerak.');
            }
            $offset = $nextOffset;
        }

        throw new RuntimeException('Daftar produk Shopee melebihi batas halaman sinkronisasi.');
    }

    public function getBoostedList(Store $store): array
    {
        return $this->boostRequest($store, '/api/v2/product/get_boosted_list');
    }

    public function boostItems(Store $store, array $itemIds): array
    {
        if (count($itemIds) < 1 || count($itemIds) > 5) {
            throw new RuntimeException('Pilih 1 sampai 5 produk untuk dinaikkan.');
        }

        return $this->boostRequest($store, '/api/v2/product/boost_item', [
            'item_id_list' => array_map('intval', $itemIds),
        ]);
    }

    private function boostRequest(Store $store, string $path, ?array $body = null): array
    {
        $token = $this->ensureValidToken($store);
        $timestamp = time();
        $query = [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $this->generateSign($path, $timestamp, $token, $store->shopee_shop_id),
            'shop_id' => $store->shopee_shop_id,
            'access_token' => $token,
        ];
        $url = $this->baseUrl.$path;
        $response = $body === null
            ? $this->httpClient()->get($url, $query)
            : $this->httpClient()->post($url.'?'.http_build_query($query), $body);
        $data = $response->json();
        if (! $response->successful() || ! is_array($data) || ! empty($data['error'])) {
            throw new RuntimeException('Shopee boost: '.($data['message'] ?? $data['error'] ?? 'Respons tidak valid')
                .' (request '.($data['request_id'] ?? '-').')');
        }
        if (! is_array($data['response'] ?? null)) {
            throw new RuntimeException('Shopee tidak mengembalikan data boost yang valid.');
        }

        return $data['response'];
    }

    public function getItemBaseInfo($store, array $itemIds)
    {
        $shop_id = $store->shopee_shop_id;
        $access_token = $this->ensureValidToken($store);

        $path = '/api/v2/product/get_item_base_info';
        $timestamp = time();
        $base_string = $this->partnerId.$path.$timestamp.$access_token.$shop_id;
        $sign = hash_hmac('sha256', $base_string, $this->partnerKey);

        $response = $this->httpClient()->get("{$this->baseUrl}/api/v2/product/get_item_base_info", [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $sign,
            'shop_id' => $shop_id,
            'access_token' => $access_token,
            'item_id_list' => implode(',', $itemIds),
        ]);

        $result = $response->json();
        Log::info('Item Base Info Summary', [
            'status' => $response->status(),
            'count' => count($result['response']['item_list'] ?? []),
        ]);

        return $result['response']['item_list'] ?? [];
    }

    public function getItemsVariant($store, array $itemIds)
    {
        $shop_id = $store->shopee_shop_id;
        $access_token = $this->ensureValidToken($store);

        $path = '/api/v2/product/get_model_list';
        $timestamp = time();
        $base_string = $this->partnerId.$path.$timestamp.$access_token.$shop_id;
        $sign = hash_hmac('sha256', $base_string, $this->partnerKey);

        $results = [];
        foreach ($itemIds as $itemId) {
            $response = $this->httpClient()->get("{$this->baseUrl}{$path}", [
                'partner_id' => $this->partnerId,
                'timestamp' => $timestamp,
                'sign' => $sign,
                'shop_id' => $shop_id,
                'access_token' => $access_token,
                'item_id' => $itemId,
            ]);

            $json = $response->json();

            if (! empty($json['error'])) {
                Log::error('Error fetch variant dari Shopee', [
                    'item_id' => $itemId,
                    'error' => $json['error'],
                    'message' => $json['message'] ?? null,
                ]);

                continue;
            }

            $response = $json['response'] ?? [];
            $tierVariation = $response['tier_variation'] ?? [];

            if (empty($response['model'])) {
                Log::info("Item {$itemId} tidak punya variant (single SKU).");
            } else {
                Log::info("Item {$itemId} berhasil ambil ".count($response['model']).' variant.');
            }

            // 🔑 Inject item_id, variant_name, variant_options ke setiap model
            if (! empty($response['model'])) {
                foreach ($response['model'] as &$model) {
                    $model['item_id'] = $itemId;
                    $tierIndex = $model['tier_index'] ?? [];

                    // Fallback jika tidak punya variant / empty tier_index
                    $defaultName = ! empty($model['model_sku']) ? $model['model_sku'] : 'Model '.$model['model_id'];

                    $model['variant_name'] = $this->buildVariantName($tierVariation, $tierIndex, $defaultName);
                    $model['variant_options'] = $this->buildVariantOptions($tierVariation, $tierIndex);
                    $model['variant_image'] = $this->extractVariantImage($tierVariation, $tierIndex);
                }
            }

            $results[$itemId] = $response;
        }

        return $results;
    }

    /**
     * Membangun string variant_name (misal: "Blue - 40") berdasarkan tier_index dan tier_variation.
     */
    private function buildVariantName(array $tierVariation, array $tierIndex, string $defaultName = '')
    {
        if (empty($tierVariation) || empty($tierIndex)) {
            return $defaultName;
        }

        $names = [];
        foreach ($tierIndex as $level => $index) {
            if (isset($tierVariation[$level]['option_list'][$index]['option'])) {
                $names[] = $tierVariation[$level]['option_list'][$index]['option'];
            }
        }

        return ! empty($names) ? implode(' - ', $names) : $defaultName;
    }

    /**
     * Membangun array variant_options untuk masing-masing tier.
     */
    private function buildVariantOptions(array $tierVariation, array $tierIndex)
    {
        $options = [];
        if (empty($tierVariation) || empty($tierIndex)) {
            return $options;
        }

        foreach ($tierIndex as $level => $index) {
            if (isset($tierVariation[$level]['name']) && isset($tierVariation[$level]['option_list'][$index]['option'])) {
                $options[] = [
                    'name' => $tierVariation[$level]['name'],
                    'value' => $tierVariation[$level]['option_list'][$index]['option'],
                ];
            }
        }

        return $options;
    }

    /**
     * Mengekstrak URL gambar varian (misal dari tier warna).
     */
    private function extractVariantImage(array $tierVariation, array $tierIndex)
    {
        if (empty($tierVariation) || empty($tierIndex)) {
            return null;
        }

        // Biasanya gambar hanya ada di tier pertama (level 0)
        $level = 0;
        if (isset($tierIndex[$level])) {
            $index = $tierIndex[$level];
            if (! empty($tierVariation[$level]['option_list'][$index]['image']['image_url'])) {
                return $tierVariation[$level]['option_list'][$index]['image']['image_url'];
            }
        }

        return null;
    }

    // AMBIL DATA TRACKING INFO
    public function getTrackingInfo(Store $store, string $orderSn, string $packageNumber = '')
    {
        $shopId = $store->shopee_shop_id;
        $accessToken = $this->ensureValidToken($store);
        $timestamp = time();
        $path = '/api/v2/logistics/get_tracking_info';

        $sign = $this->generateSign($path, $timestamp, $accessToken, $shopId);

        $url = "{$this->baseUrl}{$path}"
            ."?partner_id={$this->partnerId}"
            ."&timestamp={$timestamp}"
            ."&sign={$sign}"
            ."&access_token={$accessToken}"
            ."&shop_id={$shopId}"
            ."&order_sn={$orderSn}";

        if (! empty($packageNumber)) {
            $url .= "&package_number={$packageNumber}";
        }

        $response = $this->httpClient()->get($url);

        return $response->json();
    }

    public function getShippingParameter(Store $store, string $orderSn, string $packageNumber = ''): array
    {
        $params = ['order_sn' => $orderSn];
        if ($packageNumber !== '' && $packageNumber !== $orderSn) {
            $params['package_number'] = $packageNumber;
        }

        return $this->authorizedGet($store, '/api/v2/logistics/get_shipping_parameter', $params);
    }

    public function shipOrder(Store $store, string $orderSn, array $shipment, string $packageNumber = ''): array
    {
        $body = ['order_sn' => $orderSn] + $shipment;
        if ($packageNumber !== '' && $packageNumber !== $orderSn) {
            $body['package_number'] = $packageNumber;
        }

        return $this->authorizedPost($store, '/api/v2/logistics/ship_order', $body);
    }

    public function getTrackingNumber(Store $store, string $orderSn, string $packageNumber = ''): array
    {
        $params = ['order_sn' => $orderSn];
        if ($packageNumber !== '' && $packageNumber !== $orderSn) {
            $params['package_number'] = $packageNumber;
        }

        return $this->authorizedGet($store, '/api/v2/logistics/get_tracking_number', $params);
    }

    public function getShippingDocumentParameter(Store $store, array $orders): array
    {
        return $this->authorizedPost($store, '/api/v2/logistics/get_shipping_document_parameter', [
            'order_list' => $orders,
        ]);
    }

    public function createShippingDocument(Store $store, array $orders): array
    {
        return $this->authorizedPost($store, '/api/v2/logistics/create_shipping_document', [
            'order_list' => $orders,
        ]);
    }

    public function getShippingDocumentResult(Store $store, array $orders): array
    {
        return $this->authorizedPost($store, '/api/v2/logistics/get_shipping_document_result', [
            'order_list' => $orders,
        ]);
    }

    public function downloadShippingDocument(Store $store, array $orders): Response
    {
        return $this->authorizedPostResponse($store, '/api/v2/logistics/download_shipping_document', [
            'order_list' => $orders,
        ], 60);
    }

    private function authorizedGet(Store $store, string $path, array $params = []): array
    {
        $shopId = (string) $store->shopee_shop_id;
        $accessToken = $this->ensureValidToken($store);
        $timestamp = time();

        $response = $this->httpClient()->get("{$this->baseUrl}{$path}", [
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $this->generateSign($path, $timestamp, $accessToken, $shopId),
            'access_token' => $accessToken,
            'shop_id' => $shopId,
        ] + $params);

        return $response->json() ?? [];
    }

    private function authorizedPost(Store $store, string $path, array $body): array
    {
        return $this->authorizedPostResponse($store, $path, $body)->json() ?? [];
    }

    private function authorizedPostResponse(Store $store, string $path, array $body, int $timeout = 30): Response
    {
        $shopId = (string) $store->shopee_shop_id;
        $accessToken = $this->ensureValidToken($store);
        $timestamp = time();
        $url = "{$this->baseUrl}{$path}?".http_build_query([
            'partner_id' => $this->partnerId,
            'timestamp' => $timestamp,
            'sign' => $this->generateSign($path, $timestamp, $accessToken, $shopId),
            'access_token' => $accessToken,
            'shop_id' => $shopId,
        ], '', '&', PHP_QUERY_RFC3986);

        return $this->httpClient()
            ->timeout($timeout)
            ->acceptJson()
            ->post($url, $body);
    }

    // UPDATE STOCK
    public function updateStock(Store $store, string $itemId, string $modelId, int $stock)
    {
        $shopId = $store->shopee_shop_id;
        $accessToken = $this->ensureValidToken($store);
        $item = $this->getItemBaseInfo($store, [$itemId])[0] ?? [];
        $status = strtoupper(trim((string) ($item['item_status'] ?? '')));
        if ($status === '') {
            throw new RuntimeException('Status terbaru listing Shopee belum dapat dipastikan.');
        }
        if ($status !== 'NORMAL') {
            throw new MarketplaceListingUnavailable($status);
        }
        $sellerStock = $this->resolveSellerStock($store, $itemId, $modelId, $stock, $item);

        $path = '/api/v2/product/update_stock';
        $timestamp = time();
        $sign = $this->generateSign($path, $timestamp, $accessToken, $shopId);

        $url = "{$this->baseUrl}{$path}"
            ."?partner_id={$this->partnerId}"
            ."&timestamp={$timestamp}"
            ."&sign={$sign}"
            ."&access_token={$accessToken}"
            ."&shop_id={$shopId}";

        $stockList = [
            [
                'normal_stock' => $stock,
                'seller_stock' => $sellerStock,
            ],
        ];

        if (! empty($modelId) && $modelId !== '0') {
            $stockList[0]['model_id'] = (int) $modelId;
        }

        $body = [
            'item_id' => (int) $itemId,
            'stock_list' => $stockList,
        ];

        $response = $this->httpClient()->withHeaders([
            'Content-Type' => 'application/json',
        ])->post($url, $body);

        $result = $response->json();

        Log::info('Shopee - Update Stock', [
            'status' => $response->status(),
            'item_id' => $itemId,
            'model_id' => $modelId,
            'stock' => $stock,
            'seller_stock' => $sellerStock,
            'error' => is_array($result) ? ($result['error'] ?? null) : null,
            'message' => is_array($result) ? ($result['message'] ?? null) : null,
            'request_id' => is_array($result) ? ($result['request_id'] ?? null) : null,
            'failure_list' => is_array($result)
                ? data_get($result, 'response.failure_list', [])
                : [],
        ]);

        if (! $response->successful()) {
            $reason = is_array($result)
                ? (string) ($result['message'] ?? $result['error'] ?? '')
                : '';
            $suffix = $reason !== '' ? ": {$reason}" : '.';

            throw new RuntimeException("Shopee menolak pembaruan stok dengan HTTP {$response->status()}{$suffix}");
        }

        if (! is_array($result)) {
            throw new RuntimeException('Shopee mengembalikan respons pembaruan stok yang tidak valid.');
        }

        $error = trim((string) ($result['error'] ?? ''));
        $failures = data_get($result, 'response.failure_list', []);
        $failures = is_array($failures) ? $failures : [];

        if ($error !== '' || $failures !== []) {
            $failureReasons = array_values(array_filter(array_map(
                fn ($failure) => is_array($failure)
                    ? ($failure['failed_reason'] ?? $failure['message'] ?? $failure['error'] ?? null)
                    : null,
                $failures
            )));
            $reason = implode('; ', $failureReasons)
                ?: (string) ($result['message'] ?? $error ?: 'Alasan tidak diberikan');

            throw new RuntimeException("Shopee menolak pembaruan stok: {$reason}");
        }

        return $result;
    }

    /**
     * Build the stock payload from Shopee's current warehouse structure.
     */
    private function resolveSellerStock(
        Store $store,
        string $itemId,
        string $modelId,
        int $stock,
        array $item,
    ): array {
        $currentSellerStock = [];

        if ($modelId !== '' && $modelId !== '0') {
            $variantResponse = $this->getItemsVariant($store, [$itemId]);
            if (! isset($variantResponse[$itemId])) {
                throw new RuntimeException('Varian terbaru listing Shopee belum dapat dipastikan.');
            }
            $models = $variantResponse[$itemId]['model'] ?? [];
            $model = collect($models)->first(fn ($model) => (string) ($model['model_id'] ?? '') === $modelId);
            $status = $model['model_status'] ?? null;
            if (! $model || ! VariantProduct::allowsStockSync($status)) {
                throw new MarketplaceListingUnavailable($status ?? 'UNAVAILABLE', variant: true);
            }
            $currentSellerStock = data_get($model, 'stock_info_v2.seller_stock', []);
        } else {
            $currentSellerStock = data_get($item, 'stock_info_v2.seller_stock', []);
        }

        return $this->allocateSellerStock(
            is_array($currentSellerStock) ? $currentSellerStock : [],
            max(0, $stock)
        );
    }

    /**
     * Keep the existing warehouse distribution while matching the master total.
     */
    private function allocateSellerStock(array $currentSellerStock, int $targetStock): array
    {
        $locations = array_values(array_filter(
            $currentSellerStock,
            fn ($entry) => is_array($entry)
                && ! empty($entry['location_id'])
                && ($entry['if_saleable'] ?? true) !== false
        ));

        if ($locations === []) {
            return [['stock' => $targetStock]];
        }

        $weights = array_map(
            fn ($entry) => max(0, (int) ($entry['stock'] ?? 0)),
            $locations
        );
        $weightTotal = array_sum($weights);
        $allocated = array_fill(0, count($locations), 0);

        if ($weightTotal > 0) {
            foreach ($weights as $index => $weight) {
                $allocated[$index] = (int) floor($targetStock * $weight / $weightTotal);
            }

            $remainder = $targetStock - array_sum($allocated);
            $largestIndex = array_keys($weights, max($weights), true)[0];
            $allocated[$largestIndex] += $remainder;
        } else {
            $allocated[0] = $targetStock;
        }

        return array_map(
            fn ($entry, $index) => [
                'location_id' => (string) $entry['location_id'],
                'stock' => $allocated[$index],
            ],
            $locations,
            array_keys($locations)
        );
    }
}
