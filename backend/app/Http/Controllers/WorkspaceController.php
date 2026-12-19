<?php

namespace App\Http\Controllers;

use App\Models\AuditLog;
use App\Models\User;
use App\Models\Workspace;
use Illuminate\Http\Request;

class WorkspaceController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $query = $user->isAdmin() ? Workspace::query() : $user->workspaces();

        return $query->withCount('documents')->with('users:id,name,email')->orderBy('name')->get();
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'name' => 'required|string|max:100|unique:workspaces',
            'description' => 'nullable|string|max:255',
        ]);
        $workspace = Workspace::create($data);
        AuditLog::record($request->user(), 'workspace.create', ['workspace_id' => $workspace->id], $request->ip());

        return response()->json($workspace, 201);
    }

    public function addMember(Request $request, Workspace $workspace)
    {
        $data = $request->validate(['email' => 'required|email|exists:users,email']);
        $member = User::where('email', $data['email'])->firstOrFail();
        $workspace->users()->syncWithoutDetaching([$member->id]);
        AuditLog::record($request->user(), 'workspace.add_member',
            ['workspace_id' => $workspace->id, 'user_id' => $member->id], $request->ip());

        return $workspace->load('users:id,name,email');
    }

    public function removeMember(Request $request, Workspace $workspace, User $user)
    {
        $workspace->users()->detach($user->id);
        AuditLog::record($request->user(), 'workspace.remove_member',
            ['workspace_id' => $workspace->id, 'user_id' => $user->id], $request->ip());

        return $workspace->load('users:id,name,email');
    }
}