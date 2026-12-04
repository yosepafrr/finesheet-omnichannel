<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AccessControlService;
use App\Services\PhoneNumberService;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AuthenticatedSessionController extends Controller
{
    /**
     * Handle an incoming authentication request.
     */
    public function store(Request $request): Response
    {
        $identifier = trim((string) $request->input('login', $request->input('email', '')));
        $request->merge(['login' => $identifier]);
        $request->validate([
            'login' => ['required', 'string', 'max:255'],
            'password' => ['required', 'string'],
        ]);

        $this->ensureIsNotRateLimited($request);

        $phone = app(PhoneNumberService::class)->normalize($identifier);
        $user = str_contains($identifier, '@')
            ? User::whereRaw('LOWER(email) = ?', [Str::lower($identifier)])->first()
            : ($phone ? User::where('phone', $phone)->whereNotNull('phone_verified_at')->first() : null);

        if (! $user || ! $user->password_login_enabled || ! Auth::attempt(['email' => $user->email, 'password' => $request->password], $request->boolean('remember'))) {
            RateLimiter::hit($this->throttleKey($request));

            throw ValidationException::withMessages([
                'password' => 'Email/nomor HP atau password tidak sesuai.',
            ]);
        }

        RateLimiter::clear($this->throttleKey($request));

        $request->session()->regenerate();

        return response()->noContent();
    }

    /**
     * Destroy an authenticated session.
     */
    public function destroy(Request $request, AccessControlService $access): Response
    {
        Auth::guard('web')->logout();

        $access->forgetDeviceProfile();

        $request->session()->invalidate();

        $request->session()->regenerateToken();

        return response()->noContent();
    }

    /**
     * Ensure the login request is not rate limited.
     */
    protected function ensureIsNotRateLimited(Request $request): void
    {
        if (! RateLimiter::tooManyAttempts($this->throttleKey($request), 5)) {
            return;
        }

        $seconds = RateLimiter::availableIn($this->throttleKey($request));

        throw ValidationException::withMessages([
            'email' => trans('auth.throttle', [
                'seconds' => $seconds,
                'minutes' => ceil($seconds / 60),
            ]),
        ]);
    }

    /**
     * Get the rate limiting throttle key for the request.
     */
    protected function throttleKey(Request $request): string
    {
        $identifier = (string) $request->input('login', $request->input('email', ''));
        $identifier = app(PhoneNumberService::class)->normalize($identifier) ?? Str::lower(trim($identifier));
        return hash('sha256', $identifier.'|'.$request->ip());
    }
}
