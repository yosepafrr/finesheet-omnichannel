<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\GoogleProvider;
use Laravel\Socialite\Two\User as GoogleUser;
use Mockery;
use Tests\TestCase;

class GoogleLoginTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();
        config(['services.google.client_id' => 'test-client', 'services.google.client_secret' => 'test-secret', 'services.google.redirect' => 'https://finesheet.id/auth/google/callback']);
    }

    public function test_redirect_requests_only_identity_scopes_and_uses_state_and_pkce(): void
    {
        $response = $this->get('/auth/google')->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $query);
        $this->assertSame('openid profile email', $query['scope']);
        $this->assertNotEmpty($query['state']);
        $this->assertNotEmpty($query['code_challenge']);
        $this->assertSame('S256', $query['code_challenge_method']);
        $this->assertSame('login', session('google_context.mode'));
    }

    public function test_google_http_client_keeps_tls_verification_and_bounded_timeouts(): void
    {
        $options = config('services.google.guzzle');
        $this->assertTrue($options['verify']);
        $this->assertSame(5, $options['connect_timeout']);
        $this->assertSame(15, $options['timeout']);
        if (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) {
            $this->assertSame(CURLSSLOPT_NATIVE_CA, $options['curl'][CURLOPT_SSL_OPTIONS]);
        } else {
            $this->assertSame([], $options['curl']);
        }
    }

    public function test_callback_rejects_invalid_state_without_authenticating(): void
    {
        $this->withSession(['google_context' => $this->context('login'), 'state' => 'expected'])
            ->get('/auth/google/callback?code=test&state=wrong')->assertRedirectContains('google_error');
        $this->assertGuest();
    }

    public function test_local_login_moves_to_callback_host_before_creating_oauth_state(): void
    {
        config(['services.google.redirect' => 'http://localhost:8000/auth/google/callback']);
        $this->get('http://127.0.0.1:8000/auth/google')->assertRedirect('http://localhost:8000/auth/google');
        $this->assertNull(session('google_context'));
        $this->assertNull(session('state'));

        $response = $this->get('http://localhost:8000/auth/google')->assertRedirect();
        parse_str(parse_url($response->headers->get('Location'), PHP_URL_QUERY), $query);
        $this->assertSame('http://localhost:8000/auth/google/callback', $query['redirect_uri']);
        $this->assertSame(session('state'), $query['state']);
    }

    public function test_linking_from_different_local_host_requires_reopening_profile_on_callback_host(): void
    {
        config(['services.google.redirect' => 'http://localhost:8000/auth/google/callback']);
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('http://127.0.0.1:8000/api/profile/google/connect', ['current_password' => 'password'])
            ->assertUnprocessable()->assertJsonValidationErrors('google');
        $this->assertNull(session('google_context'));
    }

    public function test_callback_requires_unexpired_single_use_context(): void
    {
        $this->get('/auth/google/callback?code=test')->assertRedirectContains('google_error');
        $context = $this->context('login');
        $context['expires'] = now()->subMinute()->timestamp;
        $this->withSession(['google_context' => $context])->get('/auth/google/callback?code=test')->assertRedirectContains('google_error');
        $this->assertGuest();
    }

    public function test_new_google_account_has_required_verified_email_and_can_set_password(): void
    {
        $this->mockGoogle();
        $this->withSession(['google_context' => $this->context('login')])->get('/auth/google/callback?code=test')->assertRedirect('/#/dashboard');
        $user = User::where('email', 'google@example.com')->firstOrFail();
        $this->assertAuthenticatedAs($user);
        $this->assertFalse($user->password_login_enabled);
        $this->assertNotNull($user->email_verified_at);
        $this->assertSame('google-123', $user->google_id);
        $this->putJson('/api/profile/password', ['password' => 'NewPassword42', 'password_confirmation' => 'NewPassword42'])->assertOk();
        $this->assertTrue($user->fresh()->password_login_enabled);
        $this->assertTrue(Hash::check('NewPassword42', $user->fresh()->password));
    }

    public function test_existing_email_is_never_automatically_linked(): void
    {
        $user = User::factory()->create(['email' => 'google@example.com']);
        $this->mockGoogle();
        $this->withSession(['google_context' => $this->context('login')])->get('/auth/google/callback?code=test')->assertRedirectContains('google_error');
        $this->assertGuest();
        $this->assertNull($user->fresh()->google_id);
        $this->assertDatabaseCount('users', 1);
    }

    public function test_known_google_subject_logs_into_same_account_even_if_google_email_changes(): void
    {
        $user = $this->linkedUser();
        $this->mockGoogle('google-123', 'changed@example.com');
        $this->withSession(['google_context' => $this->context('login')])->get('/auth/google/callback?code=test')->assertRedirect('/#/dashboard');
        $this->assertAuthenticatedAs($user);
        $this->assertSame('google@example.com', $user->fresh()->email);
    }

    public function test_google_login_does_not_clear_device_operator_restrictions(): void
    {
        $user = $this->linkedUser();
        $profile = $user->accessProfiles()->create(['name' => 'Operator', 'layout' => 'order_operations', 'permissions' => ['orders.view'], 'is_active' => true]);
        $this->mockGoogle();
        $this->withSession(['google_context' => $this->context('login'), 'active_access_profile_id' => $profile->id])
            ->get('/auth/google/callback?code=test')->assertRedirect('/#/dashboard');
        $this->getJson('/api/access/context')->assertOk()->assertJsonPath('is_owner_mode', false);
    }

    public function test_authenticated_owner_can_link_but_cannot_take_another_users_google_identity(): void
    {
        $user = User::factory()->create();
        $this->mockGoogle();
        $this->actingAs($user)->withSession(['google_context' => $this->context('link', $user)])
            ->get('/auth/google/callback?code=test')->assertRedirect('/#/profile?google_success=1');
        $this->assertSame('google-123', $user->fresh()->google_id);
        $other = User::factory()->create();
        $this->actingAs($other)->withSession(['google_context' => $this->context('link', $other)])
            ->get('/auth/google/callback?code=test')->assertRedirectContains('google_error');
        $this->assertNull($other->fresh()->google_id);
    }

    public function test_link_request_requires_current_password(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/profile/google/connect', [])->assertUnprocessable();
        $this->postJson('/api/profile/google/connect', ['current_password' => 'password'])->assertOk()->assertJsonStructure(['url']);
    }

    public function test_unverified_google_email_cannot_create_account(): void
    {
        $this->mockGoogle(verified: false);
        $this->withSession(['google_context' => $this->context('login')])->get('/auth/google/callback?code=test')->assertRedirectContains('google_error');
        $this->assertGuest();
        $this->assertDatabaseCount('users', 0);
    }

    public function test_google_cannot_be_unlinked_without_another_working_login_method(): void
    {
        $user = $this->linkedUser();
        $user->forceFill(['password_login_enabled' => false])->save();
        $session = [
            'account_verified_user_id' => $user->id, 'account_verified_at' => now()->timestamp,
            'account_verified_fingerprint' => hash('sha256', $user->password),
        ];
        $this->actingAs($user)->withSession($session)->deleteJson('/api/profile/google')->assertUnprocessable();
        $this->assertSame('google-123', $user->fresh()->google_id);
    }

    public function test_owner_can_unlink_google_after_confirming_password(): void
    {
        $user = $this->linkedUser();
        $this->actingAs($user)->deleteJson('/api/profile/google', ['current_password' => 'password'])->assertOk();
        $this->assertNull($user->fresh()->google_id);
        $this->assertNotNull($user->fresh()->email);
    }

    public function test_passwordless_account_requires_recent_google_verification_for_changes(): void
    {
        $user = $this->linkedUser();
        $user->forceFill(['password_login_enabled' => false])->save();
        $this->actingAs($user)->putJson('/api/profile/password', ['password' => 'NewPassword42', 'password_confirmation' => 'NewPassword42'])
            ->assertUnprocessable()->assertJsonValidationErrors('current_password');
    }

    private function linkedUser(): User
    {
        $user = User::factory()->create(['email' => 'google@example.com']);
        $user->forceFill(['google_id' => 'google-123', 'google_email' => 'google@example.com', 'google_linked_at' => now()])->save();

        return $user;
    }

    private function context(string $mode, ?User $user = null): array
    {
        return ['mode' => $mode, 'expires' => now()->addMinutes(10)->timestamp, 'user_id' => $user?->id, 'fingerprint' => $user ? hash('sha256', $user->password) : ''];
    }

    private function mockGoogle(string $id = 'google-123', string $email = 'google@example.com', bool $verified = true): void
    {
        $google = (new GoogleUser)->setRaw(['email_verified' => $verified])->map(['id' => $id, 'email' => $email, 'name' => 'Google Tester']);
        $provider = Mockery::mock(GoogleProvider::class);
        $provider->shouldReceive('setScopes')->andReturnSelf();
        $provider->shouldReceive('enablePKCE')->andReturnSelf();
        $provider->shouldReceive('user')->andReturn($google);
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);
    }
}
