import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (auth.isLoggedIn()) {
      <header class="topbar">
        <b class="logo">DocMind</b>
        <nav>
          <a routerLink="/chat" routerLinkActive="active">Chat</a>
          <a routerLink="/documents" routerLinkActive="active">Documents</a>
          @if (auth.isAdmin()) { <a routerLink="/admin" routerLinkActive="active">Admin</a> }
        </nav>
        <span class="who">{{ auth.user()?.name }}</span>
        <button class="btn" (click)="auth.logout()">Sign out</button>
      </header>
    }
    <main class="page"><router-outlet /></main>
  `,
})
export class App {
  auth = inject(AuthService);
}