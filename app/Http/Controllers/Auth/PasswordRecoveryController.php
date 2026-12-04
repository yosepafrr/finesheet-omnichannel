<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Jobs\SendPasswordResetLink;
use App\Models\User;
use App\Notifications\PasswordChanged;
use Illuminate\Auth\Events\PasswordReset;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\Rules\Password as PasswordRule;
use Illuminate\Validation\ValidationException;

class PasswordRecoveryController extends Controller
{
    public function requestLink(Request $request): JsonResponse
    {
        $request->validate(['email' => ['required', 'string', 'email', 'max:255']]);
        $email = trim($request->string('email')->toString());
        $key = 'password-recovery:'.hash('sha256', Str::lower($email));

        // Queue the same operation for known and unknown emails; never reveal account existence.
        if (! RateLimiter::tooManyAttempts($key.':minute', 1) && ! RateLimiter::tooManyAttempts($key.':hour', 5)) {
            RateLimiter::hit($key.':minute', 60);
            RateLimiter::hit($key.':hour', 3600);
            SendPasswordResetLink::dispatch($email);
        }

        return response()->json(['message' => 'Jika email terdaftar, tautan untuk mengatur ulang password akan dikirim. Periksa inbox dan folder spam Anda.']);
    }

    public function reset(Request $request): JsonResponse
    {
        $credentials = $request->validate([
            'email' => ['required', 'string', 'email', 'max:255'],
            'token' => ['required', 'string', 'size:64'],
            'password' => ['required', 'string', 'max:255', 'confirmed', PasswordRule::defaults()],
        ]);

        $status = DB::transaction(function () use ($credentials) {
            // Serialize competing resets so the same token cannot succeed twice.
            User::where('email', $credentials['email'])->lockForUpdate()->first();

            return Password::reset($credentials, function (User $user, string $password) {
                if (Hash::check($password, $user->password)) {
                    throw ValidationException::withMessages([
                        'password' => 'Password baru harus berbeda dari password yang sedang digunakan.',
                    ]);
                }

                $user->forceFill([
                    'password' => Hash::make($password),
                    'password_login_enabled' => true,
                    'remember_token' => Str::random(60),
                ])->save();

                if (config('session.driver') === 'database') {
                    DB::connection(config('session.connection'))
                        ->table(config('session.table', 'sessions'))->where('user_id', $user->id)->delete();
                }

                event(new PasswordReset($user));
                $user->notify(new PasswordChanged);
            });
        });

        if ($status !== Password::PASSWORD_RESET) {
            throw ValidationException::withMessages(['token' => 'Tautan tidak valid atau sudah kedaluwarsa. Silakan minta tautan baru.']);
        }

        return response()->json(['message' => 'Password berhasil diubah. Silakan masuk kembali dengan password baru.']);
    }
}
