# MediBook frontend

The patient, doctor, and administrator interfaces are in `src/`. This React/Vite app uses the API in `../backend`.

## Source layout

- `src/api/` contains the shared HTTP client.
- `src/Components/` contains reusable interface components.
- `src/contexts/` and `src/hooks/` contain shared application state and hooks.
- `src/layouts/` contains the application shell.
- `src/Pages/` contains patient, doctor, receptionist, administrator, and public screens, including hospital search and admission booking.
- `src/routes/` contains route definitions and access-based routing.
- `src/services/` contains shared domain utilities and client-side services.
- `src/assets/` contains images, icons, and bundled asset manifests.

## Local development

```powershell
npm ci
npm run dev
npm run lint
npm run build
```

Leave `VITE_API_URL` blank for the local Vite proxy. Set it to the deployed backend origin in the frontend deployment environment; do not put credentials in frontend environment variables.
