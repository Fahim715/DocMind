import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService, errorMessage } from '../core/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
    <div class="card narrow">
      <h1>{{ mode() === 'login' ? 'Sign in to DocMind' : 'Create your account' }}</h1>
      <form (ngSubmit)="submit()">
        @if (mode() === 'register') {
          <label>Name <input name="name" [(ngModel)]="name" required autocomplete="name"></label>
        }
        <label>Email <input name="email" type="email" [(ngModel)]="email" required autocomplete="email"></label>
        <label>Password <input name="password" type="password" [(ngModel)]="password" required minlength="8"
               autocomplete="current-password"></label>
        @if (error()) { <p class="error">{{ error() }}</p> }
        <button class="btn primary" type="submit" [disabled]="busy()">
          {{ busy() ? 'Please wait…' : mode() === 'login' ? 'Sign in' : 'Create account' }}
        </button>
      </form>
      <button class="link" type="button" (click)="mode.set(mode() === 'login' ? 'register' : 'login')">
        {{ mode() === 'login' ? 'No account yet? Register' : 'Already registered? Sign in' }}
      </button>
    </div>
  `,
})
export class LoginPage {
  private auth = inject(AuthService);
  private router = inject(Router);
  mode = signal<'login' | 'register'>('login');
  name = signal('');
  email = signal('');
  password = signal('');
  busy = signal(false);
  error = signal('');

  async submit() {
    this.busy.set(true);
    this.error.set('');
    try {
      if (this.mode() === 'login') await this.auth.login(this.email(), this.password());
      else await this.auth.register(this.name(), this.email(), this.password());
      this.router.navigate(['/chat']);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}