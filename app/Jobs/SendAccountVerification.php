<?php

namespace App\Jobs;

use App\Models\AccountContactVerification;
use App\Models\User;
use App\Notifications\VerifyAccountEmail;
use App\Services\WhatsAppVerificationService;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Notification;
use RuntimeException;
use Throwable;

class SendAccountVerification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public function __construct(public string $verificationId, public string $token)
    {
        $this->onQueue('default')->afterCommit();
    }

    public function handle(WhatsAppVerificationService $whatsapp): void
    {
        $verification = AccountContactVerification::find($this->verificationId);
        if (! $verification || $verification->status !== 'queued') {
            return;
        }
        $user = User::find($verification->user_id);
        if (! $user || $verification->expires_at->isPast() || ! hash_equals($verification->auth_fingerprint, hash('sha256', $user->password))) {
            $verification->update(['status' => 'failed']);

            return;
        }
        try {
            if ($verification->kind === 'email') {
                Notification::route('mail', $verification->target)->notify(new VerifyAccountEmail($verification->id, $this->token));
            } else {
                $whatsapp->send($verification->target, $this->token);
            }
            $verification->update(['status' => 'sent', 'expires_at' => now()->addMinutes(10)]);
        } catch (Throwable) {
            $verification->update(['status' => 'failed']);
            throw new RuntimeException('Pengiriman verifikasi akun gagal. Periksa konfigurasi layanan pengiriman.');
        }
    }
}
