<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class AccountReauthentication
{
    public function ensure(Request $request): void
    {
        if ($request->user()->password_login_enabled) {
            $request->validate(['current_password' => ['required', 'string', 'current_password:web']]);

            return;
        }

        $recent = $request->session()->get('account_verified_at', 0);
        if ($request->session()->get('account_verified_user_id') !== $request->user()->id
            || $recent < now()->subMinutes(5)->timestamp
            || ! hash_equals((string) $request->session()->get('account_verified_fingerprint'), hash('sha256', $request->user()->password))) {
            throw ValidationException::withMessages(['current_password' => 'Silakan verifikasi ulang melalui Google sebelum mengubah data login.']);
        }
    }

    public function remember(Request $request): void
    {
        $request->session()->put([
            'account_verified_at' => now()->timestamp,
            'account_verified_user_id' => $request->user()->id,
            'account_verified_fingerprint' => hash('sha256', $request->user()->password),
        ]);
    }
}
