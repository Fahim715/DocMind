<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Document;
use App\Services\AiClient;
use Illuminate\Http\Request;

class AiToolsController extends Controller
{
    private function authorizeDocument(Request $request, Document $document): void
    {
        abort_unless($request->user()->canAccessWorkspace($document->workspace_id), 403);
        abort_unless($document->status === 'ready', 409, 'This document is not ready yet.');
    }

    public function summarize(Request $request, Document $document, AiClient $ai)
    {
        $this->authorizeDocument($request, $document);
        $style = $request->validate(['style' => 'nullable|in:concise,detailed,simple'])['style'] ?? 'concise';
        AuditLog::record($request->user(), 'tool.summarize', ['document_id' => $document->id], $request->ip());

        return $ai->tool('/summarize', ['document_id' => $document->id, 'style' => $style]);
    }

    public function faq(Request $request, Document $document, AiClient $ai)
    {
        $this->authorizeDocument($request, $document);
        $count = $request->validate(['count' => 'nullable|integer|min:3|max:20'])['count'] ?? 8;
        AuditLog::record($request->user(), 'tool.faq', ['document_id' => $document->id], $request->ip());

        return $ai->tool('/faq', ['document_id' => $document->id, 'count' => $count]);
    }

    public function compare(Request $request, AiClient $ai)
    {
        $data = $request->validate([
            'document_a' => 'required|integer|exists:documents,id',
            'document_b' => 'required|integer|exists:documents,id|different:document_a',
        ]);
        $a = Document::findOrFail($data['document_a']);
        $b = Document::findOrFail($data['document_b']);
        $this->authorizeDocument($request, $a);
        $this->authorizeDocument($request, $b);
        AuditLog::record($request->user(), 'tool.compare', ['documents' => [$a->id, $b->id]], $request->ip());

        return $ai->tool('/compare', ['document_id_a' => $a->id, 'document_id_b' => $b->id]);
    }
}