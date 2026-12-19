<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable;

    protected $fillable = ['name', 'email', 'password'];   // 'role' is NOT fillable on purpose

    protected $hidden = ['password', 'remember_token'];

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }

    public function workspaces(): BelongsToMany
    {
        return $this->belongsToMany(Workspace::class)->withTimestamps();
    }

    public function conversations(): HasMany
    {
        return $this->hasMany(Conversation::class);
    }

    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    /** Workspace ids this user may search. Admins may search all of them. */
    public function allowedWorkspaceIds(): array
    {
        $ids = $this->isAdmin()
            ? Workspace::pluck('id')
            : $this->workspaces()->pluck('workspaces.id');

        return $ids->map(fn ($id) => (int) $id)->all();
    }

    public function canAccessWorkspace(int $workspaceId): bool
    {
        return in_array($workspaceId, $this->allowedWorkspaceIds(), true);
    }
}