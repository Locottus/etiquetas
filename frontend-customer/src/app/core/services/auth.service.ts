import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

type LoginPayload = {
  email: string;
  password: string;
};

type LoginResponse = {
  success: boolean;
  data: {
    token: string;
    user: {
      id: string;
      name: string;
      email: string;
      roles: string[];
    };
  };
};

const API_BASE_URL = 'http://localhost:5000/api/v1';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUserSignal = signal<string | null>(null);
  private readonly authTokenSignal = signal<string | null>(null);

  readonly currentUser = computed(() => this.currentUserSignal());
  readonly isAuthenticated = computed(() => this.currentUserSignal() !== null);

  async login(payload: LoginPayload): Promise<boolean> {
    try {
      const response = await firstValueFrom(
        this.http.post<LoginResponse>(`${API_BASE_URL}/auth/login`, payload)
      );

      this.authTokenSignal.set(response.data.token);
      this.currentUserSignal.set(response.data.user.name);
      return true;
    } catch {
      this.authTokenSignal.set(null);
      this.currentUserSignal.set(null);
      return false;
    }
  }

  logout(): void {
    this.authTokenSignal.set(null);
    this.currentUserSignal.set(null);
  }

  getToken(): string | null {
    return this.authTokenSignal();
  }
}