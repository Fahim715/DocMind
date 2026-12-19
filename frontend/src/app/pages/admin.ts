import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, JsonPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../core/api.service';
import { errorMessage } from '../core/auth.service';
import { AuditEntry, Stats, User, Workspace } from '../core/models';

@Component({
  selector: 'app-admin',
  imports: [FormsModule, DatePipe, DecimalPipe, JsonPipe],
  template: `
  @if (error()) { <p class="error">{{ error() }}</p> }
  @if (stats(); as s) {
    <div class="kpis">
      <div class="card"><b>{{ s.totals.answers }}</b>answers (30 days)</div>
      <div class="card"><b>{{ s.activeUsers }}</b>active users (7 days)</div>
      <div class="card"><b>{{ (s.totals.avg_latency_ms ?? 0) / 1000 | number:'1.1-1' }} s</b>average response time</div>
      <div class="card"><b>\${{ (s.totals.cost_usd ?? 0) | number:'1.2-2' }}</b>LLM cost, 30 days ($0 with local models)</div>
      <div class="card"><b>{{ s.totals.thumbs_up ?? 0 }} / {{ s.totals.thumbs_down ?? 0 }}</b>thumbs up / down</div>
      <div class="card"><b>{{ s.totals.unanswered ?? 0 }}</b>"I don't know" answers</div>
    </div>

    <div class="grid">
      <div class="card">
        <h2>Questions per day</h2>
        @for (d of s.perDay; track d.day) {
          <div class="bar-row"><span>{{ d.day | date:'MMM d' }}</span>
            <div class="bar"><i [style.width.%]="100 * d.total / maxDay()"></i></div><span>{{ d.total }}</span></div>
        } @empty { <p class="muted">No questions yet.</p> }
      </div>
      <div class="card">
        <h2>Most-queried documents</h2>
        @for (d of s.topDocuments; track d.title) { <div class="row"><span>{{ d.title }}</span><b>{{ d.count }}</b></div> }
        @empty { <p class="muted">No data yet.</p> }
      </div>
    </div>

    <div class="card">
      <h2>Weak spots (recent thumbs-down)</h2>
      @for (w of s.weakSpots; track w.id) {
        <p><b>Q:</b> {{ w.question }}<br><span class="muted">A: {{ w.answer }}</span></p>
      } @empty { <p class="muted">No negative feedback. Nice.</p> }
    </div>
  }

  <div class="card">
    <h2>Workspaces</h2>
    <form class="toolbar" (ngSubmit)="createWorkspace()">
      <input name="wsName" [(ngModel)]="wsName" placeholder="New workspace name">
      <input name="wsDesc" [(ngModel)]="wsDesc" placeholder="Description">
      <button class="btn" [disabled]="!wsName().trim()">Create</button>
    </form>
    @for (w of workspaces(); track w.id) {
      <div class="ws">
        <b>{{ w.name }}</b> <span class="muted">{{ w.documents_count }} documents</span>
        <div class="members">
          @for (u of w.users ?? []; track u.id) {
            <span class="chip">{{ u.name }} <button (click)="removeMember(w, u)" aria-label="Remove">×</button></span>
          }
        </div>
        <form class="toolbar" (ngSubmit)="addMember(w)">
          <input [name]="'m' + w.id" [(ngModel)]="memberEmail" placeholder="user@company.com">
          <button class="btn">Add member</button>
        </form>
      </div>
    }
  </div>

  <div class="card">
    <h2>Users</h2>
    <table class="table"><thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead><tbody>
      @for (u of users(); track u.id) {
        <tr><td>{{ u.name }}</td><td>{{ u.email }}</td>
          <td><select [ngModel]="u.role" (ngModelChange)="setRole(u, $event)">
            <option value="member">member</option><option value="admin">admin</option></select></td></tr>
      }
    </tbody></table>
  </div>

  <div class="card">
    <h2>Audit log</h2>
    <table class="table"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead><tbody>
      @for (a of audit(); track a.id) {
        <tr><td>{{ a.created_at | date:'short' }}</td><td>{{ a.user?.email ?? 'system' }}</td>
            <td>{{ a.action }}</td><td class="small">{{ a.details | json }}</td></tr>
      }
    </tbody></table>
    <div class="toolbar">
      <button class="btn" [disabled]="auditPage() <= 1" (click)="loadAudit(auditPage() - 1)">Newer</button>
      <button class="btn" [disabled]="auditPage() >= auditLast()" (click)="loadAudit(auditPage() + 1)">Older</button>
    </div>
  </div>
  `,
  styles: `
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 12px; }
    .kpis b { display: block; font-size: 26px; font-weight: 600; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
    .bar-row { display: grid; grid-template-columns: 60px 1fr 40px; gap: 8px; align-items: center; font-size: 14px; }
    .bar { background: var(--line); height: 10px; border-radius: 5px; overflow: hidden; }
    .bar i { display: block; height: 100%; background: var(--accent); }
    .row { display: flex; justify-content: space-between; padding: 4px 0; border-bottom: 1px solid var(--line); }
    .ws { border-top: 1px solid var(--line); padding: 10px 0; }
    .members { margin: 6px 0; display: flex; gap: 6px; flex-wrap: wrap; }
    .chip button { background: none; border: 0; cursor: pointer; }
    .small { font-size: 12px; max-width: 360px; overflow-wrap: anywhere; }
  `,
})
export class AdminPage implements OnInit {
  private api = inject(ApiService);
  stats = signal<Stats | null>(null);
  maxDay = computed(() => Math.max(1, ...(this.stats()?.perDay.map(d => d.total) ?? [1])));
  workspaces = signal<Workspace[]>([]);
  users = signal<User[]>([]);
  audit = signal<AuditEntry[]>([]);
  auditPage = signal(1);
  auditLast = signal(1);
  wsName = signal('');
  wsDesc = signal('');
  memberEmail = signal('');
  error = signal('');

  async ngOnInit() {
    try {
      const [stats, workspaces, users] = await Promise.all([this.api.stats(), this.api.workspaces(), this.api.users()]);
      this.stats.set(stats);
      this.workspaces.set(workspaces);
      this.users.set(users);
      await this.loadAudit(1);
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  async loadAudit(page: number) {
    const res = await this.api.auditLogs(page);
    this.audit.set(res.data);
    this.auditPage.set(res.current_page);
    this.auditLast.set(res.last_page);
  }

  async createWorkspace() {
    try {
      await this.api.createWorkspace(this.wsName().trim(), this.wsDesc());
      this.wsName.set(''); this.wsDesc.set('');
      this.workspaces.set(await this.api.workspaces());
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  async addMember(w: Workspace) {
    try {
      await this.api.addMember(w.id, this.memberEmail().trim());
      this.memberEmail.set('');
      this.workspaces.set(await this.api.workspaces());
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  async removeMember(w: Workspace, u: User) {
    await this.api.removeMember(w.id, u.id);
    this.workspaces.set(await this.api.workspaces());
  }

  async setRole(u: User, role: 'admin' | 'member') {
    try { await this.api.setRole(u.id, role); this.users.set(await this.api.users()); }
    catch (e) { this.error.set(errorMessage(e)); }
  }
}