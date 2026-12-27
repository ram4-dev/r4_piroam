# RAM4 look

La marca de RAM4 en Pi: siete paletas, el logo y el collie mini, que cuenta en qué anda el agente. **Nada más**: las formas, la letra, los íconos y el movimiento son de [Glass look](../pi-glass-look/README.md) o, si está apagado, los de Pi.

- **Paletas.** Siete, cada una completa en claro y en oscuro: RAM4, Medianoche, Brasa (cálida), Bosque, Arcade, Tinta y la original de Pi. Cada persona elige la suya en sus Preferencias, debajo de Tema, o con el comando Paleta. Ningún fondo oscuro es negro puro: son grises muy oscuros con un poco del color de su paleta. Los errores siguen en rojo en todas. El logo y el collie no cambian de color: es regla de la marca.
- **El acento.** En la paleta RAM4, el rojo dice lo que te espera y nada más: el correo sin leer y el punto de la bandeja de entrada. «Te espera» sigue amarillo; «Falló» y borrar, coral. Las otras paletas usan su color de acción.
- **Al costado.** Lo que está al lado de la vista principal (la barra, los paneles) tiene un fondo apenas distinto.
- **El mini.** Camina mientras el agente trabaja, duerme cuando un subagente para, queda patas arriba si la sesión falló y olfatea donde no hay nada. Siempre a tamaño entero, y sin fondo: en oscuro lleva un borde claro que sigue su silueta. Con "reducir movimiento" en el sistema, queda quieto.
- **El logo.** En el inicio, sobre la pregunta. En las paletas que no son azules va a una tinta. Su último trazo es la marca de Pi y el ícono de la pestaña.

Vale para todas las personas de ese Pi; la paleta, para cada una. Al apagarlo en Plugins, vuelve el aspecto original. Lo único que guarda es la paleta de cada persona.

## Cómo está hecho

- `palettes.ts` tiene los colores de cada paleta, y nada más los tiene. Para sumar una: su nombre en `PALETTES`, sus colores en `COLORS` y su título en `messages.ts`. `npm test` dice si algún texto no se lee.
- `colors.module.css` pone la paleta sobre los tokens de color de Elanor, así que alcanza también a otros plugins que los usen. Los que tienen colores propios (los tonos de Workspaces) los conservan. Los widgets tampoco cambian: cada uno trae su página.
- `look.module.css` pone el logo y el collie donde Pi tiene un signo propio. Nombra las piezas por el comienzo de sus clases o por sus marcas `data-`. Si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `accent`, en `palettes.ts`, es ese color: se cambia ahí, y otra paleta puede tener el suyo. En la página es `--ram4-accent`; un plugin lo usa con su color de siempre de respaldo.
- `assets/wordmark-*` son el logo a color y a una tinta.
- Pi rechaza un plugin con direcciones `data:` en su CSS: las imágenes van en `assets/`.
- `server.ts` pone la paleta antes del primer dibujo, para que la página no parpadee al cargar.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado. La carpeta madre del clon no puede contener esa instalación.

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check && npm test
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`PI_ROAM_SHOTS` dice dónde van las capturas.

## Licencias

El código es MIT, como el repo. **El logo, el collie y el mini (`assets/*.png`, `assets/*.webp`) son la marca de RAM4 y no están bajo esa licencia.**
