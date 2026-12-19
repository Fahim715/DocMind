import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/guards';
import { AdminPage } from './pages/admin';
import { ChatPage } from './pages/chat';
import { DocumentsPage } from './pages/documents';
import { LoginPage } from './pages/login';

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: 'chat', component: ChatPage, canActivate: [authGuard] },
  { path: 'documents', component: DocumentsPage, canActivate: [authGuard] },
  { path: 'admin', component: AdminPage, canActivate: [authGuard, adminGuard] },
  { path: '', pathMatch: 'full', redirectTo: 'chat' },
  { path: '**', redirectTo: 'chat' },
];