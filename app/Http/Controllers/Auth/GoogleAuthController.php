<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Notifications\AccountLoginChanged;
use App\Services\AccessControlService;
use App\Services\AccountReauthentication;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\InvalidStateException;
use Throwable;

class GoogleAuthController extends Controller
{
    public function options()
    {
        return response()->json(['google_enabled' => $this->enabled()]);
    }

    public function login(Request $request)
    {
        if ($request->user()) {
            return redirect('/#/dashboard');
        }
        if (! $this->enabled()) {
            return $this->failure('Google belum dikonfigurasi. Silakan masuk menggunakan email dan password.');
        }
        if ($origin = $this->localCallbackOrigin($request)) {
            return redirect()->away($origin.'/auth/google');
        }
        $request->session()->put('google_context', ['mode' => 'login', 'expires' => now()->addMinutes(10)->timestamp]);

        return $this->driver()->with(['prompt' => 'select_account'])->redirect();
    }

    public function connect(Request $request, AccountReauthentication $reauth)
    {
        abort_unless($this->enabled(), 503, 'Google belum dikonfigurasi.');
        $this->ensureLocalCallbackOrigin($request);
        $reauth->ensure($request);
        $this->context($request, 'link');

        return response()->json(['url' => $this->driver()->with(['prompt' => 'select_account'])->redirect()->getTargetUrl()]);
    }

    public function reauthenticate(Request $request)
    {
        if (! $this->enabled() || ! $request->user()->google_id) {
            return $this->failure('Google belum tertaut pada akun ini.', true);
        }
        if ($origin = $this->localCallbackOrigin($request)) {
            return $this->failure('Buka profil melalui '.$origin.'/#/profile lalu ulangi verifikasi Google.', true);
        }
        $this->context($request, 'reauth');

        return $this->driver()->with(['prompt' => 'select_account', 'max_age' => 0])->redirect();
    }

    public function callback(Request $request, AccessControlService $access, AccountReauthentication $reauth)
    {
        $context = $request->session()->pull('google_context');
        $profile = ($context['mode'] ?? 'login') !== 'login';
        try {
            if (! $context || ($context['expires'] ?? 0) < now()->timestamp) {
                $this->logFailure($request, 'missing_or_expired_session');

                return $this->failure('Sesi login Google tidak ditemukan atau sudah kedaluwarsa. Mulai ulang login dan gunakan host yang sama dengan callback Google.', $profile);
            }
            if (! $this->enabled() || $request->has('error')) {
                return $this->failure('Otorisasi Google dibatalkan atau konfigurasi belum tersedia. Silakan ulangi prosesnya.', $profile);
            }
            // Stateful Socialite validates and consumes the OAuth state before calling Google.
            $google = $this->driver()->user();
            $email = Str::lower(trim((string) $google->getEmail()));
            if (! $google->getId() || ! filter_var($email, FILTER_VALIDATE_EMAIL) || ($google->user['email_verified'] ?? false) !== true) {
                return $this->failure('Google tidak mengembalikan identitas email terverifikasi.', $profile);
            }

            if ($profile) {
                if (! $request->user() || ! $access->isOwnerMode($request)
                    || $request->user()->id !== ($context['user_id'] ?? null)
                    || ! hash_equals($context['fingerprint'], hash('sha256', $request->user()->password))) {
                    return $this->failure('Sesi penautan sudah berubah. Silakan mulai kembali dari profil.', true);
                }
                $user = $request->user();
                if ($context['mode'] === 'reauth') {
                    if (! hash_equals((string) $user->google_id, (string) $google->getId())) {
                        return $this->failure('Gunakan akun Google yang sudah tertaut.', true);
                    }
                } else {
                    DB::transaction(function () use ($user, $google, $email) {
                        $locked = User::whereKey($user->id)->lockForUpdate()->firstOrFail();
                        if (User::where('google_id', $google->getId())->whereKeyNot($user->id)->exists()
                            || ($locked->google_id && $locked->google_id !== $google->getId())) {
                            throw ValidationException::withMessages(['google' => 'Akun Google sudah tertaut.']);
                        }
                        $locked->forceFill(['google_id' => $google->getId(), 'google_email' => $email, 'google_linked_at' => now()])->save();
                        $locked->notify(new AccountLoginChanged('Akun Google telah ditautkan ke Finesheet Anda.'));
                    });
                    $request->user()->refresh();
                }
                $reauth->remember($request);

                return redirect('/#/profile?google_success=1');
            }

            if ($request->user()) {
                return $this->failure('Sesi login sudah berubah. Silakan mulai kembali.');
            }
            $user = DB::transaction(function () use ($google, $email) {
                $linked = User::where('google_id', $google->getId())->first();
                if ($linked) {
                    return $linked;
                }
                if (User::whereRaw('LOWER(email) = ?', [$email])->exists()) {
                    throw ValidationException::withMessages(['google' => 'Masuk dengan password akun lama, lalu tautkan Google melalui Profil.']);
                }
                $new = new User;
                $new->forceFill([
                    'name' => Str::limit($google->getName() ?: 'Pengguna Finesheet', 255, ''),
                    'email' => $email, 'email_verified_at' => now(),
                    'password' => Str::random(64), 'password_login_enabled' => false,
                    'google_id' => $google->getId(), 'google_email' => $email, 'google_linked_at' => now(),
                ])->save();

                return $new;
            });
            Auth::login($user);
            $request->session()->regenerate();
            $reauth->remember($request);

            return redirect('/#/dashboard');
        } catch (ValidationException $e) {
            return $this->failure(collect($e->errors())->flatten()->first(), $profile);
        } catch (InvalidStateException) {
            $this->logFailure($request, 'invalid_state');

            return $this->failure('Sesi Google tidak cocok. Tutup tab login Google lama lalu mulai kembali dari halaman login.', $profile);
        } catch (Throwable $e) {
            // Do not expose provider tokens or client secrets in responses or logs.
            $this->logFailure($request, get_class($e));

            return $this->failure('Login Google belum berhasil. Silakan ulangi prosesnya.', $profile);
        }
    }

