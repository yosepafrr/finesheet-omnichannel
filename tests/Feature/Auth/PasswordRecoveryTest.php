<?php

namespace Tests\Feature\Auth;

use App\Jobs\SendPasswordResetLink;
use App\Models\User;
use App\Notifications\PasswordChanged;
use App\Notifications\ResetPasswordLink;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class PasswordRecoveryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
    }

    public function test_request_is_queued_and_never_reveals_whether_an_email_exists(): void
    {
        Queue::fake();
        $user = User::factory()->create();
        $known = $this->postJson('/forgot-password', ['email' => $user->email])->assertOk();
        $unknown = $this->postJson('/forgot-password', ['email' => 'missing@example.com'])->assertOk();
        $this->assertSame($known->json(), $unknown->json());
        Queue::assertPushed(SendPasswordResetLink::class, 2);
        Queue::assertPushedOn('default', SendPasswordResetLink::class);
        Notification::assertNothingSent();
    }

    public function test_worker_sends_one_use_link_to_configured_origin_and_stores_only_hashed_token(): void
    {
        config(['app.url' => 'https://finesheet.id']);
        $user = User::factory()->create();
        (new SendPasswordResetLink($user->email))->handle();
        Notification::assertSentTo($user, ResetPasswordLink::class, function ($notification) use ($user) {
            $mail = $notification->toMail($user);
            $this->assertStringStartsWith('https://finesheet.id/#/reset-password?', $mail->actionUrl);
            $this->assertStringContainsString(rawurlencode($user->email), $mail->actionUrl);
            $stored = DB::table('password_reset_tokens')->where('email', $user->email)->value('token');
            $this->assertNotSame($notification->token, $stored);
            $this->assertTrue(Hash::check($notification->token, $stored));
            return true;
        });
        (new SendPasswordResetLink('missing@example.com'))->handle();
        Notification::assertCount(1);
    }

    public function test_requests_have_per_account_cooldown_and_hourly_limit(): void
    {
        Queue::fake();
        $email = User::factory()->create()->email;
        $this->postJson('/forgot-password', ['email' => $email])->assertOk();
        $this->postJson('/forgot-password', ['email' => $email])->assertOk();
        Queue::assertPushed(SendPasswordResetLink::class, 1);
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->travel(61)->seconds();
            $this->postJson('/forgot-password', ['email' => $email])->assertOk();
        }
        Queue::assertPushed(SendPasswordResetLink::class, 5);
    }

    public function test_ip_limit_applies_even_when_requesting_different_accounts(): void
    {
        Queue::fake();
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/forgot-password', ['email' => "missing{$i}@example.com"])->assertOk();
        }
        $this->postJson('/forgot-password', ['email' => 'another@example.com'])->assertTooManyRequests();
    }

    public function test_reset_rotates_remember_token_revokes_sessions_and_notifies_without_logging_in(): void
    {
        config(['session.driver' => 'database']);
        $user = User::factory()->create();
        $other = User::factory()->create();
        foreach (['old-session-a' => $user, 'old-session-b' => $user, 'other-session' => $other] as $id => $owner) {
            DB::table('sessions')->insert(['id' => $id, 'user_id' => $owner->id, 'payload' => '', 'last_activity' => time()]);
        }
        $remember = $user->remember_token;
        $token = Password::createToken($user);
        $data = $this->credentials($user, $token);
        $this->postJson('/reset-password', $data)->assertOk();
        $this->assertTrue(Hash::check('StrongPassword42', $user->fresh()->password));
        $this->assertNotSame($remember, $user->fresh()->remember_token);
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertDatabaseHas('sessions', ['id' => 'other-session']);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);
        Notification::assertSentTo($user, PasswordChanged::class);
        $this->assertGuest();
        $this->postJson('/reset-password', $data)->assertUnprocessable()->assertJsonValidationErrors('token');
    }

    public function test_expired_invalid_and_other_users_tokens_are_rejected(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $token = Password::createToken($user);
        $this->postJson('/reset-password', $this->credentials($other, $token))->assertUnprocessable();
        $this->postJson('/reset-password', $this->credentials($user, str_repeat('x', 64)))->assertUnprocessable();
        $this->travel(16)->minutes();
        $this->postJson('/reset-password', $this->credentials($user, $token))->assertUnprocessable();
        $this->assertTrue(Hash::check('password', $user->fresh()->password));
        Notification::assertNothingSent();
    }

    public function test_new_password_must_meet_policy_and_match_confirmation(): void
    {
        $user = User::factory()->create();
        $token = Password::createToken($user);
        $this->postJson('/reset-password', array_replace($this->credentials($user, $token), ['password' => 'weak']))
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson('/reset-password', array_replace($this->credentials($user, $token), ['password_confirmation' => 'Mismatch42']))
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->assertTrue(Password::tokenExists($user, $token));
    }

    public function test_current_password_is_rejected_without_consuming_token_or_revoking_sessions(): void
    {
        config(['session.driver' => 'database']);
        $user = User::factory()->create(['password' => 'StrongPassword42']);
        $hash = $user->password;
        $remember = $user->remember_token;
        DB::table('sessions')->insert(['id' => 'existing-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => time()]);
        $token = Password::createToken($user);

        $this->postJson('/reset-password', $this->credentials($user, $token))
            ->assertUnprocessable()
            ->assertJsonPath('errors.password.0', 'Password baru harus berbeda dari password yang sedang digunakan.');

        $this->assertSame($hash, $user->fresh()->password);
        $this->assertSame($remember, $user->fresh()->remember_token);
        $this->assertTrue(Password::tokenExists($user, $token));
        $this->assertDatabaseHas('sessions', ['id' => 'existing-session']);
        Notification::assertNothingSent();

        $this->postJson('/reset-password', array_replace($this->credentials($user, $token), [
            'password' => 'DifferentPassword42', 'password_confirmation' => 'DifferentPassword42',
        ]))->assertOk();
        $this->assertTrue(Hash::check('DifferentPassword42', $user->fresh()->password));
    }

    public function test_invalid_token_does_not_reveal_whether_password_matches(): void
    {
        $user = User::factory()->create(['password' => 'StrongPassword42']);
        $this->postJson('/reset-password', $this->credentials($user, str_repeat('x', 64)))
            ->assertUnprocessable()->assertJsonValidationErrors('token')->assertJsonMissingValidationErrors('password');
    }

    public function test_historical_password_is_allowed_when_different_from_current_password(): void
    {
        $user = User::factory()->create(['password' => 'StrongPassword42']);
        $user->update(['password' => 'SecondPassword42']);
        $token = Password::createToken($user);
        $this->postJson('/reset-password', $this->credentials($user, $token))->assertOk();
        $this->assertTrue(Hash::check('StrongPassword42', $user->fresh()->password));
    }

    public function test_session_password_hash_rejects_old_sessions_for_non_database_drivers(): void
    {
        $user = User::factory()->create();
        $oldHash = $user->password;
        $user->update(['password' => 'NewPassword42']);
        $this->actingAs($user->fresh())->withSession(['password_hash_web' => $oldHash])
            ->getJson('/api/user')->assertUnauthorized();
        $this->assertGuest();
    }

    public function test_recovery_pages_are_public(): void
    {
        $this->get('/forgot-password')->assertOk()->assertSee('<div id="app"></div>', false);
        $this->get('/reset-password')->assertOk()->assertSee('<div id="app"></div>', false);
    }

    private function credentials(User $user, string $token): array
    {
        return ['email' => $user->email, 'token' => $token, 'password' => 'StrongPassword42', 'password_confirmation' => 'StrongPassword42'];
    }
}
