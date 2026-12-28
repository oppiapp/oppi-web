# oppi · web (oppiapp.com)

Landing de oppi para negocios y profesionales independientes. Sitio estático: HTML, CSS y JS sin dependencias ni build.

```
solve-web/
├── index.html      # contenido de la landing
├── styles.css      # estilos (paleta y degradado del manual de marca)
├── main.js         # contacto, tiendas, menú, pestañas y animaciones
└── assets/
    ├── brand/      # logos oficiales (copiados de solve-app/assets/oppi/brand) y favicons
    └── img/        # ilustraciones de la app
```

## Antes de publicar

En `main.js`, objeto `CONFIG`:

- `whatsapp`: número de soporte (`595986180662`).
- `email`: `soporte@oppiapp.com`. Confirmá que la casilla exista.
- `appStore` / `googlePlay`: cuando la app esté publicada, pegá los links y la página los muestra sola.

Los números del mockup del teléfono y del panel de estadísticas son de ejemplo (el panel lo dice).

## Probar en local

```bash
cd solve-web && python3 -m http.server 4173
```

Abrí http://localhost:4173.

## Deploy en oppiapp.com

Recomendado: **Cloudflare Pages** (gratis, CDN, HTTPS automático). Vercel o Netlify sirven igual.

1. Subí esta carpeta a un repositorio de GitHub (por ejemplo `oppi-web`).
2. En Cloudflare → Workers & Pages → Create → Pages → conectá el repo.
   - Framework preset: *None*
   - Build command: *(vacío)*
   - Build output directory: `/`
3. En el proyecto → Custom domains → agregá `oppiapp.com` y `www.oppiapp.com`.
4. DNS:
   - Si el dominio ya está en Cloudflare, los registros se crean solos.
   - Si no, en tu proveedor del dominio: `CNAME www → <proyecto>.pages.dev`, y para el dominio raíz usá un registro ALIAS/ANAME (o pasá los nameservers a Cloudflare, que es lo más simple).

**Importante:** no toques el registro de `app.oppiapp.com`. Lo usa el backend para los links compartidos (`/n/…`, `/p/…`, `/colaborador/…`) y los archivos de apertura de la app (`.well-known`). Esta web solo ocupa `oppiapp.com` y `www`.

Cada push a `main` se publica solo.

## Próximo paso: panel web para negocios y profesionales

Pendiente: login y las estadísticas que ya existen en la app (facturado, ticket promedio, ocupación, recurrentes, rendimiento por profesional y por servicio, propinas), consumiendo los mismos endpoints del backend. Iría en un subdominio propio (por ejemplo `panel.oppiapp.com`), con un botón "Ingresar" en esta landing.
