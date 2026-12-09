import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiError, ApiService, Badge, User } from './api.service';

@Injectable({ providedIn: 'root' })
export class DashboardStore {
  private readonly api = inject(ApiService);

  readonly user = signal<User | null>(null);
  readonly users = signal<User[]>([]);
  readonly badges = signal<Badge[]>([]);

  readonly restoring = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  readonly isLoggedIn = computed(() => this.user() !== null);

  readonly validBadges = computed(() =>
    this.badges().filter((badge) => badge.status === 'valid').length
  );

  async restoreSession(): Promise<void> {
    try {
      const result = await this.api.me();
      this.user.set(result.user);
      await this.loadData();
    } catch (error) {
      // Geen bestaande sessie is normaal bij het eerste bezoek.
      if (error instanceof ApiError && error.status === 401) {
        this.clearSession();
      } else {
        this.handleError(error);
      }
    } finally {
      this.restoring.set(false);
    }
  }

  async login(email: string, password: string): Promise<boolean> {
    if (this.busy()) return false;

    this.busy.set(true);
    this.error.set('');
    this.message.set('');

    try {
      const result = await this.api.login(email.trim(), password);
      this.user.set(result.user);
      await this.loadData();
      return true;
    } catch (error) {
      this.handleError(error);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async logout(): Promise<void> {
    if (this.busy()) return;

    this.busy.set(true);
    this.error.set('');
    this.message.set('');

    try {
      await this.api.logout();
      this.clearSession();
    } catch (error) {
      this.handleError(error);
    } finally {
      this.busy.set(false);
    }
  }

  async refresh(): Promise<void> {
    if (this.busy()) return;

    this.busy.set(true);
    this.error.set('');
    this.message.set('');

    try {
      const result = await this.api.me();
      this.user.set(result.user);
      await this.loadData();
    } catch (error) {
      this.handleError(error);
    } finally {
      this.busy.set(false);
    }
  }

  async saveProfile(profile: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
  }): Promise<boolean> {
    const current = this.user();
    if (!current || this.busy()) return false;

    this.busy.set(true);
    this.error.set('');
    this.message.set('');

    try {
      // Alleen persoonsgegevens; nooit rol, bedrijf of accountstatus.
      const updated = await this.api.request<User>(
        `/users/${current.id}`,
        'PATCH',
        {
          first_name: profile.first_name.trim(),
          last_name: profile.last_name.trim(),
          email: profile.email.trim(),
          phone: profile.phone.trim() || null
        }
      );

      this.user.set(updated);
      await this.loadData();
      this.message.set('Je gegevens zijn opgeslagen.');
      return true;
    } catch (error) {
      this.handleError(error);
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private async loadData(): Promise<void> {
    this.users.set([]);
    this.badges.set([]);

    const [users, badges] = await Promise.all([
      this.api.users(),
      this.api.badges()
    ]);

    this.users.set(users);
    this.badges.set(badges);
  }

  private clearSession(): void {
    this.user.set(null);
    this.users.set([]);
    this.badges.set([]);
  }

  private handleError(error: unknown): void {
    if (error instanceof ApiError && error.status === 401) {
      this.clearSession();
    }

    this.error.set(
      error instanceof Error ? error.message : 'Er ging iets mis.'
    );
  }
}