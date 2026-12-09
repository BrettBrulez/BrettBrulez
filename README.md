# DataGate — toegangsbadgemanagement

Fullstackapplicatie voor toegangsbadges in datacenters.

- Backend: Node.js, Express en MySQL.
- Frontend: Angular 22.
- Authenticatie: JWT in een HttpOnly-cookie.
- Individuele zaalrechten per badge.
- Scannerendpoint met een afzonderlijke API-sleutel.

## Vereisten

- Node.js 26.x, bijvoorbeeld de gebruikte versie 26.13.1.
- npm.
- Een draaiende MySQL-server.
- TablePlus of een andere MySQL-client voor de eerste database-import.

TablePlus hoeft niet open te blijven tijdens het gebruik.
De MySQL-server moet wel blijven draaien.

## Projectstructuur

- `api/`: Express-API, databaseverbinding en beveiliging.
- `api/database/schema.sql`: databasestructuur.
- `api/database/seed.sql`: testgegevens.
- `api/.env.example`: voorbeeld van de configuratie.
- `app/`: Angular-applicatie.
- `README.md`: installatie, accounts en API-documentatie.
- `antwoord.md`: antwoorden op de kennisvragen.

## Eerste installatie

### 1. Database aanmaken

Open een MySQL-verbinding in TablePlus.

1. Open `api/database/schema.sql`.
2. Voer het volledige SQL-bestand uit.
3. Selecteer de database `badgemanagement`.
4. Voer daarna het volledige bestand `api/database/seed.sql` uit.

Voer de seed één keer uit op de nieuw aangemaakte database.
Opnieuw uitvoeren op een gevulde database kan dubbele ID's of
e-mailadressen veroorzaken.

### 2. Backend installeren

Open een terminal in de hoofdmap van het project:

```powershell
cd api
npm ci
```

Maak bij een eerste installatie een configuratiebestand:

```powershell
Copy-Item .env.example .env
```

Overschrijf een bestaande, correct ingestelde `.env` niet.

Vul in `api/.env` de lokale MySQL-gegevens en twee verschillende
geheime sleutels in:

```dotenv
PORT=3000
NODE_ENV=development
FRONTEND_ORIGIN=http://localhost:4200

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD="VUL_JE_MYSQL_WACHTWOORD_IN"
DB_NAME=badgemanagement

JWT_SECRET=VUL_EEN_EIGEN_WILLEKEURIGE_SLEUTEL_IN
SCANNER_API_KEY=VUL_EEN_ANDERE_WILLEKEURIGE_SLEUTEL_IN
```

Genereer een sleutel met:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Voer dit tweemaal uit en gebruik twee verschillende resultaten:
één voor `JWT_SECRET` en één voor `SCANNER_API_KEY`.

Beide waarden moeten minstens 64 tekens bevatten.

Start de API:

```powershell
npm run dev
```

Verwacht:

```text
MySQL-verbinding geslaagd.
API gestart op http://localhost:3000
```

Laat deze terminal open.

### 3. Frontend installeren

Open een tweede terminal in de hoofdmap:

```powershell
cd app
npm ci
npm start
```

Open:

```text
http://localhost:4200
```

Laat ook deze terminal open.

### 4. Frontend-build controleren

Voer vanuit `app` uit:

```powershell
npm run build
```

## Later opnieuw starten

Start eerst MySQL.

Terminal 1, vanuit de hoofdmap:

```powershell
cd api
npm run dev
```

Terminal 2, vanuit de hoofdmap:

```powershell
cd app
npm start
```

## Testaccounts

De volgende accounts worden door `seed.sql` aangemaakt.

| Rol | E-mail | Wachtwoord |
|---|---|---|
| Superadmin | superadmin@example.com | Examen2026! |
| Client Alpha | client.alpha@example.com | Examen2026! |
| NOC-admin | noc@example.com | Examen2026! |
| Security | security@example.com | Examen2026! |
| Badgehouder Alpha | badgeowner.alpha@example.com | Examen2026! |

Deze wachtwoorden zijn uitsluitend bedoeld voor de lokale demonstratie.

De verplichte demonstratieaccounts zijn Superadmin en Client Alpha.

## Rollen

- Superadmin beheert gebruikers, badges, bedrijven, datacenters,
  zalen en bedrijfszalen.
- NOC beheert clients en badgehouders en hun badges.
- Security raadpleegt badgehouders, badges en statussen.
- Clients maken badgehouders en badges voor hun eigen bedrijf aan.
- Badgehouders bekijken hun eigen gegevens en badge en wijzigen
  hun persoonlijke gegevens.

De API controleert de bevoegdheden en bedrijfsgrenzen.
Het verbergen van knoppen in Angular is niet de beveiliging.

## Bedrijven en zaalrechten

Een client hoort bij één bedrijf. Een bedrijf kan meerdere clients hebben.

`company_rooms` bepaalt welke zalen een bedrijf gebruikt.
`badge_rooms` bepaalt welke van die zalen een individuele badge mag betreden.

