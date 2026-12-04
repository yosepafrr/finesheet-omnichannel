<?php

namespace App\Notifications;

use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class VerifyAccountEmail extends Notification
{
    public function __construct(public string $verificationId, public string $token) {}

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $url = rtrim(config('app.url'), '/').'/#/profile?'.http_build_query([
            'verification' => $this->verificationId, 'email_token' => $this->token,
        ], '', '&', PHP_QUERY_RFC3986);

        return (new MailMessage)->subject('Verifikasi alamat email Finesheet')
            ->greeting('Verifikasi email Anda')
            ->line('Konfirmasikan alamat email ini untuk akun Finesheet Anda. Masuk ke akun Anda sebelum melanjutkan verifikasi.')
            ->action('Verifikasi email', $url)
            ->line('Tautan berlaku selama 10 menit dan hanya dapat digunakan sekali. Abaikan jika Anda tidak meminta perubahan ini.')
            ->salutation('Finesheet Security');
    }
}
