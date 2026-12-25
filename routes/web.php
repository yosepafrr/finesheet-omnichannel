<?php

use App\Http\Controllers\Api\AccessProfileController;
use App\Http\Controllers\Api\AccessSessionController;
use App\Http\Controllers\Api\CashflowController;
use App\Http\Controllers\Api\FulfillmentSettingController;
use App\Http\Controllers\Api\ManualOrderController;
use App\Http\Controllers\Api\MasterProductController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\OrderFulfillmentController;
use App\Http\Controllers\Api\OrderSyncController;
use App\Http\Controllers\Api\PayableController;
use App\Http\Controllers\Api\ProductController;
use App\Http\Controllers\Api\ProfileController;
use App\Http\Controllers\Api\AccountIdentityController;
use App\Http\Controllers\Auth\GoogleAuthController;
use App\Http\Controllers\Api\ProfitController;
use App\Http\Controllers\Api\SkuSyncController;
use App\Http\Controllers\Api\StoreController;
use App\Http\Controllers\Api\StockProfileController;
use App\Http\Controllers\Api\ShopeeBoostController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\ShopeeController;
use App\Http\Controllers\ShopeeWebhookController;
use App\Http\Controllers\TiktokAdsController;
use App\Http\Controllers\TikTokController;
use App\Http\Controllers\TiktokWebhookController;
use App\Jobs\SyncShopeeProductJob;
use App\Jobs\SyncTiktokProductJob;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Auth Routes (Login, Register, Logout)
require __DIR__.'/auth.php';

Route::prefix('admin')->controller(\App\Http\Controllers\InternalStaffController::class)->group(function () {
    Route::get('/', 'dashboard');
    Route::get('/login', 'loginPage');
    Route::post('/login', 'login')->middleware('throttle:5,1');
    Route::post('/logout', 'logout');
    Route::post('/password', 'changePassword')->middleware('throttle:5,1');
    Route::get('/finance', 'dashboard');
    Route::get('/finance/customers', 'customers');
    Route::get('/finance/customers/{ownerId}/payments', 'paymentHistory')->whereNumber('ownerId');
    Route::post('/finance/customers/{ownerId}/payments', 'settlePayment')->whereNumber('ownerId');
    Route::post('/finance/customers/{ownerId}/payments/revoke-initial', 'revokeInitialPayment')->whereNumber('ownerId');
    Route::delete('/finance/customers/{ownerId}/payments/{id}', 'revokePayment')->whereNumber(['ownerId', 'id']);
    Route::get('/finance/customers/{ownerId}/rules', 'subscriptionRules')->whereNumber('ownerId');
    Route::post('/finance/customers/{ownerId}/rules', 'storeOverride')->whereNumber('ownerId');
    Route::delete('/finance/customers/{ownerId}/rules/{id}', 'revokeOverride')->whereNumber(['ownerId', 'id']);
    Route::post('/finance/vouchers', 'storeVoucher');
    Route::delete('/finance/vouchers/{id}', 'revokeVoucher')->whereNumber('id');
    Route::post('/finance/bills', 'storeBill');
    Route::put('/finance/bills/{id}/paid', 'markBillPaid')->whereNumber('id');
    Route::get('/staff', 'dashboard');
    Route::post('/staff', 'store');
    Route::put('/staff/{id}', 'update')->whereNumber('id');
    Route::delete('/staff/{id}', 'destroy')->whereNumber('id');
});