Een nieuwe bedrijfszaal geeft niet automatisch toegang aan alle badges.
Wanneer een bedrijfszaal wordt verwijderd, vervallen de bijbehorende
badge-rechten binnen dat bedrijf.

Een badge kan permanent of tijdelijk zijn.
Een tijdelijke badge vereist een einddatum na de begindatum.

## Authenticatie en headers

Na inloggen zet de API de cookie `access_token`.
Deze cookie is HttpOnly: Angular leest het token niet uit.

Angular verstuurt requests met `credentials: 'include'`.
Er wordt geen token in localStorage opgeslagen.

Schrijvende requests met POST, PUT, PATCH en DELETE gebruiken:

```text
X-CSRF-Protection: 1
```

Requests met een JSON-body gebruiken ook:

```text
Content-Type: application/json
```

De API controleert bij schrijvende requests ook een aanwezige Origin-header.
De ontwikkelfrontend draait op `http://localhost:4200`.

In Insomnia:

1. Kies Auth: None / No Auth.
2. Log in via POST `/api/auth/login`.
3. Laat Insomnia de ontvangen cookie bewaren en meesturen.
4. Gebruik bij GET-requests No Body.

De scanner gebruikt een andere header:

```text
X-Scanner-Key: DE_WAARDE_VAN_SCANNER_API_KEY
```

De scanner-sleutel hoort niet in Angular-code.

## API-endpoints

Basisadres: `http://localhost:3000`.

Algemene foutcodes:

- `400`: ongeldige invoer.
- `401`: niet ingelogd, verlopen/ongeldige sessie of ongeldige scanner-sleutel.
- `403`: onvoldoende rechten of afgewezen CSRF-controle.
- `404`: item niet gevonden of niet zichtbaar voor deze gebruiker.
- `409`: conflict, bijvoorbeeld een dubbel e-mailadres of een item dat nog in gebruik is.
- `413`: request-body te groot.
- `500`: onverwachte serverfout.

De onderstaande tabel vermeldt de belangrijkste endpoint-specifieke codes.
Beveiligde endpoints kunnen daarnaast `401` en `403` teruggeven.

### Algemeen en authenticatie

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/` | Geen | 200 |
| GET | `/api/health` | Geen | 200, 503 |
| POST | `/api/auth/login` | `email`, `password` | 200, 400, 401, 403, 429 |
| GET | `/api/auth/me` | Geen | 200, 401 |
| POST | `/api/auth/logout` | Geen | 204, 403 |

### Gebruikers

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/api/users` | Geen | 200 |
| GET | `/api/users/:id` | Geen | 200, 400, 404 |
| POST | `/api/users` | `first_name`, `last_name`, `email`, `password`, `role`, eventueel `phone`, `company_id` | 201, 400, 409 |
| PATCH | `/api/users/:id` | Eén of meer van `first_name`, `last_name`, `email`, `phone`, `password`, `is_active` | 200, 400, 404, 409 |
| DELETE | `/api/users/:id` | Geen | 204, 400, 404 |

Bij aanmaken hebben clients en badgehouders een bedrijf nodig.
Voor een client die een badgehouder aanmaakt, bepaalt de API het bedrijf
aan de hand van de ingelogde client.

Interne rollen hebben geen bedrijf.

Rol en bedrijf worden niet via de PATCH voor persoonsgegevens aangepast.
Badgehouders mogen alleen hun eigen persoonsgegevens wijzigen.
Ze mogen hun accountstatus niet zelf wijzigen.

Een gebruiker verwijderen verwijdert ook diens badge en badge-zaalrechten.

### Badges

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/api/badges` | Geen | 200 |
| GET | `/api/badges/:id` | Geen | 200, 400, 404 |
| GET | `/api/badges/available-rooms?company_id=1` | Geen | 200, 400, 403 |
| POST | `/api/badges` | `user_id`, `badge_type`, eventueel `code`, `valid_from`, `valid_until`, `is_active`, `room_ids` | 201, 400, 403, 404, 409 |
| PATCH | `/api/badges/:id` | Eén of meer van `badge_type`, `valid_from`, `valid_until`, `is_active`, `room_ids` | 200, 400, 404 |
| DELETE | `/api/badges/:id` | Geen | 204, 400, 404 |

`badge_type` is `permanent` of `temporary`.
Een tijdelijke badge vereist `valid_until`.

Datums worden aangeboden als lokale datum/tijd, bijvoorbeeld
`2026-12-10T18:00` of `2026-12-10 18:00:00`.

Er is maximaal één badge per gebruiker.
Zonder opgegeven code genereert de API een unieke code.

`room_ids` is een lijst van zaal-ID's, bijvoorbeeld `[1, 3]`.
Een lege lijst betekent dat de badge geen zaalrechten krijgt.

### Bedrijven

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/api/companies` | Geen | 200 |
| GET | `/api/companies/:id` | Geen | 200, 400, 404 |
| POST | `/api/companies` | `name` | 201, 400 |
| PATCH | `/api/companies/:id` | `name` | 200, 400, 404 |
| DELETE | `/api/companies/:id` | Geen | 204, 400, 404, 409 |
| GET | `/api/companies/:id/rooms` | Geen | 200, 400, 404 |
| PUT | `/api/companies/:id/rooms` | `room_ids`, bijvoorbeeld `[1, 2, 3]` | 200, 400, 404 |

