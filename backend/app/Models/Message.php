<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Message extends Model
{
    protected $fillable = [
        'conversation_id', 'role', 'content', 'sources', 'style', 'feedback',
        'input_tokens', 'output_tokens', 'cost_usd', 'latency_ms', 'answered', 'flags', 'prompt_version',
    ];

    protected function casts(): array
    {
        return [
            'sources' => 'array',
            'flags' => 'array',
            'answered' => 'boolean',
            'cost_usd' => 'decimal:6',
        ];
    }

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class);
    }
}