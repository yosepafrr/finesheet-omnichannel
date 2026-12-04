<?php

use App\Http\Controllers\Auth\AuthenticatedSessionController;
use App\Http\Controllers\Auth\RegisteredUserController;
use App\Http\Controllers\Auth\PasswordRecoveryController;
use App\Http\Controllers\Auth\GoogleAuthController;
use Illuminate\Support\Facades\Route;

Route::get('/auth/options', [GoogleAuthController::class, 'options']);
Route::get('/auth/google', [GoogleAuthController::class, 'login'])->middleware('throttle:20,1');
Route::get('/auth/google/callback', [GoogleAuthController::class, 'callback'])->middleware('throttle:30,1');
Route::get('/auth/google/reauth', [GoogleAuthController::class, 'reauthenticate'])->middleware(['auth', 'access.profile', 'throttle:10,1']);

Route::middleware('guest')->group(function () {
    Route::post('/forgot-password', [PasswordRecoveryController::class, 'requestLink'])
        ->middleware('throttle:10,1')->name('password.email');
    Route::post('/reset-password', [PasswordRecoveryController::class, 'reset'])
        ->middleware('throttle:10,1')->name('password.update');
    Route::post('/register', [RegisteredUserController::class, 'store'])
        ->name('register');

    Route::post('/login', [AuthenticatedSessionController::class, 'store'])
        ->name('login');
});

Route::middleware('auth')->group(function () {
    Route::post('/logout', [AuthenticatedSessionController::class, 'destroy'])
        ->name('logout');
});
