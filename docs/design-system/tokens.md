# Design system: tokens, temas y accesibilidad

Qué tokens hay, cuál usar en cada caso, y por qué la paleta tiene los valores
que tiene.

El código: `src/shared/constants/theme.ts` (los tokens),
`src/shared/hooks/use-theme.ts` (acceso), `src/shared/lib/contrast.ts` (la
aritmética), `src/app/playground.tsx` (la galería viva).

---

## 1. La regla

> **Un componente pide para qué es el color, nunca qué color es.**

`theme.danger` sigue funcionando cuando el rojo cambie. `#ef4444` hay que ir a
buscarlo a dieciocho archivos. Ese es todo el intercambio, y es la razón por la
que esta semana existe.

```tsx
// Así
const theme = useTheme();
<View style={{ backgroundColor: theme.brand }} />
<ThemedText themeColor="dangerText">No pudimos guardarlo</ThemedText>

// Así no
<View style={{ backgroundColor: "#2563eb" }} />
<ThemedText style={{ color: "#ef4444" }}>No pudimos guardarlo</ThemedText>
```

`ThemedText` acepta cualquier token por nombre (`themeColor`), así que para
texto casi nunca hace falta tocar `useTheme` a mano.

---

## 2. Color

Los nombres dicen el papel, no el tono. La distinción que más se usa:

| Token | Para qué | Nota |
| --- | --- | --- |
| `brand` | **Relleno** con algo escrito encima: botones, chips activos | |
| `brandPressed` | El mismo relleno, pulsado | |
| `onBrand` | Texto e iconos sobre `brand` | |
| `onBrandMuted` | Texto secundario sobre `brandPressed` | Horas, "visto" |
| `brandText` | Texto **en la página** con color de marca: enlaces, botones ghost | Más oscuro en claro |
| `brandAccent` | Identidad, **solo decoración**: puntos, pines, spinners | No llega a AA para texto |
| `danger` / `dangerPressed` / `onDanger` | Relleno destructivo y su texto | |
| `dangerText` | Texto de error en la página o en una tarjeta | |
| `warningText`, `successText` | Avisos y confirmaciones | |
| `border` | Hairlines y bordes de input en reposo | Decorativo |
| `text`, `textSecondary`, `background`, `backgroundElement`, `backgroundSelected` | Superficies y texto neutros | |

### Por qué hay `brand` *y* `brandText` *y* `brandAccent`

Porque un relleno y una palabra no tienen el mismo trabajo:

- El contraste de un **relleno** se mide contra **su propia etiqueta**. Por eso
  `brand`, `brandPressed`, `onBrand` y `onDanger` son **idénticos en los dos
  temas**: un botón tiene que parecer un botón.
- El contraste de un **texto** se mide contra **la página**, que cambia con el
  tema. Por eso `brandText`, `dangerText`, `warningText` y `successText` se
  aclaran en modo oscuro.
- `brandAccent` es el azul de identidad `#3c87f7`. Mide **3,50:1** contra
  blanco, que no llega a AA para texto. Se queda porque es la marca, y se usa
  solo donde no hay palabras encima.

---

## 3. Lo que encontró la medición

Escribir `contrast.ts` y el test que lo aplica destapó tres pares que llevaban
meses enviándose **por debajo de AA**:

| Dónde | Medía | Hace falta |
| --- | --- | --- |
| Etiqueta blanca del botón primario sobre `#3c87f7` | **3,50:1** | 4,5:1 |
| Enlaces y botones ghost: `#3c87f7` sobre blanco | **3,50:1** | 4,5:1 |
| Etiqueta blanca del botón destructivo sobre `#ef4444` | **3,76:1** | 4,5:1 |

Y una cuarta, al revés: el chip de hora seleccionado pintaba texto **negro**
sobre azul en modo oscuro (`themeColor="background"`), que daba 6:1 por
accidente mientras el modo claro daba 3,5:1. Ahora los dos usan `onBrand`.

> **Esto cambia cómo se ven los botones.** El relleno primario pasa de
> `#3c87f7` a `#2563eb`, un azul de la misma familia pero más profundo. Era eso
> o dejar la etiqueta por debajo del mínimo legible.

