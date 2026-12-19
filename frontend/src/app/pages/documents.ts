import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { AuthService, errorMessage } from '../core/auth.service';
import { DocumentItem, Faq, Style, Workspace } from '../core/models';

interface ToolResult { heading: string; body?: string; faqs?: Faq[]; }

@Component({
  selector: 'app-documents',
  imports: [FormsModule],
  template: `
  <div class="toolbar">
    <label>Workspace
      <select [ngModel]="workspaceId()" (ngModelChange)="selectWorkspace($event)">
        @for (w of workspaces(); track w.id) { <option [ngValue]="w.id">{{ w.name }}</option> }
      </select>
    </label>
    <label>Style for summaries
      <select [(ngModel)]="style">
        <option value="concise">Concise</option><option value="detailed">Detailed</option><option value="simple">Simple</option>
      </select>
    </label>
  </div>

  @if (isAdmin()) {
    <form class="card upload" (ngSubmit)="upload()">
      <h2>Upload a document</h2>
      <input type="file" accept=".pdf,.docx,.txt" (change)="onFile($event)">
      <input name="title" [(ngModel)]="title" placeholder="Title (optional)">
      <button class="btn primary" [disabled]="!file() || busy()">{{ busy() ? 'Uploading…' : 'Upload' }}</button>
    </form>
  }
  @if (error()) { <p class="error">{{ error() }}</p> }

  <table class="table">
    <thead><tr><th>Title</th><th>Status</th><th>Pages</th><th>Chunks</th><th>Actions</th></tr></thead>
    <tbody>
      @for (d of docs(); track d.id) {
        <tr>
          <td>{{ d.title }}</td>
          <td><span class="badge" [attr.data-status]="d.status">{{ d.status }}</span>
              @if (d.error) { <div class="error small">{{ d.error }}</div> }</td>
          <td>{{ d.pages ?? '–' }}</td>
          <td>{{ d.chunks ?? '–' }}</td>
          <td class="actions">
            <button class="btn" [disabled]="d.status !== 'ready'" (click)="summarize(d)">Summarize</button>
            <button class="btn" [disabled]="d.status !== 'ready'" (click)="faq(d)">FAQ</button>
            @if (isAdmin()) {
              <button class="btn" (click)="reindex(d)">Re-index</button>
              <button class="btn danger" (click)="remove(d)">Delete</button>
            }
          </td>
        </tr>
      } @empty { <tr><td colspan="5" class="muted">No documents in this workspace yet.</td></tr> }
    </tbody>
  </table>

  <div class="card">
    <h2>Compare two documents</h2>
    <div class="toolbar">
      <select [(ngModel)]="compareA"><option [ngValue]="null">Document A…</option>
        @for (d of readyDocs(); track d.id) { <option [ngValue]="d.id">{{ d.title }}</option> }</select>
      <select [(ngModel)]="compareB"><option [ngValue]="null">Document B…</option>
        @for (d of readyDocs(); track d.id) { <option [ngValue]="d.id">{{ d.title }}</option> }</select>
      <button class="btn" [disabled]="!compareA() || !compareB() || compareA() === compareB() || working()" (click)="compare()">Compare</button>
    </div>
  </div>

  @if (working()) { <p class="muted">The assistant is reading the document… (a minute or more on a CPU)</p> }
  @if (result(); as r) {
    <div class="card result">
      <h2>{{ r.heading }}</h2>
      @if (r.body) { <div class="pre">{{ r.body }}</div> }
      @if (r.faqs) {
        @for (f of r.faqs; track $index) { <h3>{{ f.question }}</h3><p>{{ f.answer }} <span class="muted">(p. {{ f.page }})</span></p> }
      }
    </div>
  }
  `,
  styles: `
    .upload { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .upload h2 { width: 100%; margin: 0 0 4px; }
    .actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .pre { white-space: pre-wrap; }
    .small { font-size: 13px; }
  `,
})
export class DocumentsPage implements OnInit, OnDestroy {
  private api = inject(ApiService);
  readonly isAdmin = inject(AuthService).isAdmin;

  workspaces = signal<Workspace[]>([]);
  workspaceId = signal<number | null>(null);
  docs = signal<DocumentItem[]>([]);
  readyDocs = computed(() => this.docs().filter(d => d.status === 'ready'));
  file = signal<File | null>(null);
  title = signal('');
  style = signal<Style>('concise');
  compareA = signal<number | null>(null);
  compareB = signal<number | null>(null);
  busy = signal(false);
  working = signal(false);
  error = signal('');
  result = signal<ToolResult | null>(null);
  private timer?: ReturnType<typeof setInterval>;

  async ngOnInit() {
    const ws = await this.api.workspaces();
    this.workspaces.set(ws);
    if (ws.length) await this.selectWorkspace(ws[0].id);
    // While anything is still being processed, refresh the list every 4 seconds.
    this.timer = setInterval(() => {
      if (this.docs().some(d => d.status === 'uploaded' || d.status === 'processing')) this.load();
    }, 4000);
  }

  ngOnDestroy() { clearInterval(this.timer); }

  async selectWorkspace(id: number) {
    this.workspaceId.set(id);
    this.result.set(null);
    await this.load();
  }

  async load() {
    const id = this.workspaceId();
    if (id) this.docs.set(await this.api.documents(id));
  }

  onFile(event: Event) {
    this.file.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  async upload() {
    const file = this.file(), id = this.workspaceId();
    if (!file || !id) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.upload(id, file, this.title());
      this.title.set('');
      await this.load();
    } catch (e) { this.error.set(errorMessage(e)); }
    finally { this.busy.set(false); }
  }

  async reindex(d: DocumentItem) { await this.api.reindex(d.id); await this.load(); }

  async remove(d: DocumentItem) {
    if (!confirm(`Delete "${d.title}"? This cannot be undone.`)) return;
    await this.api.deleteDocument(d.id);
    await this.load();
  }

  private async run(task: () => Promise<ToolResult>) {
    this.working.set(true);
    this.error.set('');
    this.result.set(null);
    try { this.result.set(await task()); }
    catch (e) { this.error.set(errorMessage(e)); }
    finally { this.working.set(false); }
  }

  summarize(d: DocumentItem) {
    return this.run(async () => {
      const r = await this.api.summarize(d.id, this.style());
      return { heading: `Summary: ${r.title}`, body: r.summary };
    });
  }

  faq(d: DocumentItem) {
    return this.run(async () => {
      const r = await this.api.faq(d.id);
      return { heading: `FAQ: ${r.title}`, faqs: r.faqs };
    });
  }

  compare() {
    return this.run(async () => {
      const r = await this.api.compare(this.compareA()!, this.compareB()!);
      return { heading: `${r.title_a} vs ${r.title_b}`, body: r.comparison };
    });
  }
}