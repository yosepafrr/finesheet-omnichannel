<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\AccountReauthentication;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class ProfileController extends Controller
{
    public function update(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'sometimes|required|string|email|max:255',
        ]);

        if (isset($validated['email']) && $validated['email'] !== $request->user()->email) {
            throw ValidationException::withMessages(['email' => 'Gunakan verifikasi email di bagian Metode login untuk mengubah alamat email.']);
        }
        $request->user()->update(['name' => $validated['name']]);

        return response()->json([
            'message' => 'Profile updated successfully',
            'user' => $request->user(),
        ]);
    }

    public function updatePassword(Request $request, AccountReauthentication $reauth)
    {
        $reauth->ensure($request);
        $validated = $request->validate([
            'password' => ['required', 'string', 'max:255', 'confirmed', Password::defaults()],
        ]);
        if (Hash::check($validated['password'], $request->user()->password)) {
            throw ValidationException::withMessages(['password' => 'Password baru harus berbeda dari password yang sedang digunakan.']);
        }

        $request->user()->forceFill([
            'password' => Hash::make($validated['password']),
            'password_login_enabled' => true,
        ])->save();
        $reauth->remember($request);

        return response()->json([
            'message' => 'Password updated successfully',
        ]);
    }
}
