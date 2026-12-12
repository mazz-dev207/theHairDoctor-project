# The HairDoctor

Aplicație de programări pentru un singur frizer. Interfața React și Vite folosește un API REST Node.js. Datele sunt persistate în SQLite, iar regulile de programare folosesc fusul orar Europe/Bucharest.

## Rulare locală

Ai nevoie de Node.js 22.13 sau mai nou.

```bash
npm ci
cp .env.example .env.local
```

Completează în `.env.local` variabilele `HAIRDOCTOR_ADMIN_PASSWORD` și `HAIRDOCTOR_JWT_SECRET`. Secretul JWT trebuie să aibă cel puțin 32 de octeți. Pentru a genera un secret local, folosește `openssl rand -hex 32`.

```bash
npm run dev
```

Aplicația este disponibilă la `http://localhost:3000`. Panoul se deschide la `/admin` și folosește parola sau PIN-ul configurat. Tokenul de administrare este păstrat în `sessionStorage`.

`npm run dev` pornește și API-ul local. Pentru a verifica buildul de producție, rulează `npm run build` și apoi `npm run preview`. Poți porni doar API-ul cu `npm run api`. La prima rulare se creează baza `server/data/hairdoctor.sqlite`. Poți schimba calea prin `HAIRDOCTOR_DB_PATH`.

## Configurare pentru un API extern

Setează `VITE_API_URL` la adresa backendului înainte de pornire sau de build. Adresa poate include sufixul `/api`. Un URL complet face ca scripturile de rulare să folosească backendul configurat. Cu variabila goală, Vite redirecționează cererile relative `/api` către API-ul local, implicit pe portul 3001.

Dacă interfața și API-ul sunt pe origini diferite și folosești API-ul inclus, setează `HAIRDOCTOR_CORS_ORIGIN` la originea frontendului. Configurează serverul care găzduiește frontendul să servească `index.html` și pe rutele aplicației, inclusiv `/admin` și `/programare/:token`.

Setează `VITE_BARBER_PHONE` la numărul internațional al salonului. Poți configura forma afișată prin `VITE_BARBER_PHONE_LABEL`.

## Contract REST

| Operațiune | Rută |
|---|---|
| Disponibilitate publică | `GET /api/availability?date=YYYY-MM-DD&month=YYYY-MM` |
| Rezervare, consultare și anulare de către client | `POST /api/bookings`, `GET /api/bookings/:token`, `POST /api/bookings/:token/cancel` |
| Autentificare și verificarea sesiunii | `POST /api/admin/login`, `GET /api/admin/session` |
| Agenda zilnică | `GET /api/admin/agenda?date=YYYY-MM-DD` |
| Operațiuni frizer | `POST /api/admin/bookings`, `PATCH /api/admin/bookings/:id`, `POST /api/admin/bookings/:id/cancel` |
| Vizualizare, previzualizare și blocare multiplă | `GET /api/admin/closures`, `POST /api/admin/closures/preview`, `POST /api/admin/closures/days` |
| Eliberarea unei zile sau a unor ore | `POST /api/admin/closures/day`, `POST /api/admin/closures/hours` |
| Reactivarea unei zile sau a unei ore | `DELETE /api/admin/closures/days/:date`, `DELETE /api/admin/closures/hours/:date/:time` |
| Actualizarea mesajului sau a confirmării de contact | `PATCH /api/admin/bookings/:id/notification` |

Cererile de administrare folosesc antetul `Authorization: Bearer <JWT>`. Autentificarea primește `{ "password": "..." }` și returnează `{ "token": "..." }`. Rezervările primesc `serviceId`, `date`, `time`, `name`, `phone` și, opțional, `notes`.

Eliberarea rapidă primește data, orele când este cazul și confirmările de contact. Când mai sunt clienți de contactat, răspunsul `409 CONTACT_REQUIRED` include lista curentă în `affected`. Confirmările transmise la reluare conțin `bookingId`, `time`, `serviceId` și mesajul editat. Actualizarea notificării primește `date` și cel puțin unul dintre `message` și `notified`.