PUT vervangt de volledige lijst bedrijfszalen.
Bestaande badge-rechten voor behouden bedrijfszalen blijven behouden.

### Datacenters

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/api/datacenters` | Geen | 200 |
| GET | `/api/datacenters/:id` | Geen | 200, 400, 404 |
| POST | `/api/datacenters` | `name`, `address` | 201, 400 |
| PATCH | `/api/datacenters/:id` | `name` en/of `address` | 200, 400, 404 |
| DELETE | `/api/datacenters/:id` | Geen | 204, 400, 404, 409 |

### Zalen

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/api/rooms` | Geen | 200 |
| GET | `/api/rooms/:id` | Geen | 200, 400, 404 |
| POST | `/api/rooms` | `name`, `datacenter_id` | 201, 400, 409 |
| PATCH | `/api/rooms/:id` | `name` en/of `datacenter_id` | 200, 400, 404, 409 |
| DELETE | `/api/rooms/:id` | Geen | 204, 400, 404 |

Een zaal verwijderen verwijdert ook de bijbehorende bedrijfs- en badge-toewijzingen.

NOC en superadmin kunnen de catalogusgegevens raadplegen.
Alleen superadmin kan bedrijven, datacenters, zalen en bedrijfszalen wijzigen.

### Scanner

| Methode | URL | Body | Statuscodes |
|---|---|---|---|
| GET | `/api/access/check?code=ALPHA-001&room_id=1` | Geen; header `X-Scanner-Key` verplicht | 200, 400, 401 |

Voorbeeld van toegestane toegang:

```json
{
  "allowed": true,
  "reason": "allowed",
  "badge_id": 1,
  "room_id": 1
}
```

Een uitgevoerde controle geeft ook bij geweigerde toegang status 200.
De scanner moet altijd `allowed` controleren.

Mogelijke redenen zijn onder andere:

- `allowed`
- `unknown_badge`
- `expired`
- `not_yet_valid`
- `inactive_badge`
- `inactive_user`
- `invalid_owner`
- `no_room_access`

De controle verifieert zowel de geldigheid als de individuele zaalrechten.

## AI-logboek

### Gebruikte hulpmiddelen

Ik gebruikte ChatGPT voor stapsgewijze begeleiding, codevoorstellen,
uitleg bij foutmeldingen en het vergelijken van de oplossing met de cursus.

Ik voerde de voorgestelde stappen lokaal uit met VS Code, Warp,
TablePlus, Insomnia en de browser.

### Drie belangrijke prompts

Onderstaande omschrijvingen vatten mijn prompts samen:

1. Bouw de examenopdracht stap voor stap uit met duidelijke bestandslocaties,
   volledige code en terminalcommando's.
2. Controleer aan de hand van mijn screenshots waarom een request,
   import of Angular-build niet werkt.
3. Houd rekening met de aanpak uit mijn lesmateriaal: services,
   inject(), signals, Signal Forms, fetch en beschrijvende commentaar.

### Eigen aanpassingen

#### 1. Wachtwoordvalidatie verbeteren

- **Bestand:** `app/src/app/user-create.ts`
- **Oorspronkelijke AI-code:** De AI had een eenvoudige wachtwoordvalidatie voorzien die voornamelijk rekening hield met het aantal tekens.
- **Mijn aanpassing:** Ik heb de validatie uitgebreid zodat het wachtwoord minimaal 8 tekens en maximaal 72 bytes mag bevatten. Daarnaast heb ik de foutmeldingen duidelijker gemaakt.
- **Waarom:** Ik wilde dat de validatie van de frontend overeenkwam met die van de backend. Speciale tekens kunnen namelijk uit meerdere bytes bestaan.
- **Test:** Een gebruiker aanmaken met een te kort of te lang wachtwoord en controleren of de juiste foutmelding verschijnt.

#### 2. Plaatsing van de bevestigingsmelding verbeteren

- **Bestand:** `app/src/app/app.component.html`
- **Oorspronkelijke AI-code:** De AI plaatste de bevestigingsmelding na het wijzigen van persoonlijke gegevens bovenaan de pagina.
- **Mijn aanpassing:** Ik heb deze melding verplaatst naar de knop Opslaan en `aria-live` toegevoegd.
- **Waarom:** Ik vond het niet praktisch dat de gebruiker naar boven moest scrollen om te zien of zijn gegevens opgeslagen waren. Door `aria-live` toe te voegen, is de melding ook toegankelijker voor mensen die een schermlezer gebruiken.
- **Test:** Inloggen als badgeowner, persoonlijke gegevens aanpassen en controleren waar de bevestigingsmelding verschijnt.