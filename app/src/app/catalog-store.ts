import { Injectable, inject, signal } from '@angular/core';
import { ApiService } from './api.service';

export type CatalogKind = 'companies' | 'datacenters' | 'rooms';

export interface CatalogItem {
  id: number;
  name: string;
  address?: string;
  datacenter_id?: number;
  datacenter_name?: string;
}

export interface CatalogFormModel {
  name: string;
  address: string;
  datacenter_id: string;
}

@Injectable({ providedIn: 'root' })
export class CatalogStore {
  private readonly api = inject(ApiService);

  readonly companies = signal<CatalogItem[]>([]);
  readonly datacenters = signal<CatalogItem[]>([]);
  readonly rooms = signal<CatalogItem[]>([]);

  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly message = signal('');

  readonly assignedRoomIds = signal<number[]>([]);
  readonly allocationLoading = signal(false);
  readonly allocationReady = signal(false);

  private allocationRequest = 0;

  clearMessages(): void {
    this.error.set('');
    this.message.set('');
  }

  async load(): Promise<void> {
    this.loading.set(true);

    try {
      await this.fetchLists();
    } catch (error) {
      this.error.set(this.errorMessage(error));
    } finally {
      this.loading.set(false);
    }
  }

  private async fetchLists(): Promise<void> {
    const [companies, datacenters, rooms] = await Promise.all([
      this.api.request<CatalogItem[]>('/companies'),
      this.api.request<CatalogItem[]>('/datacenters'),
      this.api.request<CatalogItem[]>('/rooms')
    ]);

    this.companies.set(companies);
    this.datacenters.set(datacenters);
    this.rooms.set(rooms);
  }

  async save(
    kind: CatalogKind,
    id: number | null,
    values: CatalogFormModel
  ): Promise<boolean> {
    if (this.busy()) return false;
    this.clearMessages();

    const name = values.name.trim();
    const maxName = kind === 'rooms' ? 100 : 150;

    if (!name || name.length > maxName) {
      this.error.set(`De naam moet 1 tot ${maxName} tekens bevatten.`);
      return false;
    }

    const body: Record<string, unknown> = { name };

    if (kind === 'datacenters') {
      const address = values.address.trim();

      if (!address || address.length > 255) {
        this.error.set('Vul een adres van maximaal 255 tekens in.');
        return false;
      }

      body['address'] = address;
    }

    if (kind === 'rooms') {
      const datacenterId = Number(values.datacenter_id);

      if (!this.datacenters().some((item) => item.id === datacenterId)) {
        this.error.set('Kies een datacenter.');
        return false;
      }

      body['datacenter_id'] = datacenterId;
    }

    this.busy.set(true);

    try {
      await this.api.request<CatalogItem>(
        id === null ? `/${kind}` : `/${kind}/${id}`,
        id === null ? 'POST' : 'PATCH',
        body
      );

      this.message.set(id === null ? 'Item aangemaakt.' : 'Item bijgewerkt.');
    } catch (error) {
      this.error.set(this.errorMessage(error));
      return false;
    } finally {
      this.busy.set(false);
    }

    // De schrijfactie is geslaagd, ook als opnieuw laden zou mislukken.
    await this.load();
    return true;
  }

  async remove(kind: CatalogKind, id: number): Promise<boolean> {
    if (this.busy()) return false;
    this.clearMessages();
    this.busy.set(true);

    try {
      await this.api.request<void>(`/${kind}/${id}`, 'DELETE');
      this.message.set('Item verwijderd.');
    } catch (error) {
      this.error.set(this.errorMessage(error));
      return false;
    } finally {
      this.busy.set(false);
    }

    await this.load();
    return true;
  }

  resetAllocation(): void {
    this.allocationRequest++;
    this.assignedRoomIds.set([]);
    this.allocationReady.set(false);
    this.allocationLoading.set(false);
  }

  async loadAllocation(companyId: number): Promise<void> {
    const request = ++this.allocationRequest;
    this.assignedRoomIds.set([]);
    this.allocationReady.set(false);
    this.allocationLoading.set(true);
    this.clearMessages();

    try {
      const rooms = await this.api.request<CatalogItem[]>(
        `/companies/${companyId}/rooms`
      );

      if (request === this.allocationRequest) {
        this.assignedRoomIds.set(rooms.map((room) => room.id));
        this.allocationReady.set(true);
      }
    } catch (error) {
      if (request === this.allocationRequest) {
        this.error.set(this.errorMessage(error));
      }
    } finally {
      if (request === this.allocationRequest) {
        this.allocationLoading.set(false);
      }
    }
  }

  async saveAllocation(companyId: number, roomIds: number[]): Promise<boolean> {
    if (this.busy() || !this.allocationReady()) return false;

    this.clearMessages();
    this.busy.set(true);

    try {
      const rooms = await this.api.request<CatalogItem[]>(
        `/companies/${companyId}/rooms`,
        'PUT',
        { room_ids: roomIds }
      );

      this.assignedRoomIds.set(rooms.map((room) => room.id));
      this.message.set('Bedrijfszalen opgeslagen.');
      return true;
    } catch (error) {
      this.error.set(this.errorMessage(error));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'Er ging iets mis.';
  }
}