# Requerimiento: Handheld móvil para captura de códigos de barras y etiquetas

## Objetivo

Crear una nueva funcionalidad dentro de `frontend-customer` orientada principalmente al uso desde **smartphones**, permitiendo utilizar el dispositivo móvil como un handheld para capturar códigos mediante la cámara.

El flujo permitirá:

1. Activar la cámara del smartphone.
2. Capturar el código correspondiente al campo **Producto**.
3. Mostrar el valor capturado en pantalla.
4. Activar nuevamente la cámara.
5. Capturar el código correspondiente al campo **Etiqueta**.
6. Mostrar el valor capturado en pantalla.
7. Permitir revisar ambos valores.
8. Disponer de un botón **Sincronizar**, cuya implementación quedará preparada como `TODO`.

---

## 1. Análisis previo obligatorio

Antes de implementar cambios:

- Analizar la estructura actual de `frontend-customer`.
- Identificar:
  - Framework y versión utilizados.
  - Sistema de routing.
  - Sistema de componentes/UI utilizado.
  - Convenciones existentes.
  - Servicios disponibles.
  - Manejo actual de formularios.
  - Manejo de responsive design.
  - Dependencias relacionadas con cámara, barcode scanning o QR.
- Reutilizar componentes, estilos, servicios y patrones existentes siempre que sea posible.
- No introducir una nueva librería si el proyecto ya dispone de una solución equivalente.
- Si es necesario agregar una dependencia para lectura de códigos, seleccionar una solución adecuada para aplicaciones web móviles y justificar brevemente la elección.

### Instrucción para Copilot Agent

**No empieces a programar inmediatamente. Primero inspecciona el proyecto y determina cómo está construido `frontend-customer`, qué librerías existen actualmente y cuál es la mejor estrategia para implementar el scanner. Después presenta brevemente el plan y ejecuta la implementación.**

---

# 2. Nueva categoría / funcionalidad

Crear una nueva sección dentro de `frontend-customer` dedicada al uso del smartphone como handheld.

La funcionalidad debe estar diseñada **mobile-first**, pero debe continuar funcionando correctamente en desktop para facilitar pruebas y mantenimiento.

La pantalla debe tener como concepto principal:

**Captura de Producto → Captura de Etiqueta → Sincronización**

---

# 3. Flujo de usuario

## Paso 1 — Producto

Mostrar una sección claramente identificada como:

**Producto**

Debe contener:

- Campo/texto donde se muestre el código capturado.
- Botón principal:

**Escanear producto**

Al presionarlo:

1. Solicitar permiso para utilizar la cámara si todavía no fue concedido.
2. Abrir la interfaz de scanner.
3. Activar la cámara trasera del dispositivo preferentemente.
4. Detectar automáticamente el código.
5. Al detectar un código válido:
   - detener la lectura;
   - cerrar o minimizar el scanner;
   - colocar el valor capturado en el campo `producto`;
   - mostrar visualmente que la captura fue exitosa.

Debe existir también una alternativa para introducir el código manualmente.

---

# 4. Captura de Etiqueta

Una vez capturado el producto, permitir capturar la etiqueta.

Mostrar una sección:

**Etiqueta**

Debe contener:

- Campo/texto donde se muestre el código capturado.
- Botón:

**Escanear etiqueta**

El comportamiento debe ser equivalente al del producto:

1. Activar la cámara.
2. Utilizar preferentemente la cámara trasera.
3. Detectar automáticamente el código.
4. Detener el scanner después de una captura válida.
5. Guardar el valor en el campo `etiqueta`.
6. Mostrar visualmente que la captura fue exitosa.

También debe ser posible introducir el valor manualmente.

---

# 5. Códigos soportados

La implementación debe procurar soportar la mayor cantidad posible de formatos habituales.

Como mínimo evaluar soporte para:

- EAN-13
- EAN-8
- UPC-A
- UPC-E
- Code 128
- Code 39
- ITF
- QR Code

La solución debe utilizar las capacidades disponibles del navegador y de la librería seleccionada para maximizar la compatibilidad.

No asumir que todos los dispositivos soportan exactamente los mismos formatos.

---

# 6. Cámara y compatibilidad móvil

La funcionalidad debe estar optimizada para smartphones Android y iOS.

Considerar especialmente:

- `getUserMedia`
- permisos de cámara.
- HTTPS requerido por los navegadores para acceso a cámara.
- cámara trasera mediante `facingMode: environment`.
- diferentes resoluciones de cámara.
- orientación vertical/horizontal.
- Safari en iOS.
- Chrome en Android.
- dispositivos con múltiples cámaras.
- pérdida del permiso de cámara.
- cámara no disponible.
- navegador incompatible.
- usuario que rechaza el permiso.
- cambio de aplicación o pérdida temporal de la cámara.
- cierre del scanner.
- cleanup correcto del `MediaStream`.

