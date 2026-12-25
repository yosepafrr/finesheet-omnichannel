<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AccessControlService;
use App\Services\SubscriptionService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use TCPDF;

class SubscriptionController extends Controller
{
    public function __construct(private readonly SubscriptionService $service, private readonly AccessControlService $access) {}

    private function owner(Request $request)
    {
        abort_unless($this->access->isOwnerMode($request), 403);

        return $request->user();
    }

    public function index(Request $request)
    {
        $owner = $this->owner($request);
        $history = $this->service->paymentHistory($owner);
        $pending = \Illuminate\Support\Facades\DB::table('billing_transactions')
            ->where('user_id', $owner->id)->where('gateway', 'midtrans')->where('status', 'pending')
            ->first(['invoice_number', 'checkout_url', 'snap_token', 'amount', 'plan_name', 'period', 'period_start', 'period_end']);
        if ($pending) {
            $pending->previous = collect($history)->contains(fn ($cycle) => ($cycle['previous_checkout']['invoice'] ?? null) === $pending->invoice_number);
        }

        return response()->json([
            'plans' => $this->service->plans(),
            'current' => $this->service->current($owner->id) + $this->service->paymentStatus($history),
            'usage' => $this->service->usage($owner),
            'midtrans_enabled' => app(\App\Services\MidtransCheckout::class)->enabled(),
            'snap' => app(\App\Services\MidtransCheckout::class)->embeddedConfig(),
            'pending_checkout' => $pending,
            'history' => $history,
        ])->header('Cache-Control', 'private, no-store');
    }

    private function selection(Request $request, bool $required): array
    {
        return $request->validate([
            'plan' => 'required|in:starter,growth,business',
            'period' => 'required|in:monthly,annual',
            'code' => [$required ? 'required' : 'nullable', 'string', 'max:40', 'regex:/^[A-Za-z0-9_-]+$/'],
        ]);
    }

    public function quote(Request $request)
    {
        $owner = $this->owner($request);
        $data = $this->selection($request, false);

        return response()->json($this->service->quote($owner->id, $data['plan'], $data['period'], $data['code'] ?? null));
    }

    public function checkout(Request $request, \App\Services\MidtransCheckout $gateway)
    {
        $owner = $this->owner($request);
        $data = $this->selection($request, false) + $request->validate(['amount' => 'required|integer|min:1']);

        abort_unless($gateway->embeddedConfig(), 503, 'Client Key Midtrans belum dikonfigurasi.');
        $gateway->start($owner, $data);

        return $this->index($request);
    }

    public function cancelPayment(Request $request, \App\Services\MidtransCheckout $gateway)
    {
        $owner = $this->owner($request);
        $data = $request->validate(['invoice' => 'required|string|regex:/^FS-[A-Z0-9]{26}$/']);
        $status = $gateway->cancel($owner, $data['invoice']);

        $response = $this->index($request);

        return $response->setData($response->getData(true) + ['cancel_result' => $status]);
    }

    public function paymentStatus(Request $request, \App\Services\MidtransCheckout $gateway)
    {
        $owner = $this->owner($request);
        $data = $request->validate(['invoice' => 'required|string|regex:/^FS-[A-Z0-9]{26}$/']);
        $gateway->verify($data['invoice'], $owner->id);

        return $this->index($request);
    }

    public function midtransWebhook(Request $request, \App\Services\MidtransCheckout $gateway)
    {
        $gateway->webhook($request->validate([
            'order_id' => 'required|string|regex:/^FS-[A-Z0-9]{26}$/',
            'status_code' => 'required|string|max:10',
            'gross_amount' => 'required|string|max:30',
            'signature_key' => 'required|string|size:128',
        ]));

        return response()->noContent();
    }

    public function activate(Request $request)
    {
        $owner = $this->owner($request);
        $data = $this->selection($request, true);
        $this->service->activateFreeVoucher($owner, $data['plan'], $data['period'], $data['code']);
        app(\App\Services\StorePlanSelection::class)->reconcile($owner->id);

        return $this->index($request);
    }

    public function receipt(Request $request, int $id)
    {
        $owner = $this->owner($request);
        $transaction = DB::table('billing_transactions as t')->join('subscriptions as s', 's.id', '=', 't.subscription_id')
            ->where('t.user_id', $owner->id)->where('t.id', $id)->where('t.status', 'paid')
            ->whereNotNull('t.paid_at')->whereNotNull('t.receipt_number')
            ->select('t.*', 's.starts_at', 's.ends_at')->firstOrFail();
        $pdf = new TCPDF('P', 'mm', 'A4', true, 'UTF-8', false);
        $pdf->setPrintHeader(false);
        $pdf->setPrintFooter(false);
        $pdf->SetMargins(18, 20, 18);
        $pdf->AddPage();
        $pdf->SetFont('dejavusans', 'B', 18);
        $pdf->SetTextColor(48, 70, 116);
        $pdf->Cell(0, 15, 'Finesheet · Kuitansi pembayaran', 0, 1);
        $pdf->SetFont('dejavusans', '', 10);
        $pdf->SetTextColor(56, 70, 95);
        $money = fn ($value) => 'Rp'.number_format($value, 0, ',', '.');
        foreach ([
            'Nomor kuitansi' => $transaction->receipt_number,
            'Tagihan' => $transaction->invoice_number,
            'Pelanggan' => $transaction->customer_name.' ('.$transaction->customer_email.')',
            'Paket' => $transaction->plan_name.' · '.($transaction->period === 'annual' ? 'Tahunan' : 'Bulanan'),
            'Masa berlaku' => $transaction->starts_at.' – '.$transaction->ends_at,
            'Harga awal' => $money($transaction->list_price),
            'Diskon' => $money($transaction->discount),
            'Jumlah dibayar' => $money($transaction->amount),
            'Waktu pembayaran' => $transaction->paid_at,
            'Metode' => $transaction->payment_method,
            'Referensi' => $transaction->gateway_reference,
        ] as $label => $value) {
            $pdf->MultiCell(0, 9, $label.'  ·  '.$value, 'B');
        }

        return response($pdf->Output('kuitansi.pdf', 'S'), 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="kuitansi-'.$id.'.pdf"',
            'Cache-Control' => 'private, no-store',
        ]);
    }
}
