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

Se publica con **GitHub Pages** desde la rama `main`, carpeta raíz. Cada push a `main` se publica solo en 1 o 2 minutos.

- `CNAME` tiene `oppiapp.com`: no lo borres.
- `.nojekyll` hace que GitHub sirva los archivos tal cual.
- Los DNS están en Cloudflare y ya apuntan a GitHub Pages (185.199.108–111.153), así que no hace falta cambiarlos.

**Importante:** no toques el registro de `app.oppiapp.com`. Lo usa el backend para los links compartidos (`/n/…`, `/p/…`, `/colaborador/…`) y los archivos de apertura de la app (`.well-known`). Esta web solo ocupa `oppiapp.com`.

## Próximo paso: panel web para negocios y profesionales

Pendiente: login y las estadísticas que ya existen en la app (facturado, ticket promedio, ocupación, recurrentes, rendimiento por profesional y por servicio, propinas), consumiendo los mismos endpoints del backend. Iría en un subdominio propio (por ejemplo `panel.oppiapp.com`), con un botón "Ingresar" en esta landing.
