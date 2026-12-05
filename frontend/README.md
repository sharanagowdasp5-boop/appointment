# MediBook frontend

The patient, doctor, and administrator interfaces are in `src/`. This React/Vite app uses the API in `../backend`.

## Local development

```powershell
npm ci
npm run dev
npm run lint
npm run build
```

Leave `VITE_API_URL` blank for the local Vite proxy. Set it to the deployed backend origin in the frontend deployment environment; do not put credentials in frontend environment variables.
