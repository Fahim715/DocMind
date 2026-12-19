<?php

namespace App\Http\Controllers;

use App\Jobs\ProcessDocument;
use App\Models\AuditLog;
use App\Models\Document;
use App\Models\Workspace;
use App\Services\AiClient;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class DocumentController extends Controller
{
    public function index(Request $request, Workspace $workspace)
    {
        abort_unless($request->user()->canAccessWorkspace($workspace->id), 403);

        return $workspace->documents()->with('uploader:id,name')->latest()->get();
    }

    public function store(Request $request, Workspace $workspace)
    {
        $request->validate([
            'file' => 'required|file|mimes:pdf,docx,txt|max:20480',   // 20 MB
            'title' => 'nullable|string|max:200',
        ]);
        $file = $request->file('file');
        $path = $file->store("documents/{$workspace->id}");          // default disk: local now, S3 on AWS

        $document = $workspace->documents()->create([
            'uploaded_by' => $request->user()->id,
            'title' => $request->input('title') ?: $file->getClientOriginalName(),
            'original_name' => $file->getClientOriginalName(),
            'path' => $path,
            'mime' => $file->getMimeType(),
            'size' => $file->getSize(),
            'status' => 'uploaded',
        ]);

        ProcessDocument::dispatch($document);
        AuditLog::record($request->user(), 'document.upload', ['document_id' => $document->id], $request->ip());

        return response()->json($document, 201);
    }

    public function reindex(Request $request, Document $document)
    {
        $document->update(['status' => 'uploaded', 'error' => null]);
        ProcessDocument::dispatch($document);
        AuditLog::record($request->user(), 'document.reindex', ['document_id' => $document->id], $request->ip());

        return $document;
    }

    public function destroy(Request $request, Document $document, AiClient $ai)
    {
        $ai->deleteDocument($document->id);
        Storage::delete($document->path);
        AuditLog::record($request->user(), 'document.delete',
            ['document_id' => $document->id, 'title' => $document->title], $request->ip());
        $document->delete();

        return response()->noContent();
    }
}