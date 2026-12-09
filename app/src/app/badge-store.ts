import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiService, Badge, Room } from './api.service';
import { DashboardStore } from './dashboard-store';

export interface BadgeFormModel {
  user_id: string;
  badge_type: string;
  valid_from: string;
  valid_until: string;
  is_active: boolean;
}

@Injectable({ providedIn: 'root' })
export class BadgeStore {
  private readonly api = inject(ApiService);
  readonly dashboard = inject(DashboardStore);

  readonly rooms = signal<Room[]>([]);
  readonly loadingRooms = signal(false);
  readonly roomsReady = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  private roomRequest = 0;

  readonly canCreate = computed(() =>
    ['superadmin', 'noc_admin', 'client'].includes(
      this.dashboard.user()?.role || ''
    )
  );

  readonly canManage = computed(() =>
    ['superadmin', 'noc_admin'].includes(
      this.dashboard.user()?.role || ''
    )
  );

  // Eén badge per badgehouder: toon alleen gebruikers zonder badge.
  readonly candidates = computed(() => {
    const assigned = new Set(
      this.dashboard.badges().map((badge) => badge.user_id)
    );

    return this.dashboard.users().filter((user) =>
      user.role === 'badgeowner' && !assigned.has(user.id)
    );
  });

  clearMessages(): void {
    this.error.set('');
    this.message.set('');
  }

  resetRooms(): void {
    this.roomRequest++;
    this.rooms.set([]);
    this.roomsReady.set(false);
    this.loadingRooms.set(false);
  }

  async loadRooms(companyId: number): Promise<void> {
    const request = ++this.roomRequest;
    this.rooms.set([]);
    this.roomsReady.set(false);
    this.loadingRooms.set(true);
    this.error.set('');

    try {
      const rooms = await this.api.request<Room[]>(
        `/badges/available-rooms?company_id=${companyId}`
      );

      // Een ouder antwoord mag een nieuwere selectie niet overschrijven.
      if (request === this.roomRequest) {
        this.rooms.set(rooms);
        this.roomsReady.set(true);
      }
    } catch (error) {
      if (request === this.roomRequest) {
        this.error.set(this.errorMessage(error));
      }
    } finally {
      if (request === this.roomRequest) {
        this.loadingRooms.set(false);
      }
    }
  }

  async save(
    values: BadgeFormModel,
    id: number | null,
    roomIds: number[]
  ): Promise<boolean> {
    const account = this.dashboard.user();

    if (!account || this.busy()) return false;
    this.clearMessages();

    if (
      (id === null && !this.canCreate()) ||
      (id !== null && !this.canManage())
    ) {
      this.error.set('Je mag deze badge niet beheren.');
      return false;
    }

    if (!this.roomsReady()) {
      this.error.set('Laad eerst de beschikbare zalen.');
      return false;
    }

    if (!values.valid_from) {
      this.error.set('Vul de begindatum in.');
      return false;
    }

    if (!['permanent', 'temporary'].includes(values.badge_type)) {
      this.error.set('Kies een geldig badgetype.');
      return false;
    }

    if (values.badge_type === 'temporary' && !values.valid_until) {
      this.error.set('Een tijdelijke badge moet een einddatum hebben.');
      return false;
    }

    if (
      values.valid_until &&
      new Date(values.valid_until).getTime() <=
        new Date(values.valid_from).getTime()
    ) {
      this.error.set('De einddatum moet na de begindatum liggen.');
      return false;
    }

    const allowed = new Set(this.rooms().map((room) => room.id));

    if (roomIds.some((roomId) => !allowed.has(roomId))) {
      this.error.set('Een geselecteerde zaal hoort niet bij dit bedrijf.');
      return false;
    }

    const body: Record<string, unknown> = {
      badge_type: values.badge_type,
      valid_from: values.valid_from,
      valid_until: values.valid_until || null,
      is_active: values.is_active,
      room_ids: roomIds
    };

    if (id === null) {
      const userId = Number(values.user_id);

      if (!this.candidates().some((user) => user.id === userId)) {
        this.error.set('Kies een badgehouder zonder badge.');
        return false;
      }

      body['user_id'] = userId;
      // De API maakt zelf een unieke badgecode.
    }

    this.busy.set(true);

    try {
      await this.api.request<Badge>(
        id === null ? '/badges' : `/badges/${id}`,
        id === null ? 'POST' : 'PATCH',
        body
      );

      if (this.dashboard.user()?.id !== account.id) return false;

      await this.dashboard.refresh();

      if (this.dashboard.user()?.id === account.id) {
        this.message.set(
          id === null ? 'Badge aangemaakt.' : 'Badge bijgewerkt.'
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

  async remove(badge: Badge): Promise<boolean> {
    const account = this.dashboard.user();

    if (!account || !this.canManage() || this.busy()) return false;

    this.clearMessages();
    this.busy.set(true);

    try {
      await this.api.request<void>(`/badges/${badge.id}`, 'DELETE');

      if (this.dashboard.user()?.id !== account.id) return false;

      await this.dashboard.refresh();

      if (this.dashboard.user()?.id === account.id) {
        this.message.set('Badge verwijderd. De gebruiker blijft bestaan.');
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