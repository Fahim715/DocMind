<?php

namespace App\Jobs;

use App\Models\Document;
use App\Services\AiClient;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

class ProcessDocument implements ShouldQueue
{
    use Queueable;

    public int $timeout = 900;   // seconds; big PDFs take a while on CPU
    public int $tries = 2;

    public function __construct(public Document $document) {}

    public function handle(AiClient $ai): void
    {
        $doc = $this->document;
        $doc->update(['status' => 'processing', 'error' => null]);

        $result = $ai->ingest($doc, Storage::get($doc->path));

        $doc->update([
            'status' => 'ready',
            'pages' => $result['pages'] ?? null,
            'chunks' => $result['chunks'] ?? null,
        ]);
    }

    /** Called by Laravel when all tries have failed. */
    public function failed(?Throwable $e): void
    {
        $this->document->update([
            'status' => 'failed',
            'error' => Str::limit($e?->getMessage() ?? 'Unknown error', 500),
        ]);
    }
}