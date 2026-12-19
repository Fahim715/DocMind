<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Conversation;
use App\Models\Message;
use App\Services\AiClient;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Throwable;

class ChatController extends Controller
{
    public function conversations(Request $request)
    {
        return $request->user()->conversations()
            ->latest('updated_at')->limit(50)
            ->get(['id', 'title', 'workspace_id', 'updated_at']);
    }

    public function show(Request $request, Conversation $conversation)
    {
        abort_unless($conversation->user_id === $request->user()->id, 403);

        return $conversation->load(['messages' => fn ($q) => $q->orderBy('id')]);
    }

    public function ask(Request $request, AiClient $ai)
    {
        $data = $request->validate([
            'question' => 'required|string|min:3|max:2000',
            'workspace_id' => 'required|integer|exists:workspaces,id',
            'conversation_id' => 'nullable|integer',
            'style' => 'nullable|in:concise,detailed,simple',
        ]);
        $user = $request->user();
        abort_unless($user->canAccessWorkspace((int) $data['workspace_id']), 403, 'No access to this workspace.');

        $conversation = ! empty($data['conversation_id'])
            ? Conversation::where('user_id', $user->id)->findOrFail($data['conversation_id'])
            : Conversation::create([
                'user_id' => $user->id,
                'workspace_id' => $data['workspace_id'],
                'title' => Str::limit($data['question'], 60),
            ]);

        // Last 10 messages = the "memory" for follow-up questions.
        $history = $conversation->messages()->latest('id')->limit(10)->get()->reverse()
            ->map(fn (Message $m) => ['role' => $m->role, 'content' => $m->content])
            ->values()->all();

        $conversation->messages()->create(['role' => 'user', 'content' => $data['question']]);

        $style = $data['style'] ?? 'concise';
        $payload = [
            'question' => $data['question'],
            'workspace_ids' => [(int) $conversation->workspace_id],
            'history' => $history,
            'style' => $style,
        ];
        $ip = $request->ip();

        return response()->stream(function () use ($ai, $payload, $conversation, $user, $style, $ip) {
            $send = function (array $event): void {
                echo 'data: '.json_encode($event)."\n\n";
                if (ob_get_level() > 0) {
                    ob_flush();
                }
                flush();
            };

            $send(['type' => 'meta', 'conversation_id' => $conversation->id]);
            $answer = '';
            $sources = [];
            $done = [];

            try {
                $response = $ai->chatStream($payload);
                if ($response->failed()) {
                    throw new \RuntimeException('AI service returned HTTP '.$response->status());
                }
                $body = $response->toPsrResponse()->getBody();
                $buffer = '';

                while (! $body->eof()) {
                    $chunk = $body->read(1024);
                    if ($chunk === '') {
                        continue;
                    }
                    $buffer .= $chunk;

                    // An SSE event ends with a blank line ("\n\n").
                    while (($pos = strpos($buffer, "\n\n")) !== false) {
                        $raw = substr($buffer, 0, $pos);
                        $buffer = substr($buffer, $pos + 2);
                        if (! str_starts_with($raw, 'data: ')) {
                            continue;
                        }
                        $event = json_decode(substr($raw, 6), true);
                        if (! is_array($event)) {
                            continue;
                        }
                        $type = $event['type'] ?? '';
                        if ($type === 'token') {
                            $answer .= $event['text'];
                        } elseif ($type === 'sources') {
                            $sources = $event['sources'];
                        } elseif ($type === 'done') {
                            $done = $event;
                        } elseif ($type === 'error') {
                            $answer = $answer ?: $event['message'];
                        }
                        $send($event);   // pass it straight on to the browser
                    }
                }
            } catch (Throwable $e) {
                report($e);
                $send(['type' => 'error', 'message' => 'Sorry, the assistant is unavailable right now.']);
                $answer = $answer ?: '(the assistant was unavailable)';
            }

            $usage = $done['usage'] ?? [];
            $message = $conversation->messages()->create([
                'role' => 'assistant',
                'content' => $answer,
                'sources' => $sources,
                'style' => $style,
                'input_tokens' => $usage['input_tokens'] ?? 0,
                'output_tokens' => $usage['output_tokens'] ?? 0,
                'cost_usd' => $usage['cost_usd'] ?? 0,
                'latency_ms' => $done['latency_ms'] ?? null,
                'answered' => $done['answered'] ?? null,
                'flags' => $done['flags'] ?? [],
                'prompt_version' => $done['prompt_version'] ?? null,
            ]);
            $conversation->touch();

            AuditLog::record($user, 'chat.ask', [
                'conversation_id' => $conversation->id,
                'message_id' => $message->id,
                'question' => Str::limit($payload['question'], 300),
                'documents' => collect($sources)->pluck('title')->unique()->values()->all(),
            ], $ip);

            $send(['type' => 'saved', 'message_id' => $message->id]);
        }, 200, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache',
            'X-Accel-Buffering' => 'no',
        ]);
    }

    public function feedback(Request $request, Message $message)
    {
        abort_unless($message->conversation->user_id === $request->user()->id, 403);
        $data = $request->validate(['value' => 'required|integer|in:1,-1']);
        $message->update(['feedback' => $data['value']]);
        AuditLog::record($request->user(), 'chat.feedback',
            ['message_id' => $message->id, 'value' => $data['value']], $request->ip());

        return $message;
    }
}