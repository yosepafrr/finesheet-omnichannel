<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Auth\GoogleAuthController;
use App\Http\Controllers\Controller;
use App\Jobs\SendAccountVerification;
use App\Models\AccountContactVerification;
use App\Models\User;
use App\Notifications\AccountLoginChanged;
use App\Services\AccountReauthentication;
use App\Services\PhoneNumberService;
use App\Services\WhatsAppVerificationService;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AccountIdentityController extends Controller
{
    public function index(Request $request, GoogleAuthController $google, WhatsAppVerificationService $whatsapp)
    {
        $pending = AccountContactVerification::where('user_id', $request->user()->id)->where('expires_at', '>', now())
            ->get(['id', 'kind', 'target', 'status', 'expires_at'])->keyBy('kind');

        return response()->json([
            'user' => $request->user(), 'google_enabled' => $google->enabled(),
            'whatsapp_enabled' => $whatsapp->enabled(), 'pending' => $pending,
        ]);
    }

    public function requestVerification(Request $request, string $kind, AccountReauthentication $reauth, PhoneNumberService $phones, WhatsAppVerificationService $whatsapp)
    {
        abort_unless(in_array($kind, ['email', 'phone'], true), 404);
        $reauth->ensure($request);
        $request->validate(['target' => ['required', 'string', 'max:255']]);
        if ($kind === 'phone' && ! $whatsapp->enabled()) {
            throw ValidationException::withMessages(['target' => 'Verifikasi WhatsApp belum tersedia. Admin perlu mengonfigurasi WhatsApp Business API.']);
        }
        $target = $kind === 'phone' ? $phones->normalize($request->target) : Str::lower(trim($request->target));
        if (! $target || ($kind === 'email' && ! filter_var($target, FILTER_VALIDATE_EMAIL))) {
            throw ValidationException::withMessages(['target' => $kind === 'phone' ? 'Nomor HP tidak valid. Gunakan format 08... atau +62...' : 'Alamat email tidak valid.']);
        }
        if (User::where($kind, $target)->whereKeyNot($request->user()->id)->exists()) {
            throw ValidationException::withMessages(['target' => 'Data tersebut sudah digunakan oleh akun lain.']);
        }
        $key = 'identity:'.$request->user()->id.':'.$kind;
        $targetKey = 'identity-target:'.hash('sha256', $target);
        if (RateLimiter::tooManyAttempts($key.':minute', 1) || RateLimiter::tooManyAttempts($key.':hour', 5) || RateLimiter::tooManyAttempts($targetKey, 5)) {
            throw ValidationException::withMessages(['target' => 'Batas pengiriman tercapai. Tunggu sebelum mengirim ulang.']);
        }
        RateLimiter::hit($key.':minute', 60);
        RateLimiter::hit($key.':hour', 3600);
        RateLimiter::hit($targetKey, 3600);
        $token = $kind === 'phone' ? (string) random_int(100000, 999999) : Str::random(64);
        $record = DB::transaction(function () use ($request, $kind, $target, $token) {
            User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            AccountContactVerification::where('user_id', $request->user()->id)->where('kind', $kind)->delete();

            return AccountContactVerification::create([
                'id' => (string) Str::uuid(), 'user_id' => $request->user()->id, 'kind' => $kind, 'target' => $target,
                'token_hash' => Hash::make($token), 'auth_fingerprint' => hash('sha256', $request->user()->password),
                'expires_at' => now()->addMinutes(10),
            ]);
        });
        SendAccountVerification::dispatch($record->id, $token);

        return response()->json(['message' => 'Permintaan verifikasi dimasukkan ke antrean.', 'verification_id' => $record->id]);
    }

    public function verify(Request $request, string $kind)
    {
        abort_unless(in_array($kind, ['email', 'phone'], true), 404);
        $request->validate(['verification_id' => ['required', 'uuid'], 'token' => ['required', 'string', $kind === 'phone' ? 'regex:/^[0-9]{6}$/' : 'size:64']]);
        try {
            $error = DB::transaction(function () use ($request, $kind) {
                $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
                $record = AccountContactVerification::whereKey($request->verification_id)->where('user_id', $user->id)->where('kind', $kind)->lockForUpdate()->first();
                if (! $record || $record->expires_at->isPast() || $record->attempts >= 5
                    || ! hash_equals($record->auth_fingerprint, hash('sha256', $user->password))) {
                    return 'Verifikasi tidak valid atau sudah kedaluwarsa. Minta kode/tautan baru.';
                }
                if ($record->status !== 'sent') {
                    return 'Kode/tautan belum berhasil dikirim. Periksa status pengiriman atau minta ulang.';
                }
                if (! Hash::check($request->token, $record->token_hash)) {
                    $record->increment('attempts');

                    return 'Kode/tautan tidak sesuai. Maksimal 5 kali percobaan.';
                }
                if (User::where($kind, $record->target)->whereKeyNot($user->id)->exists()) {
                    return 'Data tersebut sudah digunakan oleh akun lain.';
                }
                $oldEmail = $user->email;
                if ($kind === 'email') {
                    DB::table(config('auth.passwords.users.table'))->whereIn('email', [$oldEmail, $record->target])->delete();
                }
                $user->forceFill([$kind => $record->target, $kind.'_verified_at' => now()])->save();
                $record->delete();
                Notification::route('mail', $oldEmail)->notify(new AccountLoginChanged($kind === 'email' ? 'Alamat email akun Finesheet Anda telah diverifikasi atau diubah.' : 'Nomor HP untuk login Finesheet Anda telah ditautkan atau diubah.'));

                return null;
            });
        } catch (UniqueConstraintViolationException) {
            $error = 'Data tersebut sudah digunakan oleh akun lain.';
        }
        if ($error) {
            throw ValidationException::withMessages(['token' => $error]);
        }

        return response()->json(['message' => 'Verifikasi berhasil.', 'user' => $request->user()->refresh()]);
    }

    public function removePhone(Request $request, AccountReauthentication $reauth)
    {
        $reauth->ensure($request);
        DB::transaction(function () use ($request) {
            $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            $user->forceFill(['phone' => null, 'phone_verified_at' => null])->save();
            AccountContactVerification::where('user_id', $user->id)->where('kind', 'phone')->delete();
            $user->notify(new AccountLoginChanged('Nomor HP untuk login Finesheet Anda telah dilepas.'));
        });

        return response()->json(['message' => 'Nomor HP berhasil dilepas.']);
    }
}
