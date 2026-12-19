<?php

use App\Http\Controllers\AdminController;
use App\Http\Controllers\AiToolsController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\DocumentController;
use App\Http\Controllers\WorkspaceController;
use Illuminate\Support\Facades\Route;

Route::middleware('throttle:10,1')->group(function () {        // max 10 attempts per minute
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);
});

Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/logout', [AuthController::class, 'logout']);

    Route::get('/workspaces', [WorkspaceController::class, 'index']);
    Route::get('/workspaces/{workspace}/documents', [DocumentController::class, 'index']);

    Route::get('/conversations', [ChatController::class, 'conversations']);
    Route::get('/conversations/{conversation}', [ChatController::class, 'show']);
    Route::post('/chat', [ChatController::class, 'ask'])->middleware('throttle:30,1');
    Route::post('/messages/{message}/feedback', [ChatController::class, 'feedback']);

    Route::post('/documents/compare', [AiToolsController::class, 'compare']);
    Route::post('/documents/{document}/summarize', [AiToolsController::class, 'summarize']);
    Route::post('/documents/{document}/faq', [AiToolsController::class, 'faq']);

    Route::middleware('admin')->group(function () {
        Route::post('/workspaces', [WorkspaceController::class, 'store']);
        Route::post('/workspaces/{workspace}/members', [WorkspaceController::class, 'addMember']);
        Route::delete('/workspaces/{workspace}/members/{user}', [WorkspaceController::class, 'removeMember']);

        Route::post('/workspaces/{workspace}/documents', [DocumentController::class, 'store']);
        Route::post('/documents/{document}/reindex', [DocumentController::class, 'reindex']);
        Route::delete('/documents/{document}', [DocumentController::class, 'destroy']);

        Route::get('/admin/stats', [AdminController::class, 'stats']);
        Route::get('/admin/audit-logs', [AdminController::class, 'auditLogs']);
        Route::get('/admin/users', [AdminController::class, 'users']);
        Route::patch('/admin/users/{user}', [AdminController::class, 'updateUser']);
    });
});