Evitar mantener la cámara activa cuando no se está realizando una captura.

---

# 7. UI/UX

Crear una interfaz **mobile-first**, moderna y atractiva, pensada para utilizarse rápidamente con una sola mano.

La pantalla debe priorizar:

- botones grandes.
- áreas táctiles cómodas.
- buena legibilidad.
- alto contraste.
- feedback visual inmediato.
- mínimo número de pasos.
- evitar elementos innecesarios.
- diseño responsive.

Proponer una experiencia similar a un handheld profesional.

### Estado inicial

Mostrar:

**Capturar producto**

y posteriormente:

**Capturar etiqueta**

### Durante el escaneo

Mostrar una interfaz de scanner con:

- preview de cámara.
- área central de captura.
- guía visual para posicionar el código.
- indicador de que el scanner está activo.
- botón para cancelar/cerrar.
- mensaje breve indicando qué debe hacer el usuario.

Ejemplo:

> Apunta la cámara al código de barras.

### Después de capturar

Mostrar claramente:

**✓ Producto capturado**

o

**✓ Etiqueta capturada**

y el valor obtenido.

---

# 8. Estados del componente

El componente debe manejar explícitamente al menos estos estados:

- `idle`
- `requesting-camera-permission`
- `scanning-product`
- `product-captured`
- `scanning-label`
- `label-captured`
- `ready-to-sync`
- `camera-error`
- `scanner-error`

Evitar que el usuario pueda iniciar simultáneamente dos procesos de escaneo.

---

# 9. Validaciones

Validar que:

- Producto no esté vacío antes de permitir la sincronización.
- Etiqueta no esté vacía antes de permitir la sincronización.
- Los valores capturados sean strings válidos.
- No se capture accidentalmente el mismo evento múltiples veces.
- Una captura válida detenga el scanner.
- El usuario pueda volver a escanear un valor si fue incorrecto.

Agregar una opción clara:

**Volver a escanear**

para Producto y Etiqueta.

---

# 10. Modelo de datos

Crear una estructura similar a:

```typescript
{
  producto: string | null;
  etiqueta: string | null;
}
```

Mantener esta estructura preparada para posteriormente integrarla con un servicio/API de sincronización.

No implementar todavía la llamada al backend.

---

# 11. Botón Sincronizar

Agregar al final un botón principal:

**Sincronizar**

El botón debe:

- permanecer deshabilitado hasta que Producto y Etiqueta tengan valores válidos;
- mostrar claramente cuándo está habilitado;
- tener un estado visual de procesamiento preparado;
- contener un `TODO` para la futura integración con backend.

Ejemplo conceptual:

```typescript
sync(): void {
  // TODO: Integrar endpoint de sincronización.
}
```

No crear endpoints ni modificar el backend en esta tarea.

---

# 12. Manejo de errores

Mostrar mensajes comprensibles para el usuario.

### Permiso rechazado

> No tenemos permiso para utilizar la cámara. Habilita el acceso a la cámara desde la configuración del navegador.

### Cámara no disponible

> No fue posible acceder a la cámara de este dispositivo.

### Código no detectado

> No pudimos detectar el código. Acerca o aleja el teléfono e inténtalo nuevamente.

### Scanner no compatible

> Este navegador no soporta la lectura de códigos mediante cámara. Puedes introducir el código manualmente.

No mostrar errores técnicos, stack traces ni mensajes internos del framework.

---

# 13. Accesibilidad

Considerar:

- labels correctamente asociados.
- navegación mediante teclado cuando se utilice desde desktop.
- contraste adecuado.
- `aria-label` en botones de iconos.
- feedback visual y textual.
- no depender exclusivamente del color para indicar estados.

---

# 14. Arquitectura

Mantener separación de responsabilidades.

Idealmente separar:

- componente de pantalla handheld.
- componente de scanner/cámara.
- servicio o utilidad responsable de la lectura de códigos.
- modelo/interface de captura.
- lógica futura de sincronización.

El componente scanner debe ser reutilizable para:

```text
scanProduct()
scanLabel()
```

evitando duplicar la lógica de acceso a cámara.

---

# 15. Consideraciones técnicas

La implementación debe:

- evitar fugas de memoria.
- liberar correctamente los tracks de `MediaStream`.
- detener la cámara cuando el componente sea destruido.
- evitar múltiples instancias de cámara.
- manejar correctamente navegación entre rutas.
- funcionar correctamente después de cerrar y volver a abrir el scanner.
- evitar múltiples capturas del mismo código provocadas por varios frames consecutivos.

Si se utiliza una librería externa, encapsular su implementación para que el resto de la aplicación no dependa directamente de ella.

---

# 16. Responsive Design

