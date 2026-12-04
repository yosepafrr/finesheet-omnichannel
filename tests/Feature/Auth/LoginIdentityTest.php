<?php

namespace Tests\Feature\Auth;

use App\Jobs\SendAccountVerification;
use App\Models\AccountContactVerification;
use App\Models\User;
use App\Notifications\VerifyAccountEmail;
use App\Services\PhoneNumberService;
use App\Services\WhatsAppVerificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Str;
use Tests\TestCase;

class LoginIdentityTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        Queue::fake();
        Http::preventStrayRequests();
        config(['services.whatsapp.token' => 'test-token', 'services.whatsapp.phone_number_id' => '123456', 'services.whatsapp.template' => 'finesheet_otp']);
    }

    public function test_phone_formats_share_one_normalized_identifier(): void
    {
        $normalizer = app(PhoneNumberService::class);
        $this->assertSame('+6281234567890', $normalizer->normalize('0812-3456-7890'));
        $this->assertSame('+6281234567890', $normalizer->normalize('+62 812 3456 7890'));
        $this->assertNull($normalizer->normalize('abc081234567890'));
        $this->assertNull($normalizer->normalize('123'));
    }

    public function test_verified_phone_can_login_using_existing_password(): void
    {
        $user = User::factory()->create();
        $user->forceFill(['phone' => '+6281234567890', 'phone_verified_at' => now()])->save();
        $this->postJson('/login', ['login' => '0812-3456-7890', 'password' => 'password'])->assertNoContent();
        $this->assertAuthenticatedAs($user);
    }

    public function test_unverified_phone_cannot_login(): void
    {
        $user = User::factory()->create();
        $user->forceFill(['phone' => '+6281234567890'])->save();
        $this->postJson('/login', ['login' => '081234567890', 'password' => 'password'])->assertUnprocessable();
        $this->assertGuest();
    }

    public function test_email_login_is_case_insensitive_and_legacy_email_field_still_works(): void
    {
        $user = User::factory()->create(['email' => 'tester@example.com']);
        $this->postJson('/login', ['email' => 'TESTER@EXAMPLE.COM', 'password' => 'password'])->assertNoContent();
        $this->assertAuthenticatedAs($user);
    }

    public function test_password_disabled_google_account_cannot_login_using_placeholder_password(): void
    {
        $user = User::factory()->create();
        $user->forceFill(['password_login_enabled' => false])->save();
        $this->postJson('/login', ['login' => $user->email, 'password' => 'password'])->assertUnprocessable();
        $this->assertGuest();
    }

    public function test_profile_cannot_change_email_directly_or_remove_required_email(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->putJson('/api/profile', ['name' => 'Changed', 'email' => 'other@example.com'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->putJson('/api/profile', ['name' => 'Changed', 'email' => ''])->assertUnprocessable();
        $this->putJson('/api/profile', ['name' => 'Changed'])->assertOk();
        $this->assertSame($user->email, $user->fresh()->email);
    }

    public function test_identity_request_requires_owner_password_and_returns_no_secret(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/profile/phone/request', ['target' => '081234567890'])->assertUnprocessable();
        $this->postJson('/api/profile/phone/request', ['target' => '081234567890', 'current_password' => 'password'])
            ->assertOk()->assertJsonStructure(['verification_id'])->assertJsonMissingPath('token');
        $record = AccountContactVerification::firstOrFail();
        $this->assertSame('+6281234567890', $record->target);
        $this->assertNull($user->fresh()->phone);
        Queue::assertPushed(SendAccountVerification::class, function ($job) use ($record) {
            $this->assertTrue(Hash::check($job->token, $record->token_hash));

            return $job->verificationId === $record->id;
        });
        $this->postJson('/api/profile/phone/request', ['target' => '081234567891', 'current_password' => 'password'])->assertUnprocessable();
    }

    public function test_whatsapp_must_be_configured_before_enrollment(): void
    {
        config(['services.whatsapp.token' => null]);
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/profile/phone/request', ['target' => '081234567890', 'current_password' => 'password'])->assertUnprocessable();
        $this->assertDatabaseCount('account_contact_verifications', 0);
    }

    public function test_whatsapp_worker_sends_authentication_template_and_marks_sent(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['messages' => [['id' => 'message-1']]])]);
        $user = User::factory()->create();
        $record = $this->challenge($user, 'phone', '+6281234567890', '123456', 'queued');
        (new SendAccountVerification($record->id, '123456'))->handle(app(WhatsAppVerificationService::class));
        $this->assertSame('sent', $record->fresh()->status);
        Http::assertSent(fn ($request) => $request['to'] === '6281234567890'
            && $request['template']['components'][0]['parameters'][0]['text'] === '123456'
            && $request['template']['components'][1]['parameters'][0]['text'] === '123456');
    }

    public function test_failed_whatsapp_delivery_does_not_mark_phone_verified(): void
    {
        Http::fake(['graph.facebook.com/*' => Http::response(['error' => ['message' => 'invalid template']], 400)]);
        $user = User::factory()->create();
        $record = $this->challenge($user, 'phone', '+6281234567890', '123456', 'queued');
        try {
            (new SendAccountVerification($record->id, '123456'))->handle(app(WhatsAppVerificationService::class));
        } catch (\RuntimeException $e) {
            $this->assertStringNotContainsString('123456', $e->getMessage());
        }
        $this->assertSame('failed', $record->fresh()->status);
        $this->assertNull($user->fresh()->phone_verified_at);
    }

    public function test_otp_is_single_use_bound_to_user_and_changes_phone_only_after_verification(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $record = $this->challenge($user, 'phone', '+6281234567890', '123456');
        $data = ['verification_id' => $record->id, 'token' => '123456'];
        $this->actingAs($other)->postJson('/api/profile/phone/verify', $data)->assertUnprocessable();
        $this->actingAs($user)->postJson('/api/profile/phone/verify', $data)->assertOk();
        $this->assertSame('+6281234567890', $user->fresh()->phone);
        $this->assertNotNull($user->fresh()->phone_verified_at);
        $this->postJson('/api/profile/phone/verify', $data)->assertUnprocessable();
    }

    public function test_otp_attempts_are_committed_and_lock_after_five_failures(): void
    {
        $user = User::factory()->create();
        $record = $this->challenge($user, 'phone', '+6281234567890', '123456');
        $this->actingAs($user);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/profile/phone/verify', ['verification_id' => $record->id, 'token' => '000000'])->assertUnprocessable();
        }
        $this->assertSame(5, $record->fresh()->attempts);
        $this->postJson('/api/profile/phone/verify', ['verification_id' => $record->id, 'token' => '123456'])->assertUnprocessable();
        $this->assertNull($user->fresh()->phone);
    }

    public function test_expired_code_and_code_issued_before_password_change_cannot_be_used(): void
    {
        $user = User::factory()->create();
        $record = $this->challenge($user, 'phone', '+6281234567890', '123456');
        $record->update(['expires_at' => now()->subMinute()]);
        $this->actingAs($user)->postJson('/api/profile/phone/verify', ['verification_id' => $record->id, 'token' => '123456'])->assertUnprocessable();
        $record->update(['expires_at' => now()->addMinutes(10)]);
        $user->update(['password' => 'OtherPassword42']);
        $this->postJson('/api/profile/phone/verify', ['verification_id' => $record->id, 'token' => '123456'])->assertUnauthorized();
        $this->actingAs($user->fresh())->withSession(['password_hash_web' => $user->password])
            ->postJson('/api/profile/phone/verify', ['verification_id' => $record->id, 'token' => '123456'])->assertUnprocessable();
    }

    public function test_email_link_keeps_old_email_until_confirmed_and_invalidates_reset_tokens(): void
    {
        $user = User::factory()->create();
        $oldEmail = $user->email;
        $token = Str::random(64);
        $record = $this->challenge($user, 'email', 'new@example.com', $token, 'queued');
        (new SendAccountVerification($record->id, $token))->handle(app(WhatsAppVerificationService::class));
        Notification::assertSentOnDemand(VerifyAccountEmail::class);
        $this->assertSame($oldEmail, $user->fresh()->email);
        Password::createToken($user);
        $this->actingAs($user)->postJson('/api/profile/email/verify', ['verification_id' => $record->id, 'token' => $token])->assertOk();
        $this->assertSame('new@example.com', $user->fresh()->email);
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => $oldEmail]);
        $this->assertNotNull($user->fresh()->email_verified_at);
    }

    public function test_phone_cannot_be_taken_from_another_account_and_can_be_removed(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $other->forceFill(['phone' => '+6281234567890', 'phone_verified_at' => now()])->save();
        $this->actingAs($user)->postJson('/api/profile/phone/request', ['target' => '081234567890', 'current_password' => 'password'])->assertUnprocessable();
        $this->actingAs($other)->deleteJson('/api/profile/phone', ['current_password' => 'password'])->assertOk();
        $this->assertNull($other->fresh()->phone);
    }

    public function test_operator_cannot_change_identity_or_start_google_linking(): void
    {
        $user = User::factory()->create();
        $profile = $user->accessProfiles()->create(['name' => 'Operator', 'layout' => 'order_operations', 'permissions' => ['orders.view'], 'is_active' => true]);
        $this->actingAs($user)->withSession(['active_access_profile_id' => $profile->id])
            ->getJson('/api/profile/identities')->assertForbidden();
        $this->postJson('/api/profile/google/connect', ['current_password' => 'password'])->assertForbidden();
        $this->get('/auth/google/reauth')->assertForbidden();
    }

    private function challenge(User $user, string $kind, string $target, string $token, string $status = 'sent'): AccountContactVerification
    {
        return AccountContactVerification::create([
            'id' => (string) Str::uuid(), 'user_id' => $user->id, 'kind' => $kind, 'target' => $target,
            'token_hash' => Hash::make($token), 'auth_fingerprint' => hash('sha256', $user->password),
            'expires_at' => now()->addMinutes(10), 'status' => $status,
        ]);
    }
}