    public function disconnect(Request $request, AccountReauthentication $reauth)
    {
        $reauth->ensure($request);
        if (! $request->user()->password_login_enabled) {
            throw ValidationException::withMessages(['google' => 'Buat password terlebih dahulu sebelum melepas Google.']);
        }
        DB::transaction(function () use ($request) {
            $user = User::whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            $user->forceFill(['google_id' => null, 'google_email' => null, 'google_linked_at' => null])->save();
            $user->notify(new AccountLoginChanged('Akun Google telah dilepas dari Finesheet Anda.'));
        });
        $request->session()->forget('google_context');

        return response()->json(['message' => 'Google berhasil dilepas.']);
    }

    public function enabled(): bool
    {
        return filled(config('services.google.client_id')) && filled(config('services.google.client_secret')) && filled(config('services.google.redirect'));
    }

    private function driver()
    {
        return Socialite::driver('google')->setScopes(['openid', 'profile', 'email'])->enablePKCE();
    }

    private function context(Request $request, string $mode): void
    {
        $request->session()->put('google_context', [
            'mode' => $mode, 'user_id' => $request->user()->id,
            'fingerprint' => hash('sha256', $request->user()->password),
            'expires' => now()->addMinutes(10)->timestamp,
        ]);
    }

    private function failure(string $message, bool $profile = false)
    {
        return redirect('/#/'.($profile ? 'profile' : 'login').'?google_error='.rawurlencode($message));
    }

    private function localCallbackOrigin(Request $request): ?string
    {
        $callback = parse_url((string) config('services.google.redirect'));
        $localHosts = ['localhost', '127.0.0.1', '[::1]'];
        if (! in_array($callback['host'] ?? '', $localHosts, true) || ! in_array($request->getHost(), $localHosts, true)) {
            return null;
        }
        $origin = ($callback['scheme'] ?? 'http').'://'.$callback['host'].(isset($callback['port']) ? ':'.$callback['port'] : '');

        return $request->getSchemeAndHttpHost() !== $origin ? $origin : null;
    }

    private function ensureLocalCallbackOrigin(Request $request): void
    {
        if ($origin = $this->localCallbackOrigin($request)) {
            throw ValidationException::withMessages(['google' => 'Buka profil melalui '.$origin.'/#/profile lalu ulangi penautan Google.']);
        }
    }

    private function logFailure(Request $request, string $reason): void
    {
        Log::warning('Google OAuth failed', [
            'reason' => $reason,
            'request_host' => $request->getHost(),
            'callback_host' => parse_url((string) config('services.google.redirect'), PHP_URL_HOST),
        ]);
    }
}