Crear breakpoints apropiados para:

- smartphone pequeño.
- smartphone estándar.
- tablet.
- desktop.

En smartphones la interfaz debe ocupar prácticamente todo el viewport disponible.

Los controles principales deben ser suficientemente grandes para interacción táctil.

---

# 17. Entregables

Implementar:

- Nueva categoría/sección dentro de `frontend-customer`.
- Pantalla handheld mobile-first.
- Captura de Producto mediante cámara.
- Captura de Etiqueta mediante cámara.
- Entrada manual alternativa.
- Soporte para códigos de barras y QR cuando la tecnología seleccionada lo permita.
- Manejo de permisos de cámara.
- Manejo de errores.
- Estados visuales del scanner.
- Botón "Volver a escanear".
- Botón "Sincronizar".
- `TODO` para integración futura con backend.
- Diseño responsive.
- Código limpio y reutilizable.

---

# 18. Criterios de aceptación

## Producto

- [ ] El usuario puede abrir el scanner desde "Escanear producto".
- [ ] El navegador solicita permiso de cámara cuando corresponde.
- [ ] Se utiliza preferentemente la cámara trasera.
- [ ] Se puede detectar un código válido.
- [ ] El código detectado se guarda en `producto`.
- [ ] El scanner se detiene después de una captura exitosa.
- [ ] El usuario puede volver a escanear.
- [ ] El usuario puede introducir el código manualmente.

## Etiqueta

- [ ] El usuario puede abrir el scanner desde "Escanear etiqueta".
- [ ] Se puede detectar un código válido.
- [ ] El código detectado se guarda en `etiqueta`.
- [ ] El scanner se detiene después de una captura exitosa.
- [ ] El usuario puede volver a escanear.
- [ ] El usuario puede introducir el código manualmente.

## Sincronización

- [ ] El botón "Sincronizar" está deshabilitado cuando falta Producto o Etiqueta.
- [ ] Se habilita cuando ambos valores son válidos.
- [ ] El botón contiene la implementación preparada para un futuro endpoint.
- [ ] No se realiza ninguna llamada real al backend en esta etapa.

## Compatibilidad

- [ ] La interfaz funciona correctamente en Android.
- [ ] La interfaz funciona correctamente en iOS/Safari dentro de las limitaciones del navegador.
- [ ] La interfaz funciona correctamente en Chrome móvil.
- [ ] Se maneja correctamente el rechazo de permisos.
- [ ] Se maneja correctamente la ausencia de cámara.
- [ ] La cámara se libera correctamente al cerrar el scanner.

## UX

- [ ] La pantalla está diseñada mobile-first.
- [ ] Los botones son cómodos para interacción táctil.
- [ ] El flujo requiere la menor cantidad posible de pasos.
- [ ] El usuario siempre sabe si está capturando Producto o Etiqueta.
- [ ] Los errores son comprensibles para usuarios no técnicos.

---

# 19. Referencia visual del flujo

## Pantalla principal

```text
┌──────────────────────────┐
│       HANDHELD           │
│                          │
│ Producto                 │
│ ┌──────────────────────┐ │
│ │ 7501234567890        │ │
│ └──────────────────────┘ │
│ [ 📷 Escanear producto ] │
│                          │
│ ✓ Producto capturado     │
│                          │
│ Etiqueta                 │
│ ┌──────────────────────┐ │
│ │ 123456789            │ │
│ └──────────────────────┘ │
│ [ 📷 Escanear etiqueta ] │
│                          │
│ ┌──────────────────────┐ │
│ │     SINCRONIZAR      │ │
│ └──────────────────────┘ │
└──────────────────────────┘
```

## Pantalla de scanner

```text
┌──────────────────────────┐
│ ← Escanear PRODUCTO      │
│                          │
│                          │
│       ┌──────────┐       │
│       │          │       │
│       │  CÓDIGO  │       │
│       │          │       │
│       └──────────┘       │
│                          │
│ Apunta al código         │
│ de barras                │
│                          │
│         [Cancelar]       │
└──────────────────────────┘
```

# 20. Regla final de implementación

Priorizar una solución robusta y mantenible sobre una implementación rápida.

Antes de agregar dependencias o modificar la arquitectura:

1. Inspeccionar el proyecto.
2. Identificar las tecnologías y patrones existentes.
3. Determinar la mejor solución para lectura de códigos en cámara.
4. Implementar reutilizando lo existente.
5. Verificar que la cámara se libere correctamente.
6. Ejecutar lint/build/tests disponibles.
7. Corregir errores introducidos por la implementación.
8. Resumir al final los archivos modificados, dependencias agregadas y cualquier consideración necesaria para probar la funcionalidad en dispositivos móviles.

No implementar todavía ninguna integración con backend para la acción **Sincronizar**.
