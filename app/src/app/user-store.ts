import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService, Role, User } from './api.service';
import { DashboardStore } from './dashboard-store';

interface Company {
  id: number;
  name: string;
}

export interface NewUser {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  password: string;
  role: string;
  company_id: string;
  is_active: boolean;
}

@Injectable({ providedIn: 'root' })
export class UserStore {
  private readonly api = inject(ApiService);
  readonly dashboard = inject(DashboardStore);

  readonly companies = signal<Company[]>([]);
  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  readonly canCreate = computed(() => {
    const role = this.dashboard.user()?.role;
    return role === 'superadmin' ||
      role === 'noc_admin' ||
      role === 'client';
  });

  readonly canManage = computed(() => {
    const role = this.dashboard.user()?.role;
    return role === 'superadmin' || role === 'noc_admin';
  });

  readonly editableUsers = computed(() =>
    this.dashboard.users().filter((user) => this.canEdit(user))
  );

  readonly roles = computed<Role[]>(() => {
    switch (this.dashboard.user()?.role) {
      case 'superadmin':
        return ['badgeowner', 'client', 'security', 'noc_admin', 'superadmin'];
      case 'noc_admin':
        return ['badgeowner', 'client'];
      case 'client':
        return ['badgeowner'];
      default:
        return [];
    }
  });

  canEdit(user: User): boolean {
    const actor = this.dashboard.user();

    if (actor?.role === 'superadmin') return true;

    return actor?.role === 'noc_admin' &&
      ['client', 'badgeowner'].includes(user.role);
  }

  canDelete(user: User): boolean {
    return this.canEdit(user) &&
      user.id !== this.dashboard.user()?.id;
  }

  async loadCompanies(): Promise<void> {
    this.companies.set([]);

    const account = this.dashboard.user();

    if (!account || !this.canManage()) return;

    this.loading.set(true);

    try {
      const companies = await this.api.request<Company[]>('/companies');

      if (this.dashboard.user()?.id === account.id) {
        this.companies.set(companies);
      }
    } catch (error) {
      if (this.dashboard.user()?.id === account.id) {
        this.error.set(this.errorMessage(error));
      }
    } finally {
      this.loading.set(false);
    }
  }

  clearMessages(): void {
    this.error.set('');
    this.message.set('');
  }

  async save(values: NewUser, id: number | null): Promise<boolean> {
    const account = this.dashboard.user();

    if (!account || this.busy()) return false;

    this.clearMessages();

    const creating = id === null;
    const target = this.dashboard.users().find((user) => user.id === id);

    if (creating) {
      if (
        !this.canCreate() ||
        !this.roles().includes(values.role as Role)
      ) {
        this.error.set('Je mag deze gebruiker niet aanmaken.');
        return false;
      }
    } else if (!target || !this.canEdit(target)) {
      this.error.set('Je mag deze gebruiker niet wijzigen.');
      return false;
    }

    // Bij wijzigen betekent een leeg wachtwoord: behoud het bestaande.
    if (creating || values.password !== '') {
      if (
        values.password.length < 8 ||
        new TextEncoder().encode(values.password).length > 72
      ) {
        this.error.set(
          'Het wachtwoord moet minimaal 8 tekens en maximaal 72 bytes bevatten.'
        );
        return false;
      }
    }

    const body: Record<string, unknown> = {
      first_name: values.first_name.trim(),
      last_name: values.last_name.trim(),
      email: values.email.trim(),
      phone: values.phone.trim() || null
    };

    if (creating) {
      let companyId: number | null = null;

      if (account.role === 'client') {
        companyId = account.company_id;
      } else if (['client', 'badgeowner'].includes(values.role)) {
        companyId = Number(values.company_id);

        if (!Number.isSafeInteger(companyId) || companyId < 1) {
          this.error.set('Kies een bedrijf.');
          return false;
        }
      }

      body['role'] = values.role;
      body['company_id'] = companyId;
      body['password'] = values.password;
    } else {
      // Rol en bedrijf worden niet via een profielwijziging aangepast.
      if (values.password !== '') {
        body['password'] = values.password;
      }

      // Je eigen account kun je niet deactiveren.
      if (id !== account.id) {
        body['is_active'] = values.is_active;
      }
    }

    this.busy.set(true);

    try {
      const user = await this.api.request<User>(
        creating ? '/users' : `/users/${id}`,
        creating ? 'POST' : 'PATCH',
        body
      );

      if (this.dashboard.user()?.id !== account.id) return false;

      // Ook badgestatussen kunnen veranderen door accountdeactivatie.
      await this.dashboard.refresh();

      if (this.dashboard.user()?.id === account.id) {
        this.message.set(
          `${user.first_name} ${user.last_name} is ${
            creating ? 'aangemaakt' : 'bijgewerkt'
          }.`
        );
      }

      return true;
    } catch (error) {
      if (this.dashboard.user()?.id === account.id) {
        this.error.set(this.errorMessage(error));
      }

      return false;
    } finally {
      this.busy.set(false);
    }
  }

  async remove(user: User): Promise<boolean> {
    const account = this.dashboard.user();

    if (!account || this.busy() || !this.canDelete(user)) return false;

    this.clearMessages();
    this.busy.set(true);

    try {
      await this.api.request<void>(`/users/${user.id}`, 'DELETE');

      if (this.dashboard.user()?.id !== account.id) return false;

      // De database verwijdert ook de bijbehorende badge en zaalrechten.
      await this.dashboard.refresh();

      if (this.dashboard.user()?.id === account.id) {
        this.message.set(
          `${user.first_name} ${user.last_name} is verwijderd.`
        );
      }

      return true;
    } catch (error) {
      if (this.dashboard.user()?.id === account.id) {
        this.error.set(this.errorMessage(error));
      }

      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Er ging iets mis.';
  }
}