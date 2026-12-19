import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AuditEntry, ChatMessage, Conversation, DocumentItem, Faq, Page, Stats, Style, User, Workspace,
} from './models';

/** Every normal (non-streaming) call to Laravel, as async functions. */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private get<T>(url: string) { return firstValueFrom(this.http.get<T>(url)); }
  private post<T>(url: string, body: unknown) { return firstValueFrom(this.http.post<T>(url, body)); }

  workspaces() { return this.get<Workspace[]>('/api/workspaces'); }
  createWorkspace(name: string, description: string) { return this.post<Workspace>('/api/workspaces', { name, description }); }
  addMember(workspaceId: number, email: string) { return this.post<Workspace>(`/api/workspaces/${workspaceId}/members`, { email }); }
  removeMember(workspaceId: number, userId: number) {
    return firstValueFrom(this.http.delete<Workspace>(`/api/workspaces/${workspaceId}/members/${userId}`));
  }

  documents(workspaceId: number) { return this.get<DocumentItem[]>(`/api/workspaces/${workspaceId}/documents`); }
  upload(workspaceId: number, file: File, title: string) {
    const form = new FormData();
    form.append('file', file);
    if (title) form.append('title', title);
    return this.post<DocumentItem>(`/api/workspaces/${workspaceId}/documents`, form);
  }
  reindex(id: number) { return this.post<DocumentItem>(`/api/documents/${id}/reindex`, {}); }
  deleteDocument(id: number) { return firstValueFrom(this.http.delete(`/api/documents/${id}`)); }

  summarize(id: number, style: Style) { return this.post<{ title: string; summary: string }>(`/api/documents/${id}/summarize`, { style }); }
  faq(id: number, count = 8) { return this.post<{ title: string; faqs: Faq[] }>(`/api/documents/${id}/faq`, { count }); }
  compare(a: number, b: number) {
    return this.post<{ title_a: string; title_b: string; comparison: string }>('/api/documents/compare', { document_a: a, document_b: b });
  }

  conversations() { return this.get<Conversation[]>('/api/conversations'); }
  conversation(id: number) { return this.get<Conversation & { messages: ChatMessage[] }>(`/api/conversations/${id}`); }
  feedback(messageId: number, value: 1 | -1) { return this.post(`/api/messages/${messageId}/feedback`, { value }); }

  stats() { return this.get<Stats>('/api/admin/stats'); }
  auditLogs(page = 1) { return this.get<Page<AuditEntry>>(`/api/admin/audit-logs?page=${page}`); }
  users() { return this.get<User[]>('/api/admin/users'); }
  setRole(userId: number, role: 'admin' | 'member') {
    return firstValueFrom(this.http.patch<User>(`/api/admin/users/${userId}`, { role }));
  }
}