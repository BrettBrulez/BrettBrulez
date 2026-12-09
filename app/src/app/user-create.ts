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
  email,
  maxLength
} from '@angular/forms/signals';
import { User } from './api.service';
import { DashboardStore } from './dashboard-store';
import { NewUser, UserStore } from './user-store';

@Component({
  selector: 'app-user-create',
  standalone: true,
  imports: [FormField],
  template: `
    <section>
      @if (users.canCreate()) {
        <button
          type="button"
          (click)="openCreate()"
          [disabled]="users.busy()"
        >
          Gebruiker toevoegen
        </button>
      }

      @if (users.canManage()) {
        <div class="manage">
          <label>
            Bestaande gebruiker beheren
            <select [formField]="selectionForm.user_id">
              <option value="">Kies een gebruiker</option>

              @for (user of users.editableUsers(); track user.id) {
                <option [value]="user.id.toString()">
                  {{ user.first_name }} {{ user.last_name }}
                  — {{ user.email }}
                </option>
              }
            </select>
          </label>

          <button
            type="button"
            (click)="openEdit()"
            [disabled]="!selectedUser() || users.busy()"
          >
            Wijzigen
          </button>

          @if (selectedUser(); as selected) {
            @if (users.canDelete(selected)) {
              <button
                type="button"
                class="danger"
                (click)="remove(selected)"
                [disabled]="users.busy()"
              >
                Verwijderen
              </button>
            }
          }
        </div>
      }

      @if (users.message()) {
        <p class="success" role="status">{{ users.message() }}</p>
      }

      @if (users.error()) {
        <p class="error" role="alert">{{ users.error() }}</p>
      }

      @if (opened()) {
        <form (submit)="save($event)" novalidate>
          <fieldset [disabled]="users.busy()">
            <legend>
              {{ editingId() === null ? 'Nieuwe gebruiker' : 'Gebruiker wijzigen' }}
            </legend>

            <div class="grid">
              <label>
                Voornaam
                <input
                  [formField]="userForm.first_name"
                  autocomplete="given-name"
                >
              </label>

              <label>
                Achternaam
                <input
                  [formField]="userForm.last_name"
                  autocomplete="family-name"
                >
              </label>

              <label>
                E-mailadres
                <input
                  type="email"
                  [formField]="userForm.email"
                  autocomplete="email"
                >
              </label>

              <label>
                Telefoon
                <input
                  type="tel"
                  [formField]="userForm.phone"
                  autocomplete="tel"
                >
              </label>

              <label>
                {{ editingId() === null ? 'Wachtwoord' : 'Nieuw wachtwoord' }}
                <input
                  type="password"
                  [formField]="userForm.password"
                  autocomplete="new-password"
                  aria-describedby="user-password-help user-password-error"
                >
                <small id="user-password-help">
                  {{
                    editingId() === null
                      ? 'Minimaal 8 tekens.'
                      : 'Laat leeg om het bestaande wachtwoord te behouden.'
                  }}
                </small>
              </label>

              @if (editingId() === null) {
                <label>
                  Rol
                  <select [formField]="userForm.role">
                    @for (role of users.roles(); track role) {
                      <option [value]="role">{{ roleLabel(role) }}</option>
                    }
                  </select>
                </label>

                @if (needsCompany()) {
                  <label>
                    Bedrijf
                    <select [formField]="userForm.company_id">
                      <option value="">Kies een bedrijf</option>

                      @for (company of users.companies(); track company.id) {
                        <option [value]="company.id.toString()">
                          {{ company.name }}
                        </option>
                      }
                    </select>
                  </label>
                }
              } @else {
                <p>Rol: {{ roleLabel(model().role) }}</p>

                @if (editingId() !== dashboard.user()?.id) {
                  <label class="checkbox">
                    <input
                      type="checkbox"
                      [formField]="userForm.is_active"
                    >
                    Account actief
                  </label>
                }
              }
            </div>

            @if (editingId() === null && dashboard.user()?.role === 'client') {
              <p>Deze badgehouder wordt aan jouw bedrijf gekoppeld.</p>
            }

            @if (needsCompany() && users.loading()) {
              <p>Bedrijven laden…</p>
            }

            @if (needsCompany() && !users.loading() && !users.companies().length) {
              <p>Er zijn geen bedrijven geladen.</p>
              <button type="button" (click)="users.loadCompanies()">
                Opnieuw laden
              </button>
            }

            @if (userForm.first_name().touched() && userForm.first_name().invalid()) {
              <p class="error">Voornaam: verplicht, maximaal 100 tekens.</p>
            }

            @if (userForm.last_name().touched() && userForm.last_name().invalid()) {
              <p class="error">Achternaam: verplicht, maximaal 100 tekens.</p>
            }

            @if (userForm.email().touched() && userForm.email().invalid()) {
              <p class="error">Vul een geldig e-mailadres in.</p>
            }

            <!-- De melding blijft bij het formulier en wordt na verlaten van het veld getoond. -->
            <div id="user-password-error" aria-live="polite">
              @if (userForm.password().touched() && passwordError()) {
                <p class="error">{{ passwordError() }}</p>
              }
            </div>

            @if (userForm.phone().touched() && userForm.phone().invalid()) {
              <p class="error">Telefoonnummer: maximaal 30 tekens.</p>
            }

            <div class="actions">
              <button
                type="submit"
                [disabled]="
                  userForm().invalid() ||
                  users.busy() ||
                  !!passwordError() ||
                  (needsCompany() && (users.loading() || !model().company_id))
                "
              >
                {{ users.busy() ? 'Bezig…' : 'Opslaan' }}
              </button>

              <button
                type="button"
                class="secondary"
                (click)="close()"
              >
                Annuleren
              </button>
            </div>
          </fieldset>
        </form>
      }
    </section>
  `,
  styles: [`
    :host {
      display: block;
      margin-bottom: 24px;
    }

    form {
      margin-top: 20px;
    }

    fieldset {
      min-width: 0;
      border: 1px solid #dce4ed;
      border-radius: 12px;
      padding: 20px;
      background: #f7fafc;
    }

    legend {
      font-weight: 700;
      padding: 0 8px;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 18px;
      margin-bottom: 20px;
    }

    .manage,
    .actions {
      display: flex;
      align-items: end;
      flex-wrap: wrap;
      gap: 12px;
    }

    .manage {
      margin-top: 20px;
    }

    .manage label {
      flex: 1;
      min-width: 220px;
    }

    label {
      display: grid;
      gap: 6px;
      align-content: start;
    }

    input,
    select {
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

    .checkbox input {
      width: auto;
    }

    button {
      padding: 11px 16px;
      border: 0;
      border-radius: 8px;
      background: #126b77;
      color: white;
      cursor: pointer;
      font: inherit;
      font-weight: 600;
    }

    button:disabled {
      opacity: .55;
      cursor: not-allowed;
    }

    button:hover:not(:disabled) {
      filter: brightness(.9);
    }

    .secondary {
      background: #e4ecf3;
      color: #20374f;
    }

    .danger {
      background: #a52c2c;
    }

    input:focus-visible,
    select:focus-visible,
    button:focus-visible {
      outline: 3px solid #48acbc;
      outline-offset: 3px;
    }

    .error {
      color: #922626;
    }

    .success {
      color: #20613e;
    }

    small {
      color: #5a6c80;
    }

    @media (max-width: 700px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class UserCreate implements OnInit {
  readonly users = inject(UserStore);
  readonly dashboard = inject(DashboardStore);

  readonly opened = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly model = signal<NewUser>(this.emptyModel());

  // Bij wijzigen betekent een leeg veld: behoud het bestaande wachtwoord.
  // De API controleert dit opnieuw; frontendvalidatie is alleen gebruiksgemak.
  readonly passwordError = computed(() => {
    const password = this.model().password;
    if (!password) {
      return this.editingId() === null ? 'Vul een wachtwoord in.' : '';
    }
    if (password.length < 8) return 'Gebruik minimaal 8 tekens.';
    // bcrypt begrenst bytes, niet tekens: bijvoorbeeld emoji gebruiken meerdere bytes.
    if (new TextEncoder().encode(password).length > 72) {
      return 'Gebruik maximaal 72 bytes: speciale tekens kunnen meer ruimte innemen.';
    }
    return '';
  });

  readonly selectionModel = signal({ user_id: '' });
  readonly selectionForm = form(this.selectionModel);

  readonly selectedUser = computed(() => {
    const id = Number(this.selectionModel().user_id);
    return this.users.editableUsers().find((user) => user.id === id);
  });

  readonly userForm = form(this.model, (field) => {
    required(field.first_name);
    maxLength(field.first_name, 100);

    required(field.last_name);
    maxLength(field.last_name, 100);

    required(field.email);
    email(field.email);
    maxLength(field.email, 190);

    maxLength(field.phone, 30);
    maxLength(field.password, 72);
    required(field.role);
  });

  readonly needsCompany = computed(() =>
    this.editingId() === null &&
    this.dashboard.user()?.role !== 'client' &&
    ['client', 'badgeowner'].includes(this.model().role)
  );

  ngOnInit(): void {
    void this.users.loadCompanies();
  }

  openCreate(): void {
    this.users.clearMessages();
    this.editingId.set(null);
    this.userForm().reset(this.emptyModel());
    this.opened.set(true);
  }

  openEdit(): void {
    const user = this.selectedUser();
    if (!user || !this.users.canEdit(user)) return;

    this.users.clearMessages();
    this.editingId.set(user.id);

    this.userForm().reset({
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      phone: user.phone || '',
      password: '',
      role: user.role,
      company_id: user.company_id?.toString() || '',
      is_active: Boolean(user.is_active)
    });

    this.opened.set(true);
  }

  close(): void {
    this.opened.set(false);
    this.editingId.set(null);
    this.userForm().reset(this.emptyModel());
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();

    if (this.userForm().invalid() || this.passwordError() || this.users.busy()) return;

    const success = await this.users.save(
      this.model(),
      this.editingId()
    );

    if (success) {
      this.close();
    }
  }

  async remove(user: User): Promise<void> {
    if (!this.users.canDelete(user)) return;

    const confirmed = window.confirm(
      `${user.first_name} ${user.last_name} verwijderen?\n\n` +
      'Ook de bijbehorende badge en zaalrechten worden verwijderd.'
    );

    if (!confirmed) return;

    const success = await this.users.remove(user);

    if (success) {
      this.selectionForm().reset({ user_id: '' });
      this.close();
    }
  }

  private emptyModel(): NewUser {
    return {
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      password: '',
      role: 'badgeowner',
      company_id: '',
      is_active: true
    };
  }

  roleLabel(role: string): string {
    const labels: Record<string, string> = {
      badgeowner: 'Badgehouder',
      client: 'Client',
      security: 'Security',
      noc_admin: 'NOC-admin',
      superadmin: 'Superadmin'
    };

    return labels[role] || role;
  }
}