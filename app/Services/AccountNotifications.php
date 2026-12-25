<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

class AccountNotifications
{
    public function __construct(private readonly SubscriptionService $subscriptions, private readonly PlanAccess $plans) {}

    public function sendPaymentReminders(): void
    {
        $today = now('Asia/Jakarta')->toDateString();
        User::query()->select('id', 'created_at')->chunkById(100, function ($owners) use ($today) {
            $histories = $this->subscriptions->paymentHistories($owners->all());
            foreach ($owners as $owner) {
                $due = $this->outstanding($histories[$owner->id]);
                if (! $due) {
                    continue;
                }
                $key = 'payment:'.$due['start'];
                $query = DB::table('account_notifications')->where('user_id', $owner->id)->where('event_key', $key);
                DB::table('account_notifications')->insertOrIgnore([
                    'user_id' => $owner->id, 'event_key' => $key, 'issued_on' => $today,
                ]);
                $query->where('issued_on', '<', $today)->update(['issued_on' => $today, 'read_at' => null, 'popup_at' => null]);
            }
        });
    }

    private function outstanding(array $history): ?array
    {
        foreach (array_reverse($history) as $cycle) {
            if ($cycle['amount_due'] > 0) {
                return $cycle;
            }
        }

        return null;
    }

    public function forOwner(User $owner): array
    {
        $rows = DB::table('account_notifications')->where('user_id', $owner->id)->get()->keyBy('event_key');
        $items = [];
        $due = $this->outstanding($this->subscriptions->paymentHistory($owner));
        $key = 'payment:'.($due['start'] ?? '');
        $today = now('Asia/Jakarta')->toDateString();
        if ($due && app()->environment('local') && cache()->pull('payment-preview:'.$owner->id)) {
            $items[] = [
                'type' => 'payment', 'preview' => true, 'plan' => $due['plan'],
                'amount' => $due['amount_due'], 'deadline' => $due['payment_deadline'], 'overdue' => false,
            ];
        }
        if ($due && isset($rows[$key])) {
            $row = $rows[$key];
            $items[] = [
                'id' => $row->id, 'type' => 'payment', 'read' => $row->read_at !== null,
                'plan' => $due['plan'], 'amount' => $due['amount_due'], 'deadline' => $due['payment_deadline'],
                'overdue' => $today > $due['payment_deadline'],
                'popup' => $row->issued_on === $today && ! $row->popup_at && ! $row->read_at
                    && $due['payment_deadline'] <= now('Asia/Jakarta')->addDays(3)->toDateString(),
            ];
        }

        $stores = $owner->stores()->whereIn('id', $this->plans->activeStoreIds($owner))
            ->where(fn ($query) => $query->whereNull('shop_expired_at')->orWhere('shop_expired_at', '<=', now())
                ->orWhereNull('refresh_token')->orWhere('refresh_token', ''))
            ->get(['id', 'store_name']);
        $activeKeys = [];
        foreach ($stores as $store) {
            $key = 'store:'.$store->id;
            $activeKeys[] = $key;
            if (! isset($rows[$key])) {
                DB::table('account_notifications')->insertOrIgnore([
                    'user_id' => $owner->id, 'event_key' => $key, 'issued_on' => $today,
                ]);
                $rows[$key] = DB::table('account_notifications')->where('user_id', $owner->id)->where('event_key', $key)->first();
            }
            $items[] = ['id' => $rows[$key]->id, 'type' => 'store', 'read' => $rows[$key]->read_at !== null, 'store' => $store->store_name];
        }
        $resolved = $rows->filter(fn ($row) => str_starts_with($row->event_key, 'store:') && ! in_array($row->event_key, $activeKeys, true));
        if ($resolved->isNotEmpty()) {
            DB::table('account_notifications')->where('user_id', $owner->id)->whereIn('id', $resolved->pluck('id'))->delete();
        }

        return $items;
    }
}
