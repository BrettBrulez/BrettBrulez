import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FormField,
  form,
  required
} from '@angular/forms/signals';
import { Badge } from './api.service';
import { BadgeFormModel, BadgeStore } from './badge-store';
import { DashboardStore } from './dashboard-store';

@Component({
  selector: 'app-badge-management',
  standalone: true,
  imports: [FormField, FormsModule],
  template: `
    <div class="heading">
      <h2>Badges</h2>

      @if (badges.canCreate()) {
        <button
          type="button"
          (click)="openCreate()"
          [disabled]="badges.busy()"
        >
          Badge toevoegen
        </button>
      }
    </div>

    @if (badges.message()) {
      <p class="success" role="status">{{ badges.message() }}</p>
    }

    @if (badges.error()) {
      <p class="error" role="alert">{{ badges.error() }}</p>
    }

    @if (opened()) {
      <form (submit)="save($event)" novalidate>
        <fieldset [disabled]="badges.busy()">
          <legend>
            {{ editingId() === null ? 'Nieuwe badge' : 'Badge wijzigen' }}
          </legend>

          @if (editingId() === null) {
            <label>
              Badgehouder
              <select
                #ownerSelect
                [formField]="badgeForm.user_id"
                (change)="chooseOwner(ownerSelect.value)"
              >
                <option value="">Kies een badgehouder</option>

                @for (user of badges.candidates(); track user.id) {
                  <option [value]="user.id.toString()">
                    {{ user.first_name }} {{ user.last_name }}
                    — {{ user.company_name }}
                  </option>
                }
              </select>
            </label>

            @if (!badges.candidates().length) {
              <p>
                Er zijn geen badgehouders zonder badge.
                Maak eerst een badgehouder aan bij Gebruikers.
              </p>
            }
          } @else {
            <p><strong>{{ editingOwner() }}</strong></p>
          }

          <div class="grid">
            <label>
              Type
              <select [formField]="badgeForm.badge_type">
                <option value="permanent">Permanent</option>
                <option value="temporary">Tijdelijk</option>
              </select>
            </label>

            <label>
              Geldig vanaf
              <input
                type="datetime-local"
                step="1"
                [formField]="badgeForm.valid_from"
              >
            </label>

            <label>
              Geldig tot
              <input
                type="datetime-local"
                step="1"
                [formField]="badgeForm.valid_until"
              >
              <small>
                {{
                  model().badge_type === 'temporary'
                    ? 'Verplicht voor een tijdelijke badge.'
                    : 'Leeg laten voor onbepaalde duur.'
                }}
              </small>
            </label>

            <label class="checkbox">
              <input
                type="checkbox"
                [formField]="badgeForm.is_active"
              >
              Badge actief
            </label>
          </div>

          <h3>Toegestane zalen</h3>

          @if (badges.loadingRooms()) {
            <p>Zalen laden…</p>
          } @else if (badges.roomsReady()) {
            @for (room of badges.rooms(); track room.id) {
              <label class="checkbox room">
                <input
                  type="checkbox"
                  [checked]="selectedRooms().includes(room.id)"
                  (change)="toggleRoom(room.id)"
                >
                {{ room.name }} · {{ room.datacenter_name }}
              </label>
            } @empty {
              <p>Dit bedrijf heeft nog geen toegewezen zalen.</p>
            }

            <p class="muted">
              Alleen aangevinkte zalen zijn toegankelijk.
              Zonder selectie heeft de badge geen zaalrechten.
            </p>
          } @else {
            <p>Kies een badgehouder om de bedrijfszalen te laden.</p>
            @if (companyId() !== null) {
              <button type="button" (click)="reloadRooms()">
                Zalen opnieuw laden
              </button>
            }
          }

          <div class="actions">
            <button
              type="submit"
              [disabled]="
                badgeForm().invalid() ||
                badges.busy() ||
                !badges.roomsReady() ||
                (model().badge_type === 'temporary' && !model().valid_until)
              "
            >
              {{ badges.busy() ? 'Bezig…' : 'Opslaan' }}
            </button>

            <button type="button" class="secondary" (click)="close()">
              Annuleren
            </button>
          </div>
        </fieldset>
      </form>
    }

    <label class="search">
      Zoeken
      <input
        type="search"
        placeholder="Code, naam, bedrijf…"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
      >
    </label>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Code</th>
            <th scope="col">Badgehouder</th>
            <th scope="col">Bedrijf</th>
            <th scope="col">Type</th>
            <th scope="col">Status</th>
            <th scope="col">Geldigheid</th>
            <th scope="col">Zalen</th>
            @if (badges.canManage()) {
              <th scope="col">Acties</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (badge of filteredBadges(); track badge.id) {
            <tr>
              <td class="code">{{ badge.code }}</td>
              <td>{{ badge.owner_name }}</td>
              <td>{{ badge.company_name }}</td>
              <td>
                {{ badge.badge_type === 'temporary' ? 'Tijdelijk' : 'Permanent' }}
              </td>
              <td>
                <span
                  class="status"
                  [class.valid]="badge.status === 'valid'"
                  [class.invalid]="badge.status !== 'valid'"
                >
                  {{ statusLabel(badge.status) }}
                </span>
              </td>
              <td>
                <span class="line">Vanaf {{ badge.valid_from }}</span>
                <span class="line">Tot {{ badge.valid_until || 'onbepaald' }}</span>
              </td>
              <td>
                @for (room of badge.rooms; track room.id) {
                  <span class="line">
                    {{ room.name }} · {{ room.datacenter_name }}
                  </span>
                } @empty {
                  Geen zaalrechten
                }
              </td>

              @if (badges.canManage()) {
                <td>
                  <div class="actions">
                    <button
                      type="button"
                      class="secondary"
                      (click)="openEdit(badge)"
                      [disabled]="badges.busy()"
                    >
                      Wijzigen
                    </button>
                    <button
                      type="button"
                      class="danger"
                      (click)="remove(badge)"
                      [disabled]="badges.busy()"
                    >
                      Verwijderen
                    </button>
                  </div>
                </td>
              }
            </tr>
          } @empty {
            <tr>
              <td [attr.colspan]="badges.canManage() ? 8 : 7">
                Geen badges gevonden.
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: [`
    :host { display: block; }
    h2 { margin: 0; }
    .heading, .actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
    }
    .actions { justify-content: flex-start; }
    .heading { margin-bottom: 20px; }
    form { margin-bottom: 24px; }
    fieldset {
      min-width: 0;
      border: 1px solid #dce4ed;
      border-radius: 12px;
      padding: 20px;
      background: #f7fafc;
    }
    legend { font-weight: 700; padding: 0 8px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
      margin-top: 18px;
    }
    label { display: grid; gap: 6px; align-content: start; }
    input, select {
      box-sizing: border-box;
      width: 100%;
      padding: 11px;
      border: 1px solid #b9c7d5;
      border-radius: 8px;
      background: white;
      color: #20374f;
      font: inherit;
    }
    .checkbox {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .checkbox input { width: auto; }
    .room { margin-bottom: 12px; }
    button {
      padding: 10px 14px;
      border: 0;
      border-radius: 8px;
      background: #126b77;
      color: white;
      cursor: pointer;
      font: inherit;
      font-weight: 600;
    }
    button:disabled { opacity: .55; cursor: not-allowed; }
    button:hover:not(:disabled) { filter: brightness(.9); }
    .secondary { background: #e4ecf3; color: #20374f; }
    .danger { background: #a52c2c; }
    input:focus-visible, select:focus-visible, button:focus-visible {
      outline: 3px solid #48acbc;
      outline-offset: 3px;
    }
    .error { color: #922626; }
    .success { color: #20613e; }
    .muted, small { color: #5a6c80; }
    .search { max-width: 350px; margin-bottom: 20px; }
    .table-wrap { overflow-x: auto; }
    table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      font-size: .9rem;
    }
    th, td {
      padding: 14px 12px;
      border-bottom: 1px solid #e4eaf0;
      vertical-align: top;
    }
    th { background: #f4f7fa; white-space: nowrap; }
    .code { overflow-wrap: anywhere; min-width: 120px; max-width: 190px; }
    .line { display: block; min-width: 160px; margin-bottom: 5px; }
    .status {
      display: inline-block;
      padding: 5px 9px;
      border-radius: 6px;
      white-space: nowrap;
    }
    .valid { background: #dff3e8; color: #20613e; }
    .invalid { background: #fff0dc; color: #875014; }
    @media (max-width: 700px) {
      .grid { grid-template-columns: 1fr; }
    }
  `]
})
export class BadgeManagement {
  readonly badges = inject(BadgeStore);
  readonly dashboard = inject(DashboardStore);

  readonly opened = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly editingOwner = signal('');
  readonly companyId = signal<number | null>(null);
  readonly selectedRooms = signal<number[]>([]);
  readonly search = signal('');

  readonly model = signal<BadgeFormModel>(this.emptyModel());

  readonly badgeForm = form(this.model, (field) => {
    required(field.user_id);
    required(field.badge_type);
    required(field.valid_from);
  });

  readonly filteredBadges = computed(() => {
    const query = this.search().trim().toLowerCase();

    return this.dashboard.badges().filter((badge) =>
      [
        badge.code,
        badge.owner_name,
        badge.company_name,
        this.statusLabel(badge.status)
      ].join(' ').toLowerCase().includes(query)
    );
  });

  openCreate(): void {
    this.badges.clearMessages();
    this.badges.resetRooms();
    this.editingId.set(null);
    this.companyId.set(null);
    this.selectedRooms.set([]);
    this.badgeForm().reset(this.emptyModel());
    this.opened.set(true);
  }

  chooseOwner(value: string): void {
    this.model.update((model) => ({ ...model, user_id: value }));
    this.selectedRooms.set([]);
    this.badges.resetRooms();

    const user = this.badges.candidates().find(
      (candidate) => candidate.id === Number(value)
    );

    this.companyId.set(user?.company_id ?? null);
    this.reloadRooms();
  }

  openEdit(badge: Badge): void {
    if (!this.badges.canManage()) return;

    this.badges.clearMessages();
    this.editingId.set(badge.id);
    this.editingOwner.set(`${badge.owner_name} — ${badge.code}`);
    this.companyId.set(badge.company_id);
    this.selectedRooms.set(badge.rooms.map((room) => room.id));

    this.badgeForm().reset({
      user_id: badge.user_id.toString(),
      badge_type: badge.badge_type,
      valid_from: badge.valid_from.replace(' ', 'T'),
      valid_until: badge.valid_until?.replace(' ', 'T') || '',
      is_active: Boolean(badge.is_active)
    });

    this.opened.set(true);
    this.reloadRooms();
  }

  reloadRooms(): void {
    const companyId = this.companyId();

    if (companyId !== null) {
      void this.badges.loadRooms(companyId);
    }
  }

  toggleRoom(roomId: number): void {
    this.selectedRooms.update((rooms) =>
      rooms.includes(roomId)
        ? rooms.filter((id) => id !== roomId)
        : [...rooms, roomId]
    );
  }

  close(): void {
    this.opened.set(false);
    this.badges.resetRooms();
    this.selectedRooms.set([]);
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();

    if (this.badgeForm().invalid() || this.badges.busy()) return;

    const success = await this.badges.save(
      this.model(),
      this.editingId(),
      this.selectedRooms()
    );

    if (success) this.close();
  }

  async remove(badge: Badge): Promise<void> {
    const confirmed = window.confirm(
      `Badge ${badge.code} van ${badge.owner_name} verwijderen?\n\n` +
      'De badge en zijn zaalrechten verdwijnen. De gebruiker blijft bestaan.'
    );

    if (!confirmed) return;

    if (await this.badges.remove(badge)) {
      this.close();
    }
  }

  private emptyModel(): BadgeFormModel {
    const now = new Date();
    const local = new Date(
      now.getTime() - now.getTimezoneOffset() * 60000
    );

    return {
      user_id: '',
      badge_type: 'permanent',
      valid_from: local.toISOString().slice(0, 16),
      valid_until: '',
      is_active: true
    };
  }

  statusLabel(status: string): string {
    const labels: Record<string, string> = {
      valid: 'Geldig',
      expired: 'Verlopen',
      not_yet_valid: 'Nog niet geldig',
      inactive_badge: 'Badge gedeactiveerd',
      inactive_user: 'Gebruiker gedeactiveerd',
      invalid_owner: 'Ongeldige badgehouder'
    };

    return labels[status] || status;
  }
}