// Auth-protected React SPA API Endpoints
Route::middleware(['auth', 'verified', 'access.profile'])->group(function () {
    Route::get('/dashboard/stats', [DashboardController::class, 'stats'])->name('dashboard.stats');

    Route::prefix('api')->group(function () {
        Route::prefix('subscription')->controller(\App\Http\Controllers\Api\SubscriptionController::class)->group(function () {
            Route::get('/', 'index');
            Route::post('/quote', 'quote')->middleware('throttle:30,1');
            Route::post('/checkout', 'checkout')->middleware('throttle:10,1');
            Route::post('/payment-status', 'paymentStatus')->middleware('throttle:30,1');
            Route::post('/cancel-payment', 'cancelPayment')->middleware('throttle:10,1');
            Route::post('/activate', 'activate')->middleware('throttle:10,1');
            Route::get('/receipts/{id}', 'receipt')->whereNumber('id');
        });
        Route::get('/user', function (Request $request) {
            return response()->json(['id' => $request->user()->id]);
        });
        Route::get('/access/context', [AccessSessionController::class, 'context']);
        Route::get('/account-notifications', [\App\Http\Controllers\Api\AccountNotificationController::class, 'index']);
        Route::patch('/account-notifications/read-all', [\App\Http\Controllers\Api\AccountNotificationController::class, 'readAll']);
        Route::patch('/account-notifications/{id}', [\App\Http\Controllers\Api\AccountNotificationController::class, 'update'])->whereNumber('id');
        Route::post('/access/switch-profile', [AccessSessionController::class, 'switchProfile']);
        Route::post('/access/switch-owner', [AccessSessionController::class, 'switchOwner']);
        Route::get('/access-profiles', [AccessProfileController::class, 'index']);
        Route::post('/access-profiles', [AccessProfileController::class, 'store']);
        Route::put('/access-profiles/{profile}', [AccessProfileController::class, 'update']);
        Route::delete('/access-profiles/{profile}', [AccessProfileController::class, 'destroy']);
        Route::put('/profile', [ProfileController::class, 'update']);
        Route::get('/profile/identities', [AccountIdentityController::class, 'index']);
        Route::post('/profile/{kind}/request', [AccountIdentityController::class, 'requestVerification'])->whereIn('kind', ['email', 'phone'])->middleware('throttle:10,1');
        Route::post('/profile/{kind}/verify', [AccountIdentityController::class, 'verify'])->whereIn('kind', ['email', 'phone'])->middleware('throttle:10,1');
        Route::delete('/profile/phone', [AccountIdentityController::class, 'removePhone'])->middleware('throttle:10,1');
        Route::post('/profile/google/connect', [GoogleAuthController::class, 'connect'])->middleware('throttle:10,1');
        Route::delete('/profile/google', [GoogleAuthController::class, 'disconnect'])->middleware('throttle:10,1');
        Route::put('/profile/password', [ProfileController::class, 'updatePassword']);
        Route::get('/stores', [StoreController::class, 'index']);
        Route::put('/stores/plan-selection', [StoreController::class, 'selectForPlan']);
        Route::delete('/stores/{id}', [StoreController::class, 'destroy']);
        Route::get('/products', [ProductController::class, 'index']);
        Route::get('/shopee-boost', [ShopeeBoostController::class, 'index']);
        Route::get('/shopee-boost/stores/{storeId}/products', [ShopeeBoostController::class, 'products']);
        Route::put('/shopee-boost/stores/{storeId}', [ShopeeBoostController::class, 'update']);
        Route::post('/shopee-boost/stores/{storeId}/refresh', [ShopeeBoostController::class, 'refresh'])->middleware('throttle:12,1');
        Route::get('/master-products', [MasterProductController::class, 'index']);
        Route::get('/master-products/filters', [MasterProductController::class, 'filters']);
        Route::get('/master-products/components', [MasterProductController::class, 'components']);
        Route::post('/master-products', [MasterProductController::class, 'store']);
        Route::post('/master-products/bulk', [MasterProductController::class, 'bulkStore']);
        Route::post('/master-products/convert-marketplace', [MasterProductController::class, 'convertMarketplace']);
        Route::get('/master-products/variants/selection', [MasterProductController::class, 'selection']);
        Route::get('/master-products/inventory', [MasterProductController::class, 'inventoryIndex']);
        Route::get('/master-products/inventory/filters', [MasterProductController::class, 'filters'])->name('inventory.filters');
        Route::get('/master-products/stock-profiles', [StockProfileController::class, 'index']);
        Route::get('/master-products/stock-dashboard', [StockProfileController::class, 'dashboard']);
        Route::get('/master-products/stock-dashboard/orders/{variantId}', [StockProfileController::class, 'orders'])->whereNumber('variantId');
        Route::post('/master-products/stock-profiles', [StockProfileController::class, 'store']);
        Route::put('/master-products/stock-profiles/assign', [StockProfileController::class, 'assign']);
        Route::put('/master-products/stock-profiles/{profileId}', [StockProfileController::class, 'update'])->whereNumber('profileId');
        Route::put('/master-products/variants/bulk', [MasterProductController::class, 'bulkUpdateVariants']);
        Route::put('/master-products/variants/bulk/data', [MasterProductController::class, 'bulkUpdateData']);
        Route::delete('/master-products/variants/bulk', [MasterProductController::class, 'bulkDestroyVariants']);
        Route::put('/master-products/variants/supplier', [MasterProductController::class, 'updateSuppliers']);
        Route::post('/master-products/variants/bulk/push', [MasterProductController::class, 'bulkPushVariants']);
        Route::get('/master-products/{id}', [MasterProductController::class, 'show']);
        Route::put('/master-products/{id}', [MasterProductController::class, 'update']);
        Route::put('/master-products/{productId}/variants/{variantId}', [MasterProductController::class, 'updateVariant']);
        Route::get('/master-products/{productId}/variants/{variantId}/inventory', [MasterProductController::class, 'inventory']);
        Route::post('/master-products/{productId}/variants/{variantId}/inventory/adjustments', [MasterProductController::class, 'adjustInventory']);
        Route::put('/master-products/{productId}/variants/{variantId}/inventory', [MasterProductController::class, 'updateInventory']);
        Route::delete('/master-products/{productId}/variants/{variantId}', [MasterProductController::class, 'destroyVariant']);
        Route::post('/master-products/{productId}/variants/{variantId}/push', [MasterProductController::class, 'pushVariant']);
        Route::delete('/master-products/{id}', [MasterProductController::class, 'destroy']);
        Route::put('/products/{id}/hpp', [ProductController::class, 'updateItemHpp']);
        Route::put('/products/supplier', [ProductController::class, 'updateSuppliers']);
        Route::put('/variants/bulk/hpp', [ProductController::class, 'updateBulkVariantHpp']);
        Route::put('/variants/{id}/hpp', [ProductController::class, 'updateVariantHpp']);

        // SKU Sync Routes
        Route::get('/sku-sync/detect', [SkuSyncController::class, 'detect']);

        Route::post('/sync/products', function (Request $request) {
            $storeId = $request->input('store_id');
            if ($storeId) {
                $store = $request->user()->stores()->find($storeId);
                if ($store) {
                    abort_unless($store->isWithinPlan(), 403, 'Toko ini berada di luar batas paket.');
                    if ($store->platform === 'Shopee') {
                        dispatch(new SyncShopeeProductJob($storeId))->onQueue('products');
                    } elseif ($store->platform === 'Tiktokshop') {
                        dispatch(new SyncTiktokProductJob($storeId))->onQueue('products');
                    }

                    return response()->json(['message' => 'Product sync started for store '.$store->store_name]);
                }

                return response()->json(['message' => 'Store not found'], 404);
            }

            $request->user()->stores()->whereIn('id', app(\App\Services\PlanAccess::class)->activeStoreIds($request->user()))->get()->each(function ($store) {
                if ($store->platform === 'Shopee') {
                    dispatch(new SyncShopeeProductJob($store->id))->onQueue('products');
                } elseif ($store->platform === 'Tiktokshop') {
                    dispatch(new SyncTiktokProductJob($store->id))->onQueue('products');
                }
            });

            return response()->json(['message' => 'Product sync started']);
        });
        Route::get('/orders', [OrderController::class, 'index']);
        Route::get('/manual-orders/options', [ManualOrderController::class, 'options']);
        Route::get('/manual-orders/accounts', [ManualOrderController::class, 'accounts']);
        Route::post('/manual-orders', [ManualOrderController::class, 'store']);
        Route::patch('/manual-orders/{id}', [ManualOrderController::class, 'update']);
        Route::get('/orders/{id}/fulfillment-options', [OrderFulfillmentController::class, 'options']);
        Route::post('/orders/fulfillment/arrange', [OrderFulfillmentController::class, 'arrange']);
        Route::get('/orders/fulfillment/status', [OrderFulfillmentController::class, 'status']);
        Route::post('/orders/fulfillment/shipping-labels', [OrderFulfillmentController::class, 'labels']);
        Route::post('/orders/fulfillment/shipping-label-jobs', [OrderFulfillmentController::class, 'createLabelJob']);
        Route::get('/orders/fulfillment/shipping-label-jobs/{token}', [OrderFulfillmentController::class, 'labelJobStatus']);
        Route::get('/orders/fulfillment/shipping-label-jobs/{token}/document', [OrderFulfillmentController::class, 'labelJobDocument']);
        Route::post('/orders/fulfillment/picking-list', [OrderFulfillmentController::class, 'pickingList']);
        Route::get('/orders/{id}/shipping-label', [OrderFulfillmentController::class, 'label']);
        Route::patch('/orders/{id}/shipping-label-status', [OrderFulfillmentController::class, 'updateLabelPrintStatus']);
        Route::get('/fulfillment-settings', [FulfillmentSettingController::class, 'index']);
        Route::put('/fulfillment-settings/stores', [FulfillmentSettingController::class, 'bulkUpdate']);
        Route::put('/fulfillment-settings/stores/{storeId}', [FulfillmentSettingController::class, 'update']);
        Route::get('/orders/{id}', [OrderController::class, 'show']);
        Route::get('/sync/orders/status', [OrderSyncController::class, 'status']);
        Route::post('/sync/orders', [OrderSyncController::class, 'store']);
        Route::get('/profit-tracker', [ProfitController::class, 'index']);
        Route::get('/profit-tracker/breakdown', [ProfitController::class, 'breakdown']);
        Route::get('/cashflow', [CashflowController::class, 'index']);
        Route::put('/cashflow/inventory-inclusion', [CashflowController::class, 'updateInventoryInclusion']);
        Route::get('/cashflow/profit', [CashflowController::class, 'profit']);
        Route::post('/cashflow/integrations/marketplace-escrow', [CashflowController::class, 'integrateMarketplaceEscrow']);
        Route::post('/cashflow/accounts', [CashflowController::class, 'storeAccount']);
        Route::match(['put', 'patch'], '/cashflow/accounts/{id}', [CashflowController::class, 'updateAccount']);
        Route::delete('/cashflow/accounts/{id}', [CashflowController::class, 'destroyAccount']);
        Route::post('/cashflow/obligations', [CashflowController::class, 'storeObligation']);
        Route::put('/cashflow/obligations/{id}', [CashflowController::class, 'updateObligation']);
        Route::delete('/cashflow/obligations/{id}', [CashflowController::class, 'destroyObligation']);
        Route::post('/cashflow/transactions', [CashflowController::class, 'storeTransaction']);
        Route::post('/cashflow/transfers', [CashflowController::class, 'storeTransfer']);
        Route::put('/cashflow/transactions/{id}', [CashflowController::class, 'updateTransaction']);
        Route::delete('/cashflow/transactions/{id}', [CashflowController::class, 'destroyTransaction']);
        Route::get('/tiktok-ads/status', [TiktokAdsController::class, 'status']);
        Route::post('/tiktok-ads/sync', [TiktokAdsController::class, 'sync']);
        Route::get('/tiktok-ads/campaigns', [TiktokAdsController::class, 'campaigns']);
        Route::put('/tiktok-ads/accounts/{accountId}/store', [TiktokAdsController::class, 'updateStore']);
        Route::delete('/tiktok-ads/accounts/{accountId}', [TiktokAdsController::class, 'destroyAccount']);

        // Payable Routes
        Route::get('/payable/config', [PayableController::class, 'getConfig']);
        Route::post('/payable/config', [PayableController::class, 'updateConfig']);
        Route::post('/payable/config/duration', [PayableController::class, 'updateDuration']);
        Route::post('/payable/sync', [PayableController::class, 'sync']);
        Route::get('/payable/sync-status', [PayableController::class, 'syncStatus']);
        Route::get('/payable/periods', [PayableController::class, 'getPeriods']);
        Route::post('/payable/periods/manual', [PayableController::class, 'createManualPeriod']);
        Route::delete('/payable/periods/{id}', [PayableController::class, 'destroy']);
        Route::get('/payable/periods/{id}/details', [PayableController::class, 'getPeriodDetails']);
        Route::put('/payable/periods/{id}/status', [PayableController::class, 'updatePaymentStatus']);
        Route::post('/payable/periods/{id}/payments', [PayableController::class, 'addPayment']);
        Route::put('/payable/payments/{id}', [PayableController::class, 'updatePayment']);
        Route::delete('/payable/payments/{id}', [PayableController::class, 'deletePayment']);
        Route::get('/payable/events/search', [PayableController::class, 'searchEvents']);
        Route::get('/payable/events/reassign-options', [PayableController::class, 'getReassignOptions']);
        Route::post('/payable/events/reassign', [PayableController::class, 'reassignEvents']);

        // Supplier Routes
        Route::get('/payable/suppliers', [PayableController::class, 'getSuppliers']);
        Route::post('/payable/suppliers', [PayableController::class, 'createSupplier']);
        Route::put('/payable/suppliers/{id}', [PayableController::class, 'updateSupplier']);
        Route::delete('/payable/suppliers/{id}', [PayableController::class, 'deleteSupplier']);
        Route::post('/payable/suppliers/onboarding-single', [PayableController::class, 'onboardingSingle']);
        Route::post('/payable/suppliers/onboarding-multiple', [PayableController::class, 'onboardingMultiple']);
        Route::get('/payable/suppliers/products', [PayableController::class, 'getProductsForMapping']);
        Route::post('/payable/suppliers/assign-products', [PayableController::class, 'assignProducts']);

    });
});

// SHOPEE AUTHORIZATION
Route::middleware(['auth', 'verified', 'access.profile'])->group(function () {
    Route::get('/connect/shopee', [ShopeeController::class, 'redirectToShopee'])->name('shopee.connect');
    Route::get('/shopee/callback', [ShopeeController::class, 'handleShopeeCallback'])->name('shopee.callback');
});

// UPDATE PRODUCTS
Route::middleware(['auth', 'verified', 'access.profile'])->group(function () {
    Route::get('/shopee/update-product', [ShopeeController::class, 'updateProducts'])->name('shopee.update-product');
});

// GET SHOPEE ORDERS
Route::middleware(['auth', 'verified', 'access.profile'])->group(function () {
    Route::get('/shopee/orders', [ShopeeController::class, 'getShopeeOrders'])->name('shopee.orders');
});

// Tiktok SHOP AUTHORIZATION
Route::middleware(['auth', 'verified', 'access.profile'])->group(function () {
    Route::get('/tiktok/callback', [TikTokController::class, 'handleTiktokCallback'])->name('tiktok.callback');
    Route::get('/connect/tiktok', [TikTokController::class, 'redirectToTiktok'])->name('tiktok.connect');
    Route::get('/connect/tiktok-ads', [TiktokAdsController::class, 'redirectToTiktokAds'])->name('tiktok-ads.connect');
    Route::get('/tiktok-ads/callback', [TiktokAdsController::class, 'handleTiktokAdsCallback'])->name('tiktok-ads.callback');
});

// WEBHOOK ROUTE
Route::post('/webhook/shopee', [ShopeeWebhookController::class, 'handleWebhook']);
Route::post('/webhook/midtrans', [\App\Http\Controllers\Api\SubscriptionController::class, 'midtransWebhook']);
Route::post('/webhook/tiktok', [TiktokWebhookController::class, 'handleWebhook']);

// Hide the retired public profile and portrait before the SPA catch-all.
Route::get('/meet-the-creators', static fn () => abort(404));
Route::get('/images/yosep.jpg', static fn () => abort(404));

// React SPA entry point for direct links and refreshes. Keep after server routes.
Route::view('/{any?}', 'react')->where('any', '.*')->name('react');
