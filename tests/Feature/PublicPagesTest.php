<?php

namespace Tests\Feature;

use Tests\TestCase;

class PublicPagesTest extends TestCase
{
    public function test_public_information_pages_are_available_without_authentication(): void
    {
        foreach ([
            '/',
            '/privacy-policy',
            '/terms-of-service',
            '/tiktok-ads-integration',
        ] as $path) {
            $this->get($path)
                ->assertOk()
                ->assertViewIs('react');
        }
    }

    public function test_public_shell_exposes_reviewable_business_metadata(): void
    {
        $this->get('/tiktok-ads-integration')
            ->assertOk()
            ->assertSee('<title>Finesheet</title>', false)
            ->assertSee('developer@finesheet.id')
            ->assertSee('"publisher"', false)
            ->assertDontSee('"Person"', false);
    }

    public function test_creator_page_and_portrait_are_no_longer_public(): void
    {
        $this->get('/meet-the-creators')->assertNotFound();
        $this->get('/images/yosep.jpg')->assertNotFound();
        $this->assertFileDoesNotExist(public_path('images/yosep.jpg'));
    }

    public function test_clean_app_paths_serve_the_react_shell(): void
    {
        foreach (['/login', '/dashboard', '/orders/123', '/products/master/12', '/stock-management?product=12&variant=45', '/reset-password'] as $path) {
            $this->get($path)->assertOk()->assertViewIs('react');
        }
    }
}
