import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthResponse, User } from './models';

const TOKEN_KEY = 'docmind_token';
const USER_KEY = 'docmind_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);

  readonly token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  readonly user = signal<User | null>(JSON.parse(localStorage.getItem(USER_KEY) ?? 'null'));
  readonly isLoggedIn = computed(() => !!this.token());
  readonly isAdmin = computed(() => this.user()?.role === 'admin');

  async login(email: string, password: string): Promise<void> {
    this.save(await firstValueFrom(this.http.post<AuthResponse>('/api/login', { email, password })));
  }

  async register(name: string, email: string, password: string): Promise<void> {
    this.save(await firstValueFrom(this.http.post<AuthResponse>('/api/register', {
      name, email, password, password_confirmation: password,
    })));
  }

  logout(): void {
    this.http.post('/api/logout', {}).subscribe({ error: () => {} });
    this.clear();
  }

  clear(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.token.set(null);
    this.user.set(null);
    this.router.navigate(['/login']);
  }

  private save(res: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this.token.set(res.token);
    this.user.set(res.user);
  }
}

/** Turn any error into a sentence we can show the user. */
export function errorMessage(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as { message?: string; errors?: Record<string, string[]> } | null;
    const first = body?.errors ? Object.values(body.errors)[0]?.[0] : undefined;
    return first ?? body?.message ?? `Request failed (${err.status})`;
  }
  return err instanceof Error ? err.message : String(err);
}