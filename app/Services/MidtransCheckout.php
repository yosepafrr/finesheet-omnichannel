<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class MidtransCheckout
{
    public function __construct(private readonly SubscriptionService $subscriptions) {}

    public function enabled(): bool
    {
        return filled(config('services.midtrans.server_key')) && filled(config('services.midtrans.signature_secret'));
    }

    private function host(string $subdomain): string
    {
        return 'https://'.$subdomain.(config('services.midtrans.production') ? '' : '.sandbox').'.midtrans.com';
    }

    public function embeddedConfig(): ?array
    {
        if (! $this->enabled() || ! filled(config('services.midtrans.client_key'))) {
            return null;
        }

        return [
            'client_key' => config('services.midtrans.client_key'),
            'script_url' => $this->host('app').'/snap/snap.js',
        ];
    }

    public function start(User $owner, array $data): string
    {
        abort_unless($this->enabled(), 503, 'Pembayaran Midtrans belum dikonfigurasi.');
        return DB::transaction(function () use ($owner, $data) {
            $owner = User::lockForUpdate()->findOrFail($owner->id);
            $quote = $this->subscriptions->quote($owner->id, $data['plan'], $data['period'], $data['code'] ?? null);
            if ($quote['amount'] <= 0 || $quote['amount'] !== (int) $data['amount']) {
                throw ValidationException::withMessages(['amount' => 'Harga berubah. Periksa kembali total pembayaran.']);
            }
            $pending = DB::table('billing_transactions')->where('user_id', $owner->id)->where('status', 'pending')->first();
            if ($pending) {
                if ($pending->gateway === 'midtrans' && $pending->amount === $quote['amount']
                    && $pending->period === $quote['period'] && $pending->plan_code === $quote['plan']
                    && $pending->voucher_id === $quote['voucher_id'] && $pending->checkout_url) {
                    return $pending->checkout_url;
                }
                throw ValidationException::withMessages(['plan' => 'Selesaikan tagihan yang masih menunggu pembayaran terlebih dahulu.']);
            }
            $cycle = $this->subscriptions->paymentHistory($owner)[0];
            if (in_array($cycle['status'], ['paid', 'complimentary', 'partial'], true)
                || $cycle['transaction_id'] || $this->subscriptions->subscriptions()->where('user_id', $owner->id)->exists()) {
                throw ValidationException::withMessages(['plan' => 'Periode ini sudah memiliki pembayaran atau langganan aktif.']);
            }
            $invoice = 'FS-'.Str::ulid();
            $host = $this->host('app');
            $result = Http::withBasicAuth(config('services.midtrans.server_key'), '')->acceptJson()->timeout(12)
                ->post($host.'/snap/v1/transactions', [
                    'transaction_details' => ['order_id' => $invoice, 'gross_amount' => $quote['amount']],
                    'customer_details' => ['first_name' => $owner->name, 'email' => $owner->email],
                    'callbacks' => ['finish' => url('/subscription')],
                ]);
            $url = $result->json('redirect_url');
            $token = $result->json('token');
            abort_unless($result->successful() && is_string($url) && str_starts_with($url, $host.'/snap/')
                && is_string($token) && filled($token), 502, 'Midtrans belum dapat membuat pembayaran.');
            DB::table('billing_transactions')->insert([
                'user_id' => $owner->id, 'invoice_number' => $invoice, 'customer_name' => $owner->name,
                'customer_email' => $owner->email, 'plan_code' => $quote['plan'],
                'plan_name' => DB::table('plans')->where('code', $quote['plan'])->value('name'),
                'period' => $quote['period'], 'list_price' => $quote['list_price'], 'discount' => $quote['discount'],
                'amount' => $quote['amount'], 'status' => 'pending', 'gateway' => 'midtrans',
                'checkout_url' => $url, 'snap_token' => $token, 'period_start' => $quote['starts_at'], 'period_end' => $quote['ends_at'],
                'override_id' => $quote['override_id'], 'voucher_id' => $quote['voucher_id'],
                'voucher_benefit_end' => $quote['benefit_ends_at'], 'created_at' => now(), 'updated_at' => now(),
            ]);

            return $url;
        });
    }

    public function webhook(array $data): void
    {
        abort_unless($this->enabled(), 503);
        $expected = hash('sha512', $data['order_id'].$data['status_code'].$data['gross_amount'].config('services.midtrans.signature_secret'));
        abort_unless(hash_equals($expected, $data['signature_key']), 403);
        $this->verify($data['order_id']);
    }

    public function cancel(User $owner, string $invoice): string
    {
        abort_unless($this->enabled(), 503);
        $payment = DB::table('billing_transactions')->where('gateway', 'midtrans')
            ->where('user_id', $owner->id)->where('invoice_number', $invoice)->first();
        abort_unless($payment, 404);
        if ($payment->status !== 'pending') {
            return $payment->status;
        }

        $this->verify($invoice, $owner->id);
        $current = DB::table('billing_transactions')->find($payment->id);
        if ($current->status !== 'pending') {
            return $current->status;
        }
        $response = Http::withBasicAuth(config('services.midtrans.server_key'), '')->acceptJson()->timeout(12)
            ->post($this->host('api').'/v2/'.$invoice.'/cancel');
        // The status endpoint is authoritative, including when payment wins the race.
        $this->verify($invoice, $owner->id);
        $status = DB::table('billing_transactions')->where('id', $payment->id)->value('status');
        if ($status === 'pending') {
            $message = $response->status() === 403 || (string) $response->json('status_code') === '403'
                ? 'Midtrans menolak pembatalan. Hubungi admin untuk memeriksa izin Cancel transaction.'
                : 'Midtrans belum mengonfirmasi pembatalan. Periksa status transaksi sebelum mencoba lagi.';
            throw ValidationException::withMessages(['invoice' => $message]);
        }

        return $status;
    }

    public function verify(string $invoice, ?int $ownerId = null): void
    {
        abort_unless($this->enabled(), 503);
        $payment = DB::table('billing_transactions')->where('gateway', 'midtrans')->where('invoice_number', $invoice)
            ->when($ownerId, fn ($q) => $q->where('user_id', $ownerId))->first();
        abort_unless($payment, 404);
        if ($payment->status !== 'pending') {
            return;
        }
        $response = Http::withBasicAuth(config('services.midtrans.server_key'), '')->acceptJson()->timeout(12)
            ->get($this->host('api').'/v2/'.$invoice.'/status');
        $data = $response->json();
        if (($data['status_code'] ?? null) === '404') {
            return;
        }
        abort_unless($response->successful() && ($data['order_id'] ?? '') === $invoice
            && ($data['currency'] ?? '') === 'IDR' && preg_match('/^\d+(?:\.0+)?$/', $data['gross_amount'] ?? '')
            && (int) $data['gross_amount'] === $payment->amount && filled($data['transaction_id'] ?? null), 502);
        $status = $data['transaction_status'] ?? '';
        $paid = in_array($status, ['settlement', 'capture'], true) && ($data['fraud_status'] ?? 'accept') === 'accept';
        if (! $paid && ! in_array($status, ['cancel', 'deny', 'expire', 'failure'], true)) {
            return;
        }
        DB::transaction(function () use ($payment, $data, $status, $paid) {
            User::lockForUpdate()->findOrFail($payment->user_id);
            $row = DB::table('billing_transactions')->lockForUpdate()->find($payment->id);
            if ($row->status !== 'pending') {
                return;
            }
            $changes = ['gateway_reference' => $data['transaction_id'], 'payment_method' => $data['payment_type'] ?? 'midtrans',
                'updated_at' => now(), 'checkout_url' => null, 'snap_token' => null, 'status' => $status === 'cancel' ? 'cancelled' : 'reversed'];
            if ($paid) {
                $changes['subscription_id'] = DB::table('subscriptions')->insertGetId([
                    'user_id' => $row->user_id, 'plan_code' => $row->plan_code, 'period' => $row->period,
                    'starts_at' => $row->period_start, 'ends_at' => $row->period_end,
                    'status' => now()->lt($row->period_end) ? 'active' : 'expired', 'created_at' => now(), 'updated_at' => now(),
                ]);
                $changes['status'] = 'paid';
                $changes['paid_at'] = now();
                $changes['receipt_number'] = 'RC-'.Str::ulid();
                if ($row->voucher_id) {
                    DB::table('voucher_redemptions')->insertOrIgnore([
                        'voucher_id' => $row->voucher_id, 'user_id' => $row->user_id, 'plan_code' => $row->plan_code,
                        'redeemed_at' => now(), 'benefit_ends_at' => $row->voucher_benefit_end,
                    ]);
                }
            }
            DB::table('billing_transactions')->where('id', $row->id)->update($changes);
            DB::table('billing_events')->insert([
                'billing_transaction_id' => $row->id, 'gateway' => 'midtrans', 'event_reference' => $data['transaction_id'].':'.$status,
                'verified' => true, 'status' => $status, 'received_at' => now(),
            ]);
            app(StorePlanSelection::class)->reconcile($row->user_id);
        });
    }
}
