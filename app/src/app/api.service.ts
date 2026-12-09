import { Injectable } from '@angular/core';

export type Role =
  | 'superadmin'
  | 'noc_admin'
  | 'security'
  | 'client'
  | 'badgeowner';

export interface User {
  id: number;
  company_id: number | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  role: Role;
  company_name?: string | null;
  is_active?: number | boolean;
}

export interface Room {
  id: number;
  name: string;
  datacenter_id: number;
  datacenter_name: string;
}

export interface Badge {
  id: number;
  user_id: number;
  company_id: number;
  code: string;
  badge_type: 'permanent' | 'temporary';
  valid_from: string;
  valid_until: string | null;
  is_active: number | boolean;
  owner_name: string;
  company_name: string;
  status: string;
  rooms: Room[];
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
  }
}

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  private readonly baseUrl = 'http://localhost:3000/api';

  // De browser beheert de HttpOnly-cookie.
  // We slaan geen token op in localStorage.
  async request<T>(
    path: string,
    method = 'GET',
    body?: unknown
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json'
    };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      headers['X-CSRF-Protection'] = '1';
    }

    let response: Response;

    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers,
        credentials: 'include',
        body: body === undefined ? undefined : JSON.stringify(body)
      });
    } catch {
      throw new ApiError(
        0,
        'De API is niet bereikbaar. Controleer of de server op poort 3000 draait.'
      );
    }

    if (!response.ok) {
      const error = await response.json().catch(() => null);

      throw new ApiError(
        response.status,
        error?.message || `Aanvraag mislukt (${response.status}).`
      );
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return response.json() as Promise<T>;
  }

  login(email: string, password: string) {
    return this.request<{ message: string; user: User }>(
      '/auth/login',
      'POST',
      { email, password }
    );
  }

  me() {
    return this.request<{ user: User }>('/auth/me');
  }

  logout() {
    return this.request<void>('/auth/logout', 'POST');
  }

  users() {
    return this.request<User[]>('/users');
  }

  badges() {
    return this.request<Badge[]>('/badges');
  }
}