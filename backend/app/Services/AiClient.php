<?php

namespace App\Services;

use App\Models\Document;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;

class AiClient
{
    private function http(): PendingRequest
    {
        return Http::baseUrl(rtrim(config('services.ai.url'), '/'))
            ->withHeaders(['X-Internal-Key' => (string) config('services.ai.key')])
            ->acceptJson();
    }

    /** Send the file to FastAPI, which parses, chunks, embeds and stores it. */
    public function ingest(Document $document, string $contents): array
    {
        return $this->http()
            ->timeout(840)   // ingest runs in the background queue, so a long wait is fine
            ->attach('file', $contents, $document->original_name)
            ->post('/ingest', [
                'document_id' => (string) $document->id,
                'workspace_id' => (string) $document->workspace_id,
                'title' => $document->title,
            ])
            ->throw()
            ->json();
    }

    public function deleteDocument(int $documentId): void
    {
        $this->http()->delete("/documents/{$documentId}")->throw();
    }

    /** Summarise, compare, FAQ: normal JSON request/response. */
    public function tool(string $path, array $payload): array
    {
        return $this->http()->timeout(900)->post($path, $payload)->throw()->json();   // local CPU models can be slow
    }

    /** Chat: returns a response whose body we read piece by piece while it streams. */
    public function chatStream(array $payload): Response
    {
        return $this->http()
            ->withOptions(['stream' => true])
            ->withHeaders(['Accept' => 'text/event-stream'])
            ->timeout(600)
            ->post('/chat', $payload);
    }
}