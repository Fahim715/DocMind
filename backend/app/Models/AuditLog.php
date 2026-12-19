<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AuditLog extends Model
{
    protected $fillable = ['user_id', 'action', 'details', 'ip'];

    protected function casts(): array
    {
        return ['details' => 'array'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** One line to write an audit entry from anywhere: AuditLog::record($user, 'document.upload', [...]) */
    public static function record(?User $user, string $action, array $details = [], ?string $ip = null): self
    {
        return static::create(['user_id' => $user?->id, 'action' => $action, 'details' => $details, 'ip' => $ip]);
    }
}