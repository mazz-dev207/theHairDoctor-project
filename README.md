# The HairDoctor

Aplicație de programări pentru un singur frizer. Interfața React și Vite folosește un API REST Express și Node.js. Datele sunt persistate în SQLite sau PostgreSQL, iar regulile pentru calendar folosesc fusul orar Europe/Bucharest.

## Rulare locală

Ai nevoie de Node.js 22.13 sau mai nou.

```bash
npm ci --include=dev
cp .env.example .env.local
```

La prima configurare, completează `ADMIN_PASSWORD` și `JWT_SECRET` în `.env.local`. Secretul JWT trebuie să aibă minimum 32 de octeți. Poți genera o valoare locală cu `node -p "require('node:crypto').randomBytes(32).toString('hex')"`. API-ul recunoaște și numele anterioare `HAIRDOCTOR_ADMIN_PASSWORD` și `HAIRDOCTOR_JWT_SECRET`.

```bash
npm run dev
```

Aplicația este disponibilă la `http://localhost:3000`. Panoul se deschide la `/admin` și folosește parola sau PIN-ul configurat. Tokenul de administrare este păstrat în `sessionStorage`.

`npm run dev` pornește și API-ul local. Pentru a verifica buildul de producție, rulează `npm run build` și apoi `npm run preview`. Poți porni doar API-ul cu `npm run api`.

## Baza de date

Cu `DATABASE_URL` gol, aplicația folosește SQLite și creează baza `server/data/hairdoctor.sqlite`. Poți schimba calea prin `HAIRDOCTOR_DB_PATH`. Pentru PostgreSQL, creează baza de date și setează `DATABASE_URL` la adresa de conexiune. La pornire, API-ul aplică schema potrivită și încarcă cele trei servicii active.

Migrările SQLite păstrează rezervările din schema anterioară, inclusiv linkurile, și asociază identificatorii vechi de servicii cu catalogul curent. Păstrează o copie a fișierului bazei înaintea actualizării unei instanțe existente. Tabelele de blocare separă zilele întregi de orele individuale. Indexul parțial garantează un singur slot confirmat pentru fiecare pereche dată–oră, păstrând și programările anulate în istoric.

## Frontend găzduit separat

Setează `VITE_API_URL` la adresa backendului înainte de build. Adresa poate include sufixul `/api`. Cu variabila goală, Vite redirecționează cererile relative `/api` către API-ul local, implicit pe portul 3001.

Pentru un frontend pe Vercel, setează pe backend `CORS_ORIGIN` la originea HTTPS exactă a frontendului. Configurează găzduirea frontendului să servească `index.html` și pe rutele aplicației, inclusiv `/admin` și `/programare/:token`. Setează `VITE_BARBER_PHONE` la numărul internațional al salonului.

## Contract REST

| Operațiune | Rută |
|---|---|
| Servicii active | `GET /api/services` |
| Disponibilitatea unei zile sau a unei luni | `GET /api/availability?date=YYYY-MM-DD` sau `GET /api/availability?month=YYYY-MM` |
| Rezervare, consultare și anulare de către client | `POST /api/bookings`, `GET /api/bookings/:token`, `POST /api/bookings/:token/cancel` |
| Autentificare și verificarea sesiunii | `POST /api/admin/login`, `GET /api/admin/session` |
| Agenda zilnică și indicatorii de activitate | `GET /api/admin/agenda?date=YYYY-MM-DD` |
| Adăugare și editare din agendă | `POST /api/admin/bookings`, `PATCH /api/admin/bookings/:id` |
| Blocarea unei zile sau a mai multor zile | `POST /api/admin/block-day`, `POST /api/admin/block-days-bulk` |
| Blocarea unor ore | `POST /api/admin/block-slots` |
| Reactivarea unei zile sau a unei ore | `DELETE /api/admin/blocked-days/:date`, `DELETE /api/admin/blocked-slots` |
| Actualizarea mesajului sau a confirmării de contact | `PATCH /api/admin/bookings/:id/notification` |

Cererile de administrare folosesc antetul `Authorization: Bearer <JWT>`. Autentificarea primește `{ "password": "..." }` și returnează `{ "token": "..." }`. Cererea de rezervare primește `serviceId`, `date`, `time`, `clientName`, `clientPhone` și, opțional, `notes`.

Blocarea rapidă a unei zile primește `{ date, reason, confirmedClientIds }`. Blocarea orelor primește și `times`. Dacă mai există clienți de contactat, răspunsul `409 CONTACT_REQUIRED` include lista curentă în `affectedBookings`. Pentru reluare, transmite ID-urile programărilor ai căror clienți au fost contactați. Pentru reactivarea unei ore, trimite `{ date, time }` în corpul cererii `DELETE`. Actualizarea notificării primește `notified` și/sau `notification_message`.

Linkul clientului permite anularea cu strict mai mult de două ore înainte. La exact două ore sau mai puțin, API-ul returnează `403 Forbidden` cu mesajul `Scrie-i frizerului`. Rutele folosite de versiunile anterioare ale frontendului rămân disponibile pentru aceeași operațiune.
