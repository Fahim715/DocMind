<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use Illuminate\Http\Request;

class AdminController extends Controller
{
    public function stats()
    {
        $last30 = now()->subDays(30);

        $perDay = Message::where('role', 'user')
            ->where('created_at', '>=', now()->subDays(13)->startOfDay())
            ->selectRaw('DATE(created_at) as day, COUNT(*) as total')
            ->groupByRaw('DATE(created_at)')
            ->orderBy('day')
            ->get();

        $totals = Message::where('role', 'assistant')->where('created_at', '>=', $last30)
            ->selectRaw('COUNT(*) as answers')
            ->selectRaw('AVG(latency_ms) as avg_latency_ms')
            ->selectRaw('SUM(cost_usd) as cost_usd')
            ->selectRaw('SUM(input_tokens) as input_tokens, SUM(output_tokens) as output_tokens')
            ->selectRaw('SUM(CASE WHEN feedback = 1 THEN 1 ELSE 0 END) as thumbs_up')
            ->selectRaw('SUM(CASE WHEN feedback = -1 THEN 1 ELSE 0 END) as thumbs_down')
            ->selectRaw('SUM(CASE WHEN answered = false THEN 1 ELSE 0 END) as unanswered')
            ->first();

        // Most-queried documents: count each document once per answer that cited it.
        $counts = [];
        Message::where('role', 'assistant')->where('created_at', '>=', $last30)->whereNotNull('sources')
            ->select('id', 'sources')->orderBy('id')
            ->chunk(500, function ($rows) use (&$counts) {
                foreach ($rows as $row) {
                    foreach (collect($row->sources)->pluck('title')->unique() as $title) {
                        $counts[$title] = ($counts[$title] ?? 0) + 1;
                    }
                }
            });
        arsort($counts);
        $topDocuments = collect($counts)->take(10)->map(fn ($n, $t) => ['title' => $t, 'count' => $n])->values();

        $activeUsers = Conversation::whereHas('messages', fn ($q) => $q->where('role', 'user')
            ->where('created_at', '>=', now()->subDays(7)))->distinct()->count('user_id');

        // Weak spots: recent thumbs-down answers, with the question that caused them.
        $weakSpots = Message::where('role', 'assistant')->where('feedback', -1)
            ->latest()->limit(10)->get(['id', 'conversation_id', 'content', 'created_at'])
            ->map(function (Message $m) {
                $question = Message::where('conversation_id', $m->conversation_id)
                    ->where('role', 'user')->where('id', '<', $m->id)->latest('id')->value('content');

                return ['id' => $m->id, 'question' => $question, 'answer' => mb_substr($m->content, 0, 300), 'at' => $m->created_at];
            });

        return compact('perDay', 'totals', 'topDocuments', 'activeUsers', 'weakSpots');
    }

    public function auditLogs()
    {
        return AuditLog::with('user:id,name,email')->latest()->paginate(50);
    }

    public function users()
    {
        return User::with('workspaces:id,name')->orderBy('name')->get();
    }

    public function updateUser(Request $request, User $user)
    {
        $data = $request->validate(['role' => 'required|in:admin,member']);
        abort_if($user->id === $request->user()->id && $data['role'] !== 'admin', 422, 'You cannot remove your own admin role.');
        $user->role = $data['role'];
        $user->save();
        AuditLog::record($request->user(), 'user.role', ['user_id' => $user->id, 'role' => $data['role']], $request->ip());

        return $user;
    }
}