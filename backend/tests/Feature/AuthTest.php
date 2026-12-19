<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_first_user_is_admin_and_second_is_member(): void
    {
        $body = ['name' => 'A', 'email' => 'a@example.com', 'password' => 'password123', 'password_confirmation' => 'password123'];
        $this->postJson('/api/register', $body)->assertCreated()->assertJsonPath('user.role', 'admin');

        $body['email'] = 'b@example.com';
        $this->postJson('/api/register', $body)->assertCreated()->assertJsonPath('user.role', 'member');
    }

    public function test_member_cannot_open_admin_stats(): void
    {
        $this->postJson('/api/register', ['name' => 'A', 'email' => 'a@example.com', 'password' => 'password123', 'password_confirmation' => 'password123']);
        $token = $this->postJson('/api/register', ['name' => 'B', 'email' => 'b@example.com', 'password' => 'password123', 'password_confirmation' => 'password123'])->json('token');

        $this->withToken($token)->getJson('/api/admin/stats')->assertForbidden();
    }
}