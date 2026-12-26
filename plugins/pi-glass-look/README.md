# Glass look

Viste todo Pi de vidrio. Lo que flota (menús, ventanas, el campo de escribir, la cabecera de un chat) deja ver apenas lo que tiene detrás, esmerilado. **Es una forma, no una paleta**: los colores son los del look que tengas, el de Pi o el de RAM4 con cualquiera de sus paletas. El vidrio solo pone luz, sombra y el canto.

**Viene apagado**: se enciende en Plugins. Vale para todas las personas de ese Pi.

## El ajuste

En tus Preferencias, debajo de Tema, **Vidrio**:

- **Automático**, el de fábrica. Si deslizar un chat se pone lento y sigue lento, el campo de escribir y la cabecera pasan a ser firmes; a los 20 segundos el vidrio vuelve. Si hizo falta sacarlo otra vez enseguida, descansa el doble. Un tirón suelto no cuenta, ni que el navegador dibuje menos cuadros para ahorrar batería. En un chat con código pasa antes, porque es lo más pesado de deslizar. Los menús y las ventanas siguen siendo de vidrio.
- **Completo**. Todo el vidrio, siempre.
- **Sin transparencia**. Las mismas formas, firmes, sobre un fondo liso.

Si en tu sistema pediste menos transparencia o más contraste, no hay vidrio, diga lo que diga el ajuste. Con menos movimiento, nada rebota.

## Qué se ve distinto en cada navegador

Solo Chrome, Edge y los demás basados en Chromium doblan la luz en el canto. En Safari y Firefox el grosor lo dice el canto: una línea clara donde entra la luz, una banda oscura y un resplandor adentro. En un iPhone el fondo no puede quedar fijo, así que el final del chat se funde en un color liso.

## Con RAM4 look

Encendidos los dos, los colores son los de RAM4 y elegir otra paleta los cambia; también quedan sus íconos, el inicio y el collie mini. De este son las formas redondas, la letra y el vidrio. Al apagarlo, RAM4 vuelve como estaba, sin recargar.

## Cómo está hecho

- `tokens.module.css` no define ningún color: cada pieza de vidrio se tiñe con el que ya tenía en el look (`--glass-own`). `test/look.browser.ts` compara la misma página con el vidrio apagado y prendido, elemento por elemento y en píxeles, y falla si algo cambia de tono.
- **Cuánto deja ver el vidrio** es un solo número, `--glass-through`, en ese archivo: 0,5 es el de fábrica, la mitad que en la 0.1.3; 1 es como aquella y 0, firme. Vale para todas las piezas.
- **Cuánta luz tiene el fondo** es otro, `--glass-ambience`: aclara un poco el fondo del look en cuatro lugares, sin cambiarle el tono. 0 es un fondo liso.
- `npm test` dice si algún texto no se lee sobre el vidrio, con cualquier color detrás y en todas las paletas de RAM4. `THROUGH=0.6 npm test` prueba otro valor.
- `pieces.module.css` viste las piezas. Las nombra por sus marcas `data-` y sus roles, nunca por clases: si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `air.module.css` pone el aire: una sola escala de cinco pasos para todo Pi. Lo resaltado nunca llega al borde de su pieza ni a lo de al lado; una esquina adentro de otra lleva el radio de afuera menos el aire. En el celular cada control tiene 44 px para el dedo, aunque se vea más chico. `test/crowded.browser.ts` lo mide en un Pi lleno.
- `lens.ts` calcula la lente de cada pieza desde su forma, como un filtro SVG. El texto nunca pasa por el filtro. La idea de calcularla y no estirar una imagen es de [shuding/liquid-glass](https://github.com/shuding/liquid-glass) (MIT); el código es propio.
- `place-glass.ts` encuentra las piezas, les pone la lente y al apagar deja la página como estaba.
- `--glass-gain` le da luz a lo que está detrás antes de teñirlo. El navegador la corta en blanco (en claro, en negro), así que el peor contraste no cambia. No le agrega color.
- `budget.ts` decide cuándo Automático baja un escalón y cuándo vuelve a subir.
- La barra y los paneles no llevan filtro: detrás solo tienen las luces, que no se mueven. Son translúcidos y se pintan una vez; con filtro eran casi todo el costo.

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

El código es MIT, como el repo. La letra es Inter, OFL (`assets/fonts/LICENSE-Inter`); en una Mac o un iPhone se usa la del sistema.
