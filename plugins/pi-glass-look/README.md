# Glass look

El aspecto de todo Pi: sus formas, su letra, sus íconos, sus botones, el aire entre las cosas y el movimiento. El vidrio va **solo en lo que flota** (la barra, los paneles, el campo de escribir, los menús y las ventanas); lo que se lee va sobre un fondo liso. **No trae colores**: son los del look que tengas, el de Pi o el de RAM4 con cualquiera de sus paletas.

**Viene apagado**: se enciende en Plugins. Vale para todas las personas de ese Pi.

## El ajuste

En tus Preferencias, **Vidrio**:

- **Transparencia**, de 0 a 100. Se ve mientras la mueves, en la página y en una muestra al lado, y se guarda para ti en todos tus equipos. En 0 es sólido, en 15 viene de fábrica y en 100 deja ver tanto del chat como la 0.1.3. En cualquier punto se lee: desde donde una imagen blanca detrás taparía las letras, el vidrio no deja pasar más, solo aclara lo que ya se ve.
- **Ponerlo sólido si va lento**, encendido de fábrica. Si deslizar un chat se pone lento y sigue lento, el campo de escribir y las pestañas quedan firmes; a los 20 segundos el vidrio vuelve. Si hizo falta sacarlo otra vez enseguida, descansa el doble. Un tirón suelto no cuenta, ni que el navegador dibuje menos cuadros para ahorrar batería. Los menús y las ventanas siguen siendo de vidrio.

Quien tenía elegido "Sin transparencia" queda en 0, y quien tenía "Completo", con el segundo apagado.

Si en tu sistema pediste menos transparencia o más contraste, no hay vidrio, diga lo que diga el ajuste, y ahí mismo lo dice. Con menos movimiento, nada rebota.

## En cada navegador

Se ve igual en Safari, Chrome y la app de Mac: ninguna pieza depende de algo que uno solo sepa dibujar. Donde falta una función, como el asiento que se desliza en una elección de pocas, el fondo aparece en su lugar sin moverse.

## Con RAM4 look

Encendidos los dos, los colores, el logo y el collie son los de RAM4, y las formas, estas. Al apagar este, quedan las formas de Pi con la paleta de RAM4, sin recargar.

## Las reglas

- **Tres esquinas**: 10 px lo que se toca, 14 una pieza de la página, 18 lo que flota. Una adentro de otra lleva la de afuera menos el aire. Nada que se toque es redondo del todo: solo un punto o un interruptor.
- **Una línea y una sombra** por pieza. La sombra dice a qué altura está, y nada más la dice.
- **Un peso para lo que se destaca**, 600, y 500 para lo elegido. Nada en cursiva ni en mayúsculas.
- **Un fondo dice dos cosas**: lo elegido y lo que está bajo el mouse. Lo demás se separa con aire.
- **Aire de a 4 px**; entre grupos, el doble o más que adentro.
- **Movimiento** solo donde dice de dónde viene algo, sin rebote, y nunca en lo que se usa todo el día.

## Cómo está hecho

- `tokens.module.css` tiene los números de arriba, y nada más los tiene. No define ningún color: cada pieza se tiñe con el que ya tenía en el look (`--glass-own`). `test/look.browser.ts` mira la página elemento por elemento y falla si aparece un color que no es del look.
- `glass.module.css` es el material: qué flota, y cuánto deja ver. **Es un solo número**, `--glass-through`, que pone el deslizador (`glass-rows.tsx`, `glass-hold.tsx`); `--glass-cap` es el tope que mantiene legible cualquier texto. `npm test` dice si algún texto no se lee, con cualquier color detrás, en todo el recorrido del deslizador y en todas las paletas de RAM4.
- `controls.module.css` viste lo que se toca. Pi usa Elanor, que está hecho sobre [Base UI](https://base-ui.com), así que alcanza con vestir sus piezas: no se reemplaza ninguna.
- `page.module.css` pone el aire y ordena la barra, las pestañas y el campo. En el celular cada control tiene 44 px para el dedo, aunque se vea más chico. `test/crowded.browser.ts` lo mide en un Pi lleno.
- Las hojas nombran las piezas por sus marcas `data-` y sus roles, nunca por clases: si una versión de Pi cambia una, ese detalle vuelve al de Pi y lo demás sigue.
- `icons.module.css` y `assets/icons.svg` los escribe `npm run icons`: los íconos de Pi, dibujados por [Lucide](https://lucide.dev). Pi no les pone nombre, así que cada uno se reconoce por su trazado. `npm run audit` recorre el código de Pi y de los plugins de al lado y dice si falta alguno: conviene correrlo al actualizar Pi.
- Las curvas son resortes de [Motion](https://motion.dev) pasados a CSS: el plugin no carga ninguna librería.
- `place-glass.ts` mide el campo, para que el chat siga por debajo, y al apagar deja la página como estaba.
- `budget.ts` decide cuándo ponerlo sólido y cuándo vuelve. `test/slow-page.ts` lo prueba cuadro por cuadro, con un reloj propio.
- `keep-end.ts` deja al final el chat que Safari abre unos píxeles antes.
- La barra y los paneles no llevan filtro: detrás solo tienen el fondo. Con filtro eran casi todo el costo.

## Desarrollo

Necesita Node 26.15.1 o posterior y un Pi Roam instalado. La carpeta madre del clon no puede contener esa instalación.

```sh
npm ci --ignore-scripts
npm run link-pi -- ~/.local/share/pi/install/current
npm run check && npm test && npm run audit
CHROMIUM_BIN=/ruta/a/chromium npm run test:browser
```

`PI_ROAM_SHOTS` dice dónde van las capturas.

## Licencias

El código es MIT, como el repo. La letra es Inter, OFL (`assets/fonts/LICENSE-Inter`); en una Mac o un iPhone se usa la del sistema. Los íconos son de Lucide, ISC (`assets/LICENSE-Lucide`).
