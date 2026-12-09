import {
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FormField,
  form,
  required,
  email,
  maxLength
} from '@angular/forms/signals';
import { DashboardStore } from './dashboard-store';
import { Role } from './api.service';
import { UserCreate } from './user-create';
import { BadgeManagement } from './badge-management';
import { CatalogManagement } from './catalog-management';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    FormsModule,
    FormField,
    UserCreate,
    BadgeManagement,
    CatalogManagement
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit {
  readonly store = inject(DashboardStore);

  readonly tab = signal<
    'badges' | 'users' | 'profile' | 'catalog'
  >('badges');

  readonly search = signal('');
  readonly loginModel = signal({ email: '', password: '' });

  readonly loginForm = form(this.loginModel, (field) => {
    required(field.email, { message: 'Vul je e-mailadres in.' });
    email(field.email, { message: 'Vul een geldig e-mailadres in.' });
    maxLength(field.email, 190);
    required(field.password, { message: 'Vul je wachtwoord in.' });
  });

  readonly profileModel = signal({
    first_name: '',
    last_name: '',
    email: '',
    phone: ''
  });

  readonly profileForm = form(this.profileModel, (field) => {
    required(field.first_name, { message: 'Vul je voornaam in.' });
    maxLength(field.first_name, 100);
    required(field.last_name, { message: 'Vul je achternaam in.' });
    maxLength(field.last_name, 100);
    required(field.email, { message: 'Vul je e-mailadres in.' });
    email(field.email, { message: 'Vul een geldig e-mailadres in.' });
    maxLength(field.email, 190);
    maxLength(field.phone, 30);
  });

  readonly filteredUsers = computed(() => {
    const query = this.search().trim().toLowerCase();

    return this.store.users().filter((user) =>
      [
        user.first_name,
        user.last_name,
        user.email,
        user.company_name || '',
        this.roleLabel(user.role)
      ].join(' ').toLowerCase().includes(query)
    );
  });

  ngOnInit(): void {
    void this.store.restoreSession();
  }

  async login(event: Event): Promise<void> {
    event.preventDefault();

    if (this.loginForm().invalid() || this.store.busy()) return;

    const values = this.loginModel();
    const success = await this.store.login(values.email, values.password);

    this.loginModel.update((value) => ({ ...value, password: '' }));

    if (success) {
      this.search.set('');
      this.tab.set('badges');
    }
  }

  async showTab(
    tab: 'badges' | 'users' | 'profile' | 'catalog'
  ): Promise<void> {
    if (this.store.busy()) return;

    const previous = this.tab();
    this.tab.set(tab);

    // Na locatiebeheer kunnen namen en badge-rechten veranderd zijn.
    if (previous === 'catalog' && tab !== 'catalog') {
      await this.store.refresh();
    }
  }

  openProfile(): void {
    const user = this.store.user();
    if (!user) return;

    this.profileForm().reset({
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      phone: user.phone || ''
    });

    this.store.error.set('');
    this.store.message.set('');
    this.tab.set('profile');
  }

  async saveProfile(event: Event): Promise<void> {
    event.preventDefault();

    if (this.profileForm().invalid() || this.store.busy()) return;

    if (await this.store.saveProfile(this.profileModel())) {
      this.profileForm().reset(this.profileModel());
    }
  }

  roleLabel(role: Role): string {
    const labels: Record<Role, string> = {
      superadmin: 'Superadmin',
      noc_admin: 'NOC-admin',
      security: 'Security',
      client: 'Client',
      badgeowner: 'Badgehouder'
    };

    return labels[role];
  }
}