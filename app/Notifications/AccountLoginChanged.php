<?php

namespace App\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class AccountLoginChanged extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public function __construct(public string $description)
    {
        $this->onQueue('default')->afterCommit();
    }

    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)->subject('Perubahan data login Finesheet')
            ->greeting('Informasi keamanan akun')
            ->line($this->description)
            ->line('Jika bukan Anda yang melakukan perubahan ini, segera hubungi '.config('mail.from.address').'.')
            ->salutation('Finesheet Security');
    }
}
