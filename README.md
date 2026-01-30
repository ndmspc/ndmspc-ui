# ndmspc ui

## Setup keycloak

Create file `.env.local` in the project root with the following content:

```
VITE_KEYCLOAK_URL="http://keycloak.127.0.0.1.nip.io:8008"
VITE_KEYCLOAK_REALM="ndmspc-dev"
VITE_KEYCLOAK_CLIENT="ndmspc-dev-client"
```

## Install dependencies

```bash
npm install
```

## Run development server

```bash
npm run dev
```
