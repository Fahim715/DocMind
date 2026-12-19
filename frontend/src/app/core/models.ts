export type Role = 'admin' | 'member';
export type Style = 'concise' | 'detailed' | 'simple';
export type DocStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export interface User { id: number; name: string; email: string; role: Role; workspaces?: Workspace[]; }
export interface AuthResponse { token: string; user: User; }

export interface Workspace {
  id: number; name: string; description: string | null;
  documents_count?: number; users?: User[];
}

export interface DocumentItem {
  id: number; workspace_id: number; title: string; original_name: string; status: DocStatus;
  pages: number | null; chunks: number | null; error: string | null; size: number; created_at: string;
}

export interface Source { n: number; document_id: number; title: string; page: number; text: string; score: number; }

export interface ChatMessage {
  id?: number; role: 'user' | 'assistant'; content: string;
  sources?: Source[] | null; feedback?: number | null;
}

export interface Conversation { id: number; title: string; workspace_id: number; updated_at: string; messages?: ChatMessage[]; }

export type ChatEvent =
  | { type: 'meta'; conversation_id: number }
  | { type: 'sources'; sources: Source[]; rewritten_question: string }
  | { type: 'token'; text: string }
  | { type: 'done'; latency_ms: number; answered: boolean; usage: { input_tokens: number; output_tokens: number; cost_usd: number } }
  | { type: 'error'; message: string }
  | { type: 'saved'; message_id: number };

export interface Faq { question: string; answer: string; page: number; }

export interface Stats {
  perDay: { day: string; total: number }[];
  totals: { answers: number; avg_latency_ms: number | null; cost_usd: string | null; input_tokens: number | null;
            output_tokens: number | null; thumbs_up: number | null; thumbs_down: number | null; unanswered: number | null };
  topDocuments: { title: string; count: number }[];
  activeUsers: number;
  weakSpots: { id: number; question: string | null; answer: string; at: string }[];
}

export interface AuditEntry { id: number; action: string; details: Record<string, unknown> | null; ip: string | null; created_at: string; user: { id: number; name: string; email: string } | null; }
export interface Page<T> { data: T[]; current_page: number; last_page: number; }