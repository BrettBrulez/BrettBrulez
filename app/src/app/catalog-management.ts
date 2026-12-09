import {
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import {
  FormField,
  form,
  required,
  maxLength
} from '@angular/forms/signals';
import {
  CatalogFormModel,
  CatalogItem,
  CatalogKind,
  CatalogStore
} from './catalog-store';

@Component({
  selector: 'app-catalog-management',
  standalone: true,
  imports: [FormField],
  template: `
    <h2>Bedrijven en locaties</h2>

    <nav class="tabs" aria-label="Bedrijven en locaties">
      <button type="button" (click)="changeKind('companies')"
        [class.selected]="kind() === 'companies'" [disabled]="store.busy()">
        Bedrijven
      </button>
      <button type="button" (click)="changeKind('datacenters')"
        [class.selected]="kind() === 'datacenters'" [disabled]="store.busy()">
        Datacenters
      </button>
      <button type="button" (click)="changeKind('rooms')"
        [class.selected]="kind() === 'rooms'" [disabled]="store.busy()">
        Zalen
      </button>
    </nav>

    @if (store.error()) {
      <div class="error" role="alert">
        <p>{{ store.error() }}</p>
        <button type="button" (click)="store.load()"
          [disabled]="store.loading() || store.busy()">
          Lijsten opnieuw laden
        </button>
      </div>
    }

    @if (store.message()) {
      <p class="success" role="status">{{ store.message() }}</p>
    }

    @if (store.loading()) {
      <p aria-live="polite">Gegevens laden…</p>
    } @else {
      <button type="button" (click)="openCreate()" [disabled]="store.busy()">
        {{ singularLabel() }} toevoegen
      </button>

      @if (opened()) {
        <form (submit)="save($event)" novalidate>
          <fieldset [disabled]="store.busy()">
            <legend>
              {{ singularLabel() }}
              {{ editingId() === null ? 'toevoegen' : 'wijzigen' }}
            </legend>

            <label>
              Naam
              <input [formField]="itemForm.name">
            </label>

            @if (itemForm.name().touched() && itemForm.name().invalid()) {
              <p class="error">Vul een naam van maximaal 150 tekens in.</p>
            }

            @if (kind() === 'datacenters') {
              <label>
                Adres
                <input [formField]="itemForm.address">
              </label>
            }

            @if (kind() === 'rooms') {
              <label>
                Datacenter
                <select [formField]="itemForm.datacenter_id">
                  <option value="">Kies een datacenter</option>
                  @for (datacenter of store.datacenters(); track datacenter.id) {
                    <option [value]="datacenter.id.toString()">
                      {{ datacenter.name }}
                    </option>
                  }
                </select>
              </label>
            }

            <div class="actions">
              <button type="submit"
                [disabled]="itemForm().invalid() || store.busy()">
                {{ store.busy() ? 'Bezig…' : 'Opslaan' }}
              </button>
              <button type="button" class="secondary" (click)="opened.set(false)">
                Annuleren
              </button>
            </div>
          </fieldset>
        </form>
      }

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Naam</th>
              @if (kind() === 'datacenters') {
                <th scope="col">Adres</th>
              }
              @if (kind() === 'rooms') {
                <th scope="col">Datacenter</th>
              }
              <th scope="col">Acties</th>
            </tr>
          </thead>
          <tbody>
            @for (item of items(); track item.id) {
              <tr>
                <td>{{ item.name }}</td>
                @if (kind() === 'datacenters') {
                  <td>{{ item.address }}</td>
                }
                @if (kind() === 'rooms') {
                  <td>{{ item.datacenter_name }}</td>
                }
                <td>
                  <div class="actions">
                    <button type="button" class="secondary"
                      (click)="openEdit(item)" [disabled]="store.busy()">
                      Wijzigen
                    </button>

                    @if (kind() === 'companies') {
                      <button type="button" class="secondary"
                        (click)="openAllocation(item)" [disabled]="store.busy()">
                        Zalen toewijzen
                      </button>
                    }

                    <button type="button" class="danger"
                      (click)="remove(item)" [disabled]="store.busy()">
                      Verwijderen
                    </button>
                  </div>
                </td>
              </tr>
            } @empty {
              <tr>
                <td [attr.colspan]="kind() === 'companies' ? 2 : 3">
                  Geen items gevonden.
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>

      @if (selectedCompany(); as company) {
        <section class="allocation">
          <h3>Zalen voor {{ company.name }}</h3>

          @if (store.allocationLoading()) {
            <p>Zaaltoewijzingen laden…</p>
          } @else if (store.allocationReady()) {
            <fieldset [disabled]="store.busy()">
              <legend>Bedrijfszalen</legend>

              @for (room of store.rooms(); track room.id) {
                <label class="checkbox">
                  <input type="checkbox"
                    [checked]="selectedRooms().includes(room.id)"
                    (change)="toggleRoom(room.id)">
                  {{ room.name }} · {{ room.datacenter_name }}
                </label>
              } @empty {
                <p>Maak eerst een zaal aan.</p>
              }

              <p class="muted">
                Nieuwe bedrijfszalen geven niet automatisch toegang aan badges.
                Verwijder je een bedrijfszaal, dan vervallen ook de badge-rechten
                voor die zaal binnen dit bedrijf.
              </p>

              <div class="actions">
                <button type="button" (click)="saveAllocation()"
                  [disabled]="store.busy()">
                  Bedrijfszalen opslaan
                </button>
                <button type="button" class="secondary"
                  (click)="closeAllocation()">
                  Sluiten
                </button>
              </div>
            </fieldset>
          } @else {
            <button type="button" (click)="openAllocation(company)">
              Toewijzingen opnieuw laden
            </button>
          }
        </section>
      }
    }
  `,
  styles: [`
    :host { display: block; }
    h2 { margin-top: 0; }
    .tabs, .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .tabs { margin-bottom: 24px; }
    .tabs button { background: #e4ecf3; color: #20374f; }
    .tabs button.selected { background: #126b77; color: white; }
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
    form, .allocation { margin-top: 24px; }
    fieldset {
      min-width: 0;
      border: 1px solid #dce4ed;
      border-radius: 12px;
      padding: 20px;
      background: #f7fafc;
    }
    legend { font-weight: 700; padding: 0 8px; }
    label { display: grid; gap: 6px; margin-bottom: 16px; }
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
    .checkbox { display: flex; align-items: center; gap: 10px; }
    .checkbox input { width: auto; }
    input:focus-visible, select:focus-visible, button:focus-visible {
      outline: 3px solid #48acbc;
      outline-offset: 3px;
    }
    .error { color: #922626; }
    .success { color: #20613e; }
    .muted { color: #5a6c80; }
    .table-wrap { overflow-x: auto; margin-top: 24px; }
    table { width: 100%; border-collapse: collapse; text-align: left; }
    th, td {
      padding: 14px 12px;
      border-bottom: 1px solid #e4eaf0;
      vertical-align: top;
    }
    th { background: #f4f7fa; }
  `]
})
export class CatalogManagement implements OnInit {
  readonly store = inject(CatalogStore);

  readonly kind = signal<CatalogKind>('companies');
  readonly opened = signal(false);
  readonly editingId = signal<number | null>(null);

  readonly selectedCompany = signal<CatalogItem | null>(null);
  readonly selectedRooms = signal<number[]>([]);

  readonly model = signal<CatalogFormModel>({
    name: '',
    address: '',
    datacenter_id: ''
  });

  readonly itemForm = form(this.model, (field) => {
    required(field.name);
    maxLength(field.name, 150);
    maxLength(field.address, 255);
  });

  readonly items = computed(() => {
    switch (this.kind()) {
      case 'companies': return this.store.companies();
      case 'datacenters': return this.store.datacenters();
      case 'rooms': return this.store.rooms();
    }
  });

  ngOnInit(): void {
    void this.store.load();
  }

  singularLabel(): string {
    switch (this.kind()) {
      case 'companies': return 'Bedrijf';
      case 'datacenters': return 'Datacenter';
      case 'rooms': return 'Zaal';
    }
  }

  changeKind(kind: CatalogKind): void {
    this.kind.set(kind);
    this.opened.set(false);
    this.closeAllocation();
    this.store.clearMessages();
  }

  openCreate(): void {
    this.store.clearMessages();
    this.closeAllocation();
    this.editingId.set(null);

    this.itemForm().reset({
      name: '',
      address: '',
      datacenter_id: ''
    });

    this.opened.set(true);
  }

  openEdit(item: CatalogItem): void {
    this.store.clearMessages();
    this.closeAllocation();
    this.editingId.set(item.id);

    this.itemForm().reset({
      name: item.name,
      address: item.address || '',
      datacenter_id: item.datacenter_id?.toString() || ''
    });

    this.opened.set(true);
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();

    if (this.itemForm().invalid() || this.store.busy()) return;

    if (await this.store.save(this.kind(), this.editingId(), this.model())) {
      this.opened.set(false);
    }
  }

  async remove(item: CatalogItem): Promise<void> {
    const consequence = this.kind() === 'rooms'
      ? 'Ook bedrijfs- en badge-toewijzingen voor deze zaal verdwijnen.'
      : 'Als dit item nog in gebruik is, kan de API het verwijderen weigeren.';

    if (!window.confirm(`${item.name} verwijderen?\n\n${consequence}`)) return;

    if (await this.store.remove(this.kind(), item.id)) {
      this.opened.set(false);
      this.closeAllocation();
    }
  }

  async openAllocation(company: CatalogItem): Promise<void> {
    this.opened.set(false);
    this.selectedCompany.set(company);
    this.selectedRooms.set([]);

    await this.store.loadAllocation(company.id);

    if (this.selectedCompany()?.id === company.id && this.store.allocationReady()) {
      this.selectedRooms.set([...this.store.assignedRoomIds()]);
    }
  }

  closeAllocation(): void {
    this.selectedCompany.set(null);
    this.selectedRooms.set([]);
    this.store.resetAllocation();
  }

  toggleRoom(roomId: number): void {
    this.selectedRooms.update((rooms) =>
      rooms.includes(roomId)
        ? rooms.filter((id) => id !== roomId)
        : [...rooms, roomId]
    );
  }

  async saveAllocation(): Promise<void> {
    const company = this.selectedCompany();
    if (!company) return;

    const removed = this.store.assignedRoomIds().filter(
      (id) => !this.selectedRooms().includes(id)
    );

    if (
      removed.length &&
      !window.confirm(
        `${removed.length} zaal/zalen bij dit bedrijf verwijderen?\n\n` +
        'Badge-rechten voor die zalen binnen dit bedrijf vervallen ook.'
      )
    ) {
      return;
    }

    await this.store.saveAllocation(company.id, this.selectedRooms());
  }
}