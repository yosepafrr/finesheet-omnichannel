<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class SubscriptionService
{
    private const CYCLE_DAYS = 30;
    private const GRACE_DAYS = 14;

    public function plans()
    {
        return DB::table('plans')->orderBy('monthly_price')->get();
    }

    public function overrides(): Builder
    {
        return DB::table('subscription_overrides')
            ->whereNull('revoked_at')->where('starts_at', '<=', now())
            ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()));
    }

    public function subscriptions(): Builder
    {
        return DB::table('subscriptions')->where('status', 'active')
            ->where('starts_at', '<=', now())->where('ends_at', '>', now());
    }

    public function current(int $ownerId): array
    {
        $grant = $this->overrides()->where('user_id', $ownerId)->where('kind', 'free')->latest('id')->first();
        $subscription = $grant ?? $this->overrides()->where('user_id', $ownerId)->where('kind', 'plan')->latest('id')->first()
            ?? $this->subscriptions()->where('user_id', $ownerId)->latest('id')->first()
            ?? $this->overrides()->where('user_id', $ownerId)->where('kind', 'transition')->latest('id')->first();
        if (! $subscription) {
            $subscription = DB::table('billing_transactions')->where('user_id', $ownerId)
                ->where('status', 'paid')->where('period_end', '<=', now())
                ->where('period_end', '>', today()->subDays(self::GRACE_DAYS))
                ->orderByDesc('period_end')->first();
        }

        return [
            'plan' => $subscription->plan_code ?? 'free',
            'period' => $subscription->period ?? null,
            'ends_at' => $subscription->ends_at ?? $subscription->period_end ?? null,
            'complimentary' => $grant !== null,
            'transition' => ($subscription->kind ?? null) === 'transition',
        ];
    }

    private function cycleStart(User $owner, Carbon $now): Carbon
    {
        $registered = ($owner->created_at ?? $now)->copy()->startOfDay();
        $days = max(0, (int) $registered->diffInDays($now->copy()->startOfDay(), false));

        return $registered->addDays(intdiv($days, self::CYCLE_DAYS) * self::CYCLE_DAYS);
    }

    public function orderUsage(iterable $owners): array
    {
        $now = now();
        $groups = [];
        $usage = [];
        foreach ($owners as $owner) {
            $start = $this->cycleStart($owner, $now);
            $groups[$start->toDateString()][] = $owner->id;
            $usage[$owner->id] = [
                'orders' => 0,
                'cycle_start' => $start->toDateString(),
                'reset_date' => $start->copy()->addDays(self::CYCLE_DAYS)->toDateString(),
            ];
        }
        if (! $groups) {
            return [];
        }

        // Group owners by their cycle boundary so the entire page uses one count query.
        $counts = DB::table('orders')->join('stores', 'stores.id', '=', 'orders.store_id')
            ->where('orders.ready_to_ship_at', '<=', $now)
            ->where(function ($query) use ($groups, $now) {
                foreach ($groups as $start => $ids) {
                    $query->orWhere(function ($q) use ($start, $ids, $now) {
                        $q->whereIn('stores.user_id', $ids)->where('orders.ready_to_ship_at', '>=', $start);
                    });
                }
            })
            ->groupBy('stores.user_id')->selectRaw('stores.user_id, count(*) as total')->get();
        foreach ($counts as $count) {
            $usage[$count->user_id]['orders'] = (int) $count->total;
        }

        return $usage;
    }

    public function usage(User $owner): array
    {
        return [
            'stores' => app(PlanAccess::class)->visibleStores($owner)->count(),
            'operators' => count(app(PlanAccess::class)->activeOperatorIds($owner)),
            ...$this->orderUsage([$owner])[$owner->id],
        ];
    }

    public function paymentHistory(User $owner): array
    {
        return $this->paymentHistories([$owner])[$owner->id];
    }

    public function paymentHistories(array $owners): array
    {
        $ids = array_map(fn (User $owner) => $owner->id, $owners);
        $transactions = DB::table('billing_transactions')->whereIn('user_id', $ids)->where('status', '!=', 'reversed')
            ->select('user_id', 'id', 'invoice_number', 'plan_code', 'plan_name', 'period', 'amount', 'status', 'paid_at', 'receipt_number',
                'period_start', 'period_end', 'created_at', 'gateway', 'gateway_reference', 'payment_method', 'subscription_id')
            ->latest('id')->get()->groupBy('user_id');
        $overrides = DB::table('subscription_overrides')->whereIn('user_id', $ids)->latest('id')->get()->groupBy('user_id');
        $received = [];
        foreach (DB::table('manual_payment_events')->whereIn('billing_transaction_id', $transactions->flatten()->pluck('id'))
            ->orderBy('id')->get(['billing_transaction_id', 'action', 'amount']) as $event) {
            $id = $event->billing_transaction_id;
            $received[$id] = $event->action === 'revoked' ? 0 : ($received[$id] ?? 0) + (int) $event->amount;
        }
        $revocations = DB::table('initial_payment_revocations')->whereIn('user_id', $ids)
            ->get(['user_id', 'cycle_start'])->groupBy('user_id');
        $plans = $this->plans()->keyBy('code');
        $histories = [];
        foreach ($owners as $owner) {
            $id = $owner->id;
            $histories[$id] = $this->buildPaymentHistory($owner, $received, $transactions->get($id, collect()),
                $overrides->get($id, collect()), $revocations->get($id, collect())->pluck('cycle_start')->flip(), $plans);
        }

        return $histories;
    }

    private function buildPaymentHistory(User $owner, array $received, $transactions, $overrides, $revocations, $plans): array
    {
        $now = now();
        $start = $this->cycleStart($owner, $now);
        $registered = ($owner->created_at ?? $now)->copy()->startOfDay();
        $grants = $overrides->whereIn('kind', ['free', 'plan', 'transition']);
        $legacy = $grants->firstWhere('paid_through', '!=', null);
        $prices = $overrides->where('kind', 'price')->where('period', 'monthly');

        $history = [];
        while ($start->gte($registered)) {
            $end = $start->copy()->addDays(self::CYCLE_DAYS);
            $until = $end->copy()->subSecond()->min($now);
            $cancelled = $transactions->filter(fn ($item) => $item->status === 'cancelled'
                && Carbon::parse($item->period_start ?? $item->created_at)->betweenIncluded($start, $until));
            $matching = $transactions->filter(function ($item) use ($start, $until) {
                if ($item->status === 'cancelled') {
                    return false;
                }
                $issued = Carbon::parse($item->period_start ?? $item->created_at);
                return $issued->lte($until) && ($item->period_end
                    ? Carbon::parse($item->period_end)->gt($start)
                    : $issued->gte($start));
            });
            $grant = $grants->first(fn ($item) => Carbon::parse($item->starts_at)->lte($until)
                && (! $item->ends_at || Carbon::parse($item->ends_at)->gt($start))
                && (! $item->revoked_at || Carbon::parse($item->revoked_at)->gt($until)));
            // A newer package assignment changes the current bill, never the amount sent to Midtrans.
            $previousCheckout = $matching->first(function ($item) use ($grant, $grants, $until) {
                if ($item->status !== 'pending' || $item->gateway !== 'midtrans') {
                    return false;
                }
                if ($grant && $grant->kind !== 'transition' && ($grant->plan_code !== $item->plan_code
                    || $grant->kind === 'free' || Carbon::parse($grant->starts_at)->gt($item->created_at))) {
                    return true;
                }

                return $grants->contains(fn ($rule) => $rule->kind === 'plan' && $rule->revoked_at
                    && Carbon::parse($rule->revoked_at)->gt($item->created_at)
                    && Carbon::parse($rule->revoked_at)->lte($until));
            });
            $transaction = $matching->firstWhere('status', 'paid')
                ?? $matching->firstWhere('status', 'complimentary')
                ?? $matching->first(fn ($item) => $item !== $previousCheckout);
            $status = $transaction->status ?? ($grant?->kind === 'free' || $grant?->plan_code === 'free' ? 'free' : 'unbilled');
            $covered = ! $transaction && $status !== 'free' && $legacy && $start->toDateString() <= $legacy->paid_through
                && ($grant?->kind === 'transition' || ! $revocations->has($start->toDateString()));
            $initial = $covered && ! $revocations->has($start->toDateString());
            if ($covered) {
                $status = $initial ? 'paid' : 'unpaid';
            }
            $renewal = ! $grant && ! $transaction
                ? $transactions->first(fn ($item) => $item->status === 'paid' && $item->period_end
                    && Carbon::parse($item->period_end)->equalTo($start))
                : null;
            $planCode = $covered ? $legacy->plan_code : ($grant?->plan_code ?? $renewal?->plan_code ?? 'free');
            if (! $transaction && $planCode === 'free') {
                $status = 'free';
            }
            $price = $prices->first(fn ($item) => $item->plan_code === $planCode
                && Carbon::parse($item->starts_at)->lte($until)
                && (! $item->ends_at || Carbon::parse($item->ends_at)->gt($until))
                && (! $item->revoked_at || Carbon::parse($item->revoked_at)->gt($until)));
            $paid = $status === 'paid' ? (int) ($transaction->amount ?? 0) : ($received[$transaction->id ?? 0] ?? 0);
            $billStart = $start->copy();
            $normalPrice = $plans[$planCode]->monthly_price;
            if ($grant?->kind === 'plan' && ! $transaction && ! $covered) {
                $billStart = $start->copy()->max(Carbon::parse($grant->starts_at)->startOfDay());
                $normalPrice = (int) round($normalPrice * $billStart->diffInDays($end) / self::CYCLE_DAYS);
            }
            $due = match ($status) {
                'pending', 'unpaid', 'unbilled', 'partial' => max(0, (int) ($transaction->amount ?? $price->price ?? $normalPrice) - $paid),
                default => 0,
            };
            $firstCycle = $transaction && Carbon::parse($transaction->period_start ?? $transaction->created_at)->gte($start);
            $manual = $transaction?->payment_method === 'manual' && ! $transaction->gateway && ! $transaction->gateway_reference;
            $canSettle = ! $previousCheckout && ($status === 'unbilled' || ($covered && ! $initial) || ($firstCycle && $manual && $status === 'partial')
                || ($firstCycle && in_array($status, ['pending', 'unpaid'], true)
                && $transaction->period === 'monthly' && ! $transaction->gateway && ! $transaction->gateway_reference
                && ! $transaction->subscription_id && ! $transaction->payment_method && $transaction->amount > 0));
            $history[] = [
                'start' => $start->toDateString(),
                'end' => $end->subDay()->toDateString(),
                'status' => $status,
                'plan' => $transaction->plan_name ?? $plans[$planCode]->name,
                'amount_due' => $due,
                'payment_deadline' => $due > 0 ? $billStart->addDays(self::GRACE_DAYS - 1)->toDateString() : null,
                'received' => $firstCycle ? $paid : 0,
                'plan_code' => $transaction->plan_code ?? $planCode,
                'initial' => (bool) $initial,
                'amount' => $firstCycle ? (int) $transaction->amount : null,
                'annual' => $transaction?->period === 'annual',
                'invoice' => $firstCycle ? $transaction->invoice_number : null,
                'paid_at' => $firstCycle ? $transaction->paid_at : null,
                'receipt_id' => $firstCycle && $status === 'paid' && $transaction->receipt_number && $transaction->paid_at ? $transaction->id : null,
                'manual' => $manual,
                'can_settle' => $canSettle,
                'can_revoke' => $initial || ($firstCycle && $manual && in_array($status, ['paid', 'partial'], true)),
                'transaction_id' => $transaction?->id,
                'cancelled_checkouts' => $cancelled->map(fn ($item) => [
                    'plan' => $item->plan_name, 'amount' => (int) $item->amount, 'invoice' => $item->invoice_number,
                ])->values(),
                'previous_checkout' => $previousCheckout ? [
                    'plan' => $previousCheckout->plan_name,
                    'amount' => (int) $previousCheckout->amount,
                    'invoice' => $previousCheckout->invoice_number,
                ] : null,
            ];
            $start->subDays(self::CYCLE_DAYS);
        }

        return $history;
    }

    public function paymentStatus(array $history): array
    {
        $today = today()->toDateString();
        $deadline = null;
        foreach (array_reverse($history) as $cycle) {
            if ($cycle['start'] <= $today && $cycle['amount_due'] > 0) {
                $deadline = $cycle['payment_deadline'];
                break;
            }
        }

        return [
            'unpaid' => $deadline !== null,
            'payment_deadline' => $deadline,
            'overdue' => $deadline !== null && $today > $deadline,
        ];
    }

    public function revokeInitialPayment(int $ownerId, int $staffId, array $data): void
    {
        DB::transaction(function () use ($ownerId, $staffId, $data) {
            $owner = User::lockForUpdate()->findOrFail($ownerId);
            $cycle = collect($this->paymentHistory($owner))->firstWhere('start', $data['start']);
            if (! $cycle || ! $cycle['initial']) {
                throw ValidationException::withMessages(['start' => 'Saldo awal periode ini sudah berubah. Muat ulang riwayat.']);
            }
            DB::table('initial_payment_revocations')->insert([
                'user_id' => $ownerId, 'cycle_start' => $data['start'], 'staff_id' => $staffId,
                'reason' => $data['reason'], 'created_at' => now(),
            ]);
        });
    }

    public function settlePeriod(int $ownerId, int $staffId, array $data): void
    {
        DB::transaction(function () use ($ownerId, $staffId, $data) {
            $owner = User::lockForUpdate()->findOrFail($ownerId);
            $cycle = collect($this->paymentHistory($owner))->firstWhere('start', $data['start']);
            if (! $cycle || ! $cycle['can_settle'] || $cycle['transaction_id'] !== ($data['transaction_id'] ?? null)) {
                throw ValidationException::withMessages(['start' => 'Periode tidak tersedia atau statusnya telah berubah. Muat ulang riwayat.']);
            }

            $invoice = $cycle['transaction_id'] ? DB::table('billing_transactions')
                ->where('user_id', $ownerId)->lockForUpdate()->find($cycle['transaction_id']) : null;
            abort_if($cycle['transaction_id'] && ! $invoice, 404);
            if ($invoice && ($invoice->status !== $cycle['status'] || $invoice->gateway || $invoice->gateway_reference
                || ($invoice->payment_method && $invoice->payment_method !== 'manual') || $invoice->subscription_id)) {
                throw ValidationException::withMessages(['start' => 'Tagihan sudah berubah. Muat ulang riwayat.']);
            }
            $plan = DB::table('plans')->where('code', $invoice->plan_code ?? $data['plan_code'])->first();
            abort_unless($plan, 404);
            $amount = (int) $data['amount'];
            $total = (int) ($invoice->amount ?? ($cycle['plan_code'] === $plan->code ? $cycle['amount_due'] : $plan->monthly_price));
            if ((int) $data['received'] !== $cycle['received'] || $amount > $total - $cycle['received']) {
                throw ValidationException::withMessages(['amount' => 'Nominal melebihi sisa tagihan atau pembayaran sudah berubah. Muat ulang riwayat.']);
            }
            $paid = $cycle['received'] + $amount === $total;
            $start = Carbon::parse($cycle['start']);
            $end = $start->copy()->addDays(self::CYCLE_DAYS);
            $payment = ['status' => 'partial', 'payment_method' => 'manual', 'updated_at' => now()];
            if ($paid) {
                $payment['subscription_id'] = DB::table('subscriptions')->insertGetId([
                    'user_id' => $ownerId, 'plan_code' => $plan->code, 'period' => 'monthly',
                    'starts_at' => $start, 'ends_at' => $end, 'status' => $end->isPast() ? 'expired' : 'active',
                    'created_at' => now(), 'updated_at' => now(),
                ]);
                $payment['status'] = 'paid';
                $payment['paid_at'] = now();
                $payment['receipt_number'] = 'RC-'.Str::ulid();
            }
            if ($invoice) {
                DB::table('billing_transactions')->where('id', $invoice->id)->update($payment);
                $id = $invoice->id;
            } else {
                $id = DB::table('billing_transactions')->insertGetId($payment + [
                    'user_id' => $ownerId, 'invoice_number' => 'FS-'.Str::ulid(),
                    'customer_name' => $owner->name, 'customer_email' => $owner->email,
                    'plan_code' => $plan->code, 'plan_name' => $plan->name, 'period' => 'monthly',
                    'period_start' => $start, 'period_end' => $end,
                    'list_price' => $plan->monthly_price, 'discount' => $plan->monthly_price - $total,
                    'amount' => $total, 'created_at' => now(),
                ]);
            }
            DB::table('manual_payment_events')->insert([
                'billing_transaction_id' => $id, 'staff_id' => $staffId, 'action' => 'settled', 'amount' => $amount,
                'previous_status' => $cycle['status'], 'reason' => $data['reason'], 'created_at' => now(),
            ]);
        });
    }

    public function revokeSettlement(int $ownerId, int $staffId, int $id, string $reason): void
    {
        DB::transaction(function () use ($ownerId, $staffId, $id, $reason) {
            User::lockForUpdate()->findOrFail($ownerId);
            $payment = DB::table('billing_transactions')->where('user_id', $ownerId)
                ->whereIn('status', ['partial', 'paid'])->where('payment_method', 'manual')
                ->whereNull('gateway')->whereNull('gateway_reference')->lockForUpdate()->find($id);
            abort_unless($payment, 404);
            $events = DB::table('manual_payment_events')->where('billing_transaction_id', $id);
            $lastReversal = (clone $events)->where('action', 'revoked')->max('id') ?? 0;
            $event = $events->where('id', '>', $lastReversal)->where('action', 'settled')->orderBy('id')->first();
            abort_unless($event, 404);
            $restore = $event->previous_status !== 'unbilled' && ! ($event->previous_status === 'unpaid'
                && DB::table('initial_payment_revocations')->where('user_id', $ownerId)
                    ->where('cycle_start', Carbon::parse($payment->period_start)->toDateString())->exists());
            DB::table('subscriptions')->where('id', $payment->subscription_id)->where('user_id', $ownerId)
                ->update(['status' => 'revoked', 'updated_at' => now()]);
            DB::table('billing_transactions')->where('id', $id)->update($restore ? [
                'status' => $event->previous_status, 'payment_method' => null, 'paid_at' => null,
                'receipt_number' => null, 'subscription_id' => null, 'updated_at' => now(),
            ] : ['status' => 'reversed', 'updated_at' => now()]);
            DB::table('manual_payment_events')->insert([
                'billing_transaction_id' => $id, 'staff_id' => $staffId, 'action' => 'revoked',
                'previous_status' => $payment->status, 'reason' => $reason, 'created_at' => now(),
            ]);
        });
    }

    public function quote(int $ownerId, string $planCode, string $period, ?string $code): array
    {
        $plan = DB::table('plans')->where('code', $planCode)->firstOrFail();
        $months = $period === 'annual' ? 12 : 1;
        $start = now();
        $cycleStart = $this->cycleStart(User::findOrFail($ownerId), $start);
        $end = $cycleStart->copy()->addDays($months * self::CYCLE_DAYS);
        $days = (int) $start->copy()->startOfDay()->diffInDays($end);
        $fullDays = $months * self::CYCLE_DAYS;
        $price = (int) round($plan->{$period.'_price'} * $days / $fullDays);
        $grant = $this->overrides()->where('user_id', $ownerId)->where('kind', 'free')->first();
        $override = $this->overrides()->where('user_id', $ownerId)->where('kind', 'price')
            ->where('plan_code', $planCode)->where('period', $period)->latest('id')->first();
        $amount = $override ? (int) round($override->price * $days / $fullDays) : $price;
        $voucherId = null;
        $benefitEnd = null;
        $active = $this->subscriptions()->where('user_id', $ownerId)->exists();

        if ($code) {
            $voucher = DB::table('vouchers')->where('code', strtoupper(trim($code)))->first();
            if (! $voucher || ($voucher->plan_code && $voucher->plan_code !== $planCode)) {
                throw ValidationException::withMessages(['code' => 'Voucher tidak berlaku untuk paket ini.']);
            }
            $used = DB::table('voucher_redemptions')->where('voucher_id', $voucher->id);
            $redemption = (clone $used)->where('user_id', $ownerId)->first();
            if ($redemption) {
                if ($redemption->plan_code !== $planCode || Carbon::parse($redemption->benefit_ends_at)->lte($start)) {
                    throw ValidationException::withMessages(['code' => 'Masa manfaat voucher sudah berakhir atau paket berbeda.']);
                }
                $benefitEnd = Carbon::parse($redemption->benefit_ends_at);
            } else {
                if ($voucher->revoked_at || Carbon::parse($voucher->starts_at)->gt($start)
                    || ($voucher->ends_at && Carbon::parse($voucher->ends_at)->lte($start))
                    || ($voucher->max_uses && $used->count() >= $voucher->max_uses)) {
                    throw ValidationException::withMessages(['code' => 'Voucher belum berlaku, telah berakhir, atau kuotanya habis.']);
                }
                $benefitEnd = $cycleStart->copy()->addDays($voucher->duration_months * self::CYCLE_DAYS);
            }
            $eligible = min($days, (int) $start->copy()->startOfDay()->diffInDays($benefitEnd));
            $eligiblePrice = (int) round($price * $eligible / $days);
            $discount = $voucher->kind === 'percent'
                ? (int) round($eligiblePrice * $voucher->discount / 100)
                : min($eligiblePrice, (int) round($voucher->discount * $eligible / self::CYCLE_DAYS));
            if ($price - $discount < $amount) {
                $amount = $price - $discount;
                $voucherId = $voucher->id;
                $override = null;
            }
        }

        if ($grant && $grant->plan_code === $planCode) {
            $amount = 0;
            $voucherId = null;
            $override = $grant;
        }

        return [
            'plan' => $planCode, 'period' => $period, 'list_price' => $price,
            'discount' => $price - $amount, 'amount' => $amount,
            'override_id' => $override?->id, 'voucher_id' => $voucherId,
            'benefit_ends_at' => $voucherId ? $benefitEnd->toDateTimeString() : null,
            'starts_at' => $start->toDateTimeString(), 'ends_at' => $end->toDateTimeString(),
            'can_activate' => $amount === 0 && $voucherId !== null && ! $grant && ! $active,
        ];
    }

    public function activateFreeVoucher(User $owner, string $plan, string $period, string $code): void
    {
        DB::transaction(function () use ($owner, $plan, $period, $code) {
            User::lockForUpdate()->findOrFail($owner->id);
            DB::table('vouchers')->where('code', strtoupper(trim($code)))->lockForUpdate()->first();
            $quote = $this->quote($owner->id, $plan, $period, $code);
            if (! $quote['can_activate']) {
                throw ValidationException::withMessages(['code' => 'Aktivasi hanya berlaku untuk voucher dengan total Rp0 ketika belum ada langganan aktif.' ]);
            }

            DB::table('voucher_redemptions')->insertOrIgnore([
                'voucher_id' => $quote['voucher_id'], 'user_id' => $owner->id, 'plan_code' => $plan,
                'redeemed_at' => $quote['starts_at'], 'benefit_ends_at' => $quote['benefit_ends_at'],
            ]);
            $subscription = DB::table('subscriptions')->insertGetId([
                'user_id' => $owner->id, 'plan_code' => $plan, 'period' => $period, 'status' => 'active',
                'starts_at' => $quote['starts_at'], 'ends_at' => $quote['ends_at'],
                'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('billing_transactions')->insert([
                'user_id' => $owner->id, 'subscription_id' => $subscription, 'voucher_id' => $quote['voucher_id'],
                'period_start' => $quote['starts_at'], 'period_end' => $quote['ends_at'],
                'invoice_number' => 'FS-'.Str::ulid(), 'customer_name' => $owner->name, 'customer_email' => $owner->email,
                'plan_code' => $plan, 'plan_name' => DB::table('plans')->where('code', $plan)->value('name'),
                'period' => $period, 'list_price' => $quote['list_price'], 'discount' => $quote['discount'],
                'amount' => 0, 'status' => 'complimentary', 'created_at' => now(), 'updated_at' => now(),
            ]);
        });
    }
}
