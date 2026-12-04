<?php

namespace App\Notifications;

use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Notifications\Messages\MailMessage;

class ResetPasswordLink extends ResetPassword
{
    public function toMail($notifiable): MailMessage
    {
        // Keep the secret in the URL fragment, away from server access logs.
        $url = rtrim(config('app.url'), '/').'/#/reset-password?'.http_build_query([
            'token' => $this->token,
            'email' => $notifiable->getEmailForPasswordReset(),
        ], '', '&', PHP_QUERY_RFC3986);

        return (new MailMessage)
            ->subject('Atur ulang password Finesheet')
            ->greeting('Halo, '.$notifiable->name)
            ->line('Kami menerima permintaan untuk mengatur ulang password akun Finesheet Anda.')
            ->action('Atur ulang password', $url)
            ->line('Tautan ini berlaku selama '.config('auth.passwords.users.expire').' menit dan hanya dapat digunakan sekali.')
            ->line('Jika Anda tidak meminta perubahan ini, abaikan email ini. Password Anda tidak berubah.')
            ->salutation('Finesheet Security');
    }
}
