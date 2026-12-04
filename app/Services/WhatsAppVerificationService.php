<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

class WhatsAppVerificationService
{
    public function enabled(): bool
    {
        return filled(config('services.whatsapp.token'))
            && filled(config('services.whatsapp.phone_number_id'))
            && filled(config('services.whatsapp.template'));
    }

    public function send(string $phone, string $code): void
    {
        if (! $this->enabled()) {
            throw new RuntimeException('WhatsApp OTP belum dikonfigurasi.');
        }
        $version = config('services.whatsapp.version');
        $id = config('services.whatsapp.phone_number_id');
        if (! preg_match('/^v\d+\.\d+$/', $version) || ! ctype_digit((string) $id)) {
            throw new RuntimeException('Konfigurasi WhatsApp tidak valid.');
        }
        $response = Http::withToken(config('services.whatsapp.token'))->connectTimeout(5)->timeout(15)
            ->post("https://graph.facebook.com/{$version}/{$id}/messages", [
                'messaging_product' => 'whatsapp', 'to' => ltrim($phone, '+'), 'type' => 'template',
                'template' => [
                    'name' => config('services.whatsapp.template'),
                    'language' => ['code' => config('services.whatsapp.language')],
                    'components' => [
                        ['type' => 'body', 'parameters' => [['type' => 'text', 'text' => $code]]],
                        ['type' => 'button', 'sub_type' => 'url', 'index' => '0', 'parameters' => [['type' => 'text', 'text' => $code]]],
                    ],
                ],
            ]);
        if (! $response->successful() || ! $response->json('messages.0.id')) {
            throw new RuntimeException('WhatsApp menolak pengiriman OTP. Periksa konfigurasi dan template autentikasi.');
        }
    }
}
