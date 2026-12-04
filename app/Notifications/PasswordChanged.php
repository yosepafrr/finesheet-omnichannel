<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class PasswordChanged extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;
    public int $timeout = 30;

    public function __construct()
    {
        $this->onQueue('default')->afterCommit();
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Password Finesheet Anda telah diubah')
            ->greeting('Halo, '.$notifiable->name)
            ->line('Password akun Finesheet Anda berhasil diubah. Seluruh sesi login sebelumnya telah dicabut.')
            ->line('Jika Anda tidak melakukan perubahan ini, segera hubungi '.config('mail.from.address').'.')
            ->salutation('Finesheet Security');
    }
}