El test también mide contra la **tarjeta** (`backgroundElement`), no solo
contra el fondo, porque ahí es donde el texto vive de verdad. Varios candidatos
pasaban sobre blanco y fallaban sobre tarjeta: `#dc2626` daba 4,25:1 y por eso
`dangerText` acabó siendo `#b91c1c`.

---

## 4. Tipografía, espaciado, radios

```ts
Typography.title      // 34/40, 700
Typography.subtitle   // 24/32, 600
Typography.body       // 16/24, 500
Typography.small      // 14/20, 500
Typography.smallBold  // 14/20, 700
Typography.caption    // 12/16, 500

Spacing.half one two three four five six   // 2 4 8 16 24 32 64
Radius.sm md lg full                       // 8 12 16 999
```

`ThemedText` renderiza la escala (`type="title"`, `type="small"`…). Una
pantalla que escribe `fontSize: 34` a mano es cómo la escala deja de significar
nada; si hace falta un tamaño que no está, se añade aquí.

> `title` era 48 y ahora es **34**. No es un cambio de diseño: las pantallas ya
> lo sobrescribían a 34 una por una, así que el token se puso donde la app
> estaba de verdad.

---

## 5. Temas

```
preferencia (store) + ajuste del SO -> useResolvedColorScheme() -> useTheme()
```

La preferencia es `system | light | dark`, vive en `useUIStore` y **se
persiste**: un switch que se olvida al reiniciar es un switch que no funciona.
Se guarda en un archivo normal (`shared/lib/device-preferences.ts`), no en
`expo-secure-store`, que es el keystore y es para los tokens de sesión.

El control está en **Perfil → Apariencia** y en el playground.

> La lectura del disco es asíncrona, así que el primer frame se pinta con el
> tema por defecto y se repinta al llegar la preferencia. En un arranque en
> frío el splash lo tapa; en una recarga de desarrollo, que se salta el
> splash, el parpadeo se ve. Quitarlo del todo significaría bloquear el primer
> render en I/O de archivo, que es peor trato que un frame del fondo
> equivocado.

---

## 6. Accesibilidad

Lo que el kit garantiza:

- **`Button`** — `accessibilityRole="button"`, el label como nombre accesible,
  y `accessibilityState` con `disabled` **y** `busy`. Un botón cargando no está
  roto, está trabajando, y suenan distinto.
- **`TextInput`** — la etiqueta visible es también el nombre accesible, el
  error gana al helper como `accessibilityHint`, el mensaje de error se anuncia
  como región viva, y el ojo de la contraseña tiene nombre propio. Un icono sin
  etiqueta se anuncia como "botón" y nada más: es el fallo de accesibilidad más
  común que existe.
- **`ThemeSwitch`** — `radiogroup` con `radio`s dentro y `selected` en cada uno.
  El color no puede llevar la información solo.
- **El punto de no leído** del chat lleva `accessibilityLabel`, por lo mismo.

Y lo que mantiene todo esto honesto:
`__tests__/shared/lib/contrast.test.ts` recorre **cada par token/superficie en
los dos temas** y falla si alguno baja de AA. No es una auditoría que alguien
hizo una vez, es una regla que rompe la build la próxima vez que un color se
mueva por estética.

---

## 7. La galería

`/playground` (ruta de desarrollo) muestra los tokens vivos: cada ficha de
color con **su ratio medido al lado**, la escala tipográfica, el espaciado, los
radios y el kit entero. Arriba está el switch de tema, y esa es su gracia: todo
lo de debajo se repinta al cambiarlo, así que **algo que no cambie de color es
algo con un color escrito a mano**.

---

## 8. Lo que no está

- **Elevación y sombras.** La app no usa ninguna todavía; un token que nadie
  gasta es un token que se queda desactualizado.
- **Tokens de movimiento.** Las animaciones viven en el splash y poco más.
- **El gradiente del splash** (`animated-icon.tsx`) es el único hex fuera del
  archivo de tokens, a propósito: tiene que coincidir byte a byte con el
  `backgroundColor` nativo de `app.json` o el relevo entre los dos parpadea. Es
  configuración compartida con nativo, no un color de tema.
- **Densidad / tamaños de toque.** El mínimo de 44×44 no está comprobado por
  ninguna prueba; sería el siguiente paso natural de accesibilidad.
