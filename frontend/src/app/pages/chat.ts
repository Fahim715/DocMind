import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { AuthService, errorMessage } from '../core/auth.service';
import { streamChat } from '../core/chat-stream';
import { ChatMessage, Conversation, Style, Workspace } from '../core/models';

@Component({
  selector: 'app-chat',
  imports: [FormsModule],
  template: `
  <div class="chat-layout">
    <aside class="history">
      <button class="btn primary full" (click)="newChat()">New chat</button>
      @for (c of conversations(); track c.id) {
        <button class="conv" [class.active]="c.id === conversationId()" (click)="openConversation(c)">{{ c.title }}</button>
      } @empty { <p class="muted">No conversations yet.</p> }
    </aside>

    <section class="chat">
      <div class="toolbar">
        <label>Workspace
          <select [(ngModel)]="workspaceId" [disabled]="!!conversationId()">
            @for (w of workspaces(); track w.id) { <option [ngValue]="w.id">{{ w.name }}</option> }
          </select>
        </label>
        <label>Answer style
          <select [(ngModel)]="style">
            <option value="concise">Concise</option>
            <option value="detailed">Detailed</option>
            <option value="simple">Simple language</option>
          </select>
        </label>
      </div>

      <div class="messages">
        @if (messages().length === 0) {
          <p class="muted">Ask anything about the documents in this workspace, for example
            "What is our leave policy for new parents?"</p>
        }
        @for (m of messages(); track $index; let i = $index) {
          <div class="msg" [class.user]="m.role === 'user'">
            <div class="bubble">{{ m.content || '…' }}</div>
            @if (m.role === 'assistant' && m.sources?.length) {
              <div class="sources">
                @for (s of m.sources ?? []; track s.n) {
                  <button class="chip" (click)="toggleSource(i + '-' + s.n)">[{{ s.n }}] {{ s.title }}, p. {{ s.page }}</button>
                  @if (openSource() === i + '-' + s.n) { <blockquote><mark>{{ s.text }}</mark></blockquote> }
                }
              </div>
            }
            @if (m.role === 'assistant' && m.id) {
              <div class="feedback">
                <button [class.on]="m.feedback === 1" (click)="feedback(i, 1)" aria-label="Helpful">👍</button>
                <button [class.on]="m.feedback === -1" (click)="feedback(i, -1)" aria-label="Not helpful">👎</button>
              </div>
            }
          </div>
        }
        @if (error()) { <p class="error">{{ error() }}</p> }
      </div>

      <form class="composer" (ngSubmit)="send()">
        <textarea name="q" [(ngModel)]="question" rows="2" placeholder="Ask a question…"
                  (keydown.enter)="$event.preventDefault(); send()"></textarea>
        <button class="btn primary" type="submit" [disabled]="busy() || !question().trim()">
          {{ busy() ? 'Thinking…' : 'Send' }}
        </button>
      </form>
    </section>
  </div>
  `,
  styles: `
    .chat-layout { display: grid; grid-template-columns: 240px 1fr; gap: 16px; height: calc(100vh - 90px); }
    .history { overflow-y: auto; display: flex; flex-direction: column; gap: 6px; }
    .conv { text-align: left; background: none; border: 1px solid var(--line); border-radius: 8px; padding: 8px; cursor: pointer; }
    .conv.active { border-color: var(--accent); }
    .chat { display: flex; flex-direction: column; min-height: 0; }
    .toolbar { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 8px; }
    .messages { flex: 1; overflow-y: auto; padding: 8px 0; }
    .msg { margin: 12px 0; max-width: 760px; }
    .msg.user { margin-left: auto; }
    .bubble { white-space: pre-wrap; background: var(--panel); border-radius: 12px; padding: 12px 14px; }
    .msg.user .bubble { background: var(--accent); color: #fff; }
    .sources { margin-top: 6px; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
    .chip { background: none; border: 1px solid var(--line); border-radius: 99px; padding: 3px 10px; cursor: pointer; font-size: 13px; }
    blockquote { margin: 4px 0 8px; font-size: 14px; }
    .feedback button { background: none; border: 0; cursor: pointer; opacity: .5; font-size: 18px; }
    .feedback button.on { opacity: 1; }
    .composer { display: flex; gap: 8px; }
    .composer textarea { flex: 1; }
    @media (max-width: 760px) { .chat-layout { grid-template-columns: 1fr; height: auto; } .history { max-height: 160px; } }
  `,
})
export class ChatPage implements OnInit {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  workspaces = signal<Workspace[]>([]);
  workspaceId = signal<number | null>(null);
  style = signal<Style>('concise');
  conversations = signal<Conversation[]>([]);
  conversationId = signal<number | null>(null);
  messages = signal<ChatMessage[]>([]);
  question = signal('');
  busy = signal(false);
  error = signal('');
  openSource = signal<string | null>(null);

  async ngOnInit() {
    try {
      const ws = await this.api.workspaces();
      this.workspaces.set(ws);
      if (ws.length) this.workspaceId.set(ws[0].id);
      this.conversations.set(await this.api.conversations());
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }

  newChat() {
    this.conversationId.set(null);
    this.messages.set([]);
  }

  async openConversation(c: Conversation) {
    const full = await this.api.conversation(c.id);
    this.conversationId.set(c.id);
    this.workspaceId.set(c.workspace_id);
    this.messages.set(full.messages);
  }

  toggleSource(key: string) {
    this.openSource.set(this.openSource() === key ? null : key);
  }

  async send() {
    const q = this.question().trim();
    const workspaceId = this.workspaceId();
    if (!q || this.busy() || !workspaceId) return;
    this.busy.set(true);
    this.error.set('');
    this.question.set('');
    this.messages.update(list => [...list, { role: 'user', content: q }, { role: 'assistant', content: '', sources: [] }]);

    // Replace the last message (the answer being written) with an updated copy.
    const updateAnswer = (change: (m: ChatMessage) => ChatMessage) =>
      this.messages.update(list => [...list.slice(0, -1), change(list[list.length - 1])]);

    try {
      await streamChat(
        { question: q, workspace_id: workspaceId, conversation_id: this.conversationId(), style: this.style() },
        this.auth.token(),
        event => {
          switch (event.type) {
            case 'meta': this.conversationId.set(event.conversation_id); break;
            case 'sources': updateAnswer(m => ({ ...m, sources: event.sources })); break;
            case 'token': updateAnswer(m => ({ ...m, content: m.content + event.text })); break;
            case 'error': updateAnswer(m => ({ ...m, content: m.content || event.message })); break;
            case 'saved': updateAnswer(m => ({ ...m, id: event.message_id })); break;
          }
        },
      );
      this.conversations.set(await this.api.conversations());
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  async feedback(index: number, value: 1 | -1) {
    const m = this.messages()[index];
    if (!m.id) return;
    await this.api.feedback(m.id, value);
    this.messages.update(list => list.map((x, i) => (i === index ? { ...x, feedback: value } : x)));
  }
}