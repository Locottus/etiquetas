# Manual de Usuario Final
## Portal Administrator ESL

**Versión:** 1.0  
**Fecha:** 17 de agosto de 2026  
**Audiencia:** administradores, supervisores de tiendas y operadores ESL  
**Producto:** frontend-administrator

---

## 1. Propósito del portal

El Portal Administrator ESL permite administrar el catálogo y la operación de etiquetas electrónicas de precio (ESL), incluyendo:

- Empresas y tiendas locales.
- Stores sincronizadas con ZKONG.
- Productos o items comerciales.
- Etiquetas electrónicas y su estado de sincronización.
- Templates ZKONG y su relación con etiquetas.
- Access Points y asignación de etiquetas.
- Usuarios, roles y vigencia de acceso.
- Credenciales y conexión con ZKONG.
- Consulta inicial del dashboard operativo.

El portal utiliza la empresa y la tienda como contexto operativo. Antes de crear, importar, sincronizar o vincular información, confirme siempre que está trabajando con la empresa y la tienda correctas.

### 1.1 Alcance actual

Las pantallas **Archivos** y **Auditoría** están disponibles en la navegación, pero actualmente son vistas informativas preparadas para futuras funciones. No ofrecen todavía carga de archivos general ni consulta de eventos desde esas pantallas. Las importaciones Excel de productos, etiquetas y bindings se realizan dentro de sus respectivos módulos.

---

## 2. Requisitos de acceso

Antes de comenzar, necesita:

- Una cuenta activa del portal.
- Correo válido y contraseña de al menos 8 caracteres.
- Permisos administrativos para operaciones de configuración, usuarios y sincronización.
- Acceso de red al portal y al backend.
- Credenciales activas de ZKONG cuando vaya a sincronizar, consultar o vincular información.

El portal protege las pantallas internas mediante sesión autenticada. Si la sesión expira o se cierra, deberá iniciar sesión nuevamente.

### 2.1 Roles y responsabilidad operativa

El portal permite marcar un usuario como **Administrador** y asociarlo opcionalmente a una empresa.

- **Administrador:** puede gestionar usuarios, empresas, configuración e información operativa según las políticas del backend.
- **Usuario no administrador:** debe estar asociado a una empresa activa y opera dentro del alcance permitido por su organización.
- **Responsable de tienda:** debe verificar tienda, `storeId`, Access Point y etiquetas antes de sincronizar.

Asigne privilegios administrativos solo a personas que deban cambiar credenciales, crear usuarios o ejecutar operaciones masivas.

---

## 3. Iniciar y cerrar sesión

### 3.1 Iniciar sesión

1. Abra la dirección web del portal.
2. Seleccione el idioma si es necesario.
3. Escriba su **Correo**.
4. Escriba su **Contraseña**.
5. Pulse **Entrar**.
6. Espere a que se abra el **Dashboard ESL**.

El botón **Entrar** permanece deshabilitado mientras el correo o la contraseña no cumplan las validaciones del formulario.

### 3.2 Si el acceso falla

Revise lo siguiente:

- El correo está escrito completo y con formato válido.
- La contraseña tiene al menos 8 caracteres.
- La cuenta está activa y no ha expirado.
- Está conectado a la red corporativa o VPN si es necesario.
- El backend está disponible.

Si el mensaje indica credenciales inválidas, solicite al administrador que confirme la cuenta. No comparta la contraseña por correo, chat ni capturas de pantalla.

### 3.3 Cerrar sesión

1. Pulse **Cerrar sesión** en la esquina superior derecha.
2. El portal volverá a la pantalla de inicio de sesión.

Cierre la sesión al terminar, especialmente en equipos compartidos.

---

## 4. Navegación general

La barra lateral contiene estos módulos:

| Módulo | Uso principal |
|---|---|
| Dashboard | Resumen de etiquetas, tiendas y estados. |
| Etiquetas | Alta, edición, importación, sincronización y vínculo físico ESL. |
| Productos | Catálogo de items, precios, importación y sincronización de items. |
| Templates | Sincronización y bind de templates ZKONG a etiquetas. |
| Tiendas | Administración de tiendas locales asociadas a empresas. |
| Access Points | Consulta de APs y asignación individual o masiva de etiquetas. |
| Empresas | Stores sincronizadas con ZKONG, alta, edición, licencias y baja. |
| Usuarios | Cuentas, roles, empresa, activación y restablecimiento de contraseña. |
| Archivos | Vista reservada para futuras cargas generales. |
| Auditoría | Vista base reservada para futura trazabilidad. |
| Configuración | Credenciales y prueba de conexión ZKONG. |

### 4.1 Elementos comunes

- **Empresa obligatoria:** algunos módulos no permiten operar hasta seleccionar una empresa.
- **Tienda:** limita la información a una sucursal concreta.
- **Botón primario:** ejecuta la acción principal, como crear, guardar o sincronizar.
- **Botón secundario:** consulta, limpia, descarga o prepara información.
- **Botón de peligro/Baja:** realiza una desactivación o desvinculación lógica.
- **Vista previa:** permite revisar un archivo antes de confirmar una importación.
- **Mensajes de estado:** muestran carga, éxito, advertencia o error.
- **Panel lateral:** los formularios de usuarios, stores y licencias se abren como panel desde la derecha.

Los botones se deshabilitan mientras una operación está en curso. Espere a que termine antes de repetirla.

### 4.2 Idioma

El selector **Idioma** permite cambiar entre:

- Español.
- English.
- Français.
- Português.

El cambio afecta las etiquetas generales del portal. Algunos campos operativos de integración, nombres de columnas y mensajes técnicos permanecen en inglés porque corresponden a ZKONG o al formato de datos.

---

## 5. Dashboard

El Dashboard es la vista inicial después del login.

### 5.1 Indicadores

- **Total etiquetas:** cantidad total de etiquetas cargadas.
- **Etiquetas conectadas:** etiquetas con estado `sincronizado`.
- **Tiendas activas:** cantidad de tiendas identificadas en la información de etiquetas.
- **Cambios pendientes:** etiquetas con estado `pendiente`.

### 5.2 Resumen por empresa y tienda

La tabla agrupa las etiquetas por:

- Empresa.
- Tienda.
- Estado.
- Cantidad de etiquetas.

Estados visuales:

- `sincronizado`: operación completada.
- `pendiente`: requiere sincronización o revisión.
- `error`: la última operación reportó un error.

Use este resumen como punto de partida. Para corregir registros, abra **Etiquetas** y filtre por empresa, tienda o estado.

---

## 6. Orden recomendado de puesta en marcha

Para preparar una empresa o tienda nueva, siga este orden:

1. Configure y pruebe la conexión ZKONG en **Configuración**.
2. Sincronice o cree la **Store ZKONG** en **Empresas**.
3. Cree la **Empresa** y la **Tienda local** en caso de que todavía no existan.
4. Verifique que la tienda local tenga relación con la empresa y, cuando aplique, un `zkongStoreId`.
5. Sincronice **Productos** desde ZKONG o cree/importa el catálogo.
6. Sincronice **Access Points** para la empresa y tienda.
7. Sincronice **Etiquetas** desde ZKONG o cárguelas por Excel.
8. Asigne etiquetas a Access Points si la operación lo requiere.
9. Sincronice **Templates** y ejecute el bind template-etiqueta.
10. Verifique estados, mensajes y resultados en **Etiquetas**.

No ejecute bindings antes de comprobar empresa, tienda, `storeId`, `productCode` y `priceTagCode`.

---

## 7. Empresas y Stores ZKONG

La pantalla **Empresas** muestra el registro de stores sincronizadas con ZKONG. Aunque el menú se llama Empresas, esta vista trabaja principalmente con la entidad Store de ZKONG y sus datos remotos.

### 7.1 Buscar una store

1. Abra **Empresas**.
2. Use el buscador por:
   - Nombre.
   - `externalStoreId`.
   - `storeId`.
3. Revise el contador de resultados.
4. Consulte en cada tarjeta el estado, contacto, teléfono, correo, dirección, merchant y licencia.

### 7.2 Sincronizar empresas desde ZKONG

1. Pulse **Sincronizar empresas desde ZKONG**.
2. Espere a que termine la operación.
3. Revise el número y los datos de stores actualizados.
4. Si falla, vaya a **Configuración** y pruebe las credenciales.

La sincronización requiere una conexión válida con ZKONG.

### 7.3 Crear una Store

1. Pulse **Alta de store**.
2. Complete **Store Name**. Es obligatorio y debe tener al menos dos caracteres.
3. Seleccione **Data Combination**:
   - `0`: sin sincronización comercial.
   - `1`: con sincronización comercial.
4. Complete, si aplica:
   - `External Store ID`.
   - Contacto.
   - Teléfono.
   - Correo.
   - Dirección.
   - Comentario.
5. Pulse **Crear**.

Use nombres y códigos consistentes con la operación de la tienda. Evite crear dos stores para la misma sucursal sin confirmar primero en ZKONG.

### 7.4 Editar una Store

1. Busque la store.
2. Pulse **Editar**.
3. Modifique los datos permitidos.
4. Pulse **Guardar**.

### 7.5 Licencias locales

El botón **Licencias** está disponible cuando la store tiene un registro local sincronizado.

1. Pulse **Licencias**.
2. Active o desactive **Activa**.
3. Defina **Fecha inicio** y **Fecha expiración** si aplica.
4. Compruebe que la expiración no sea anterior al inicio.
5. Pulse **Guardar**.

Si la store no tiene registro local, el botón permanece deshabilitado. Sincronícela primero.

### 7.6 Dar de baja una Store

1. Pulse **Dar de baja** en una store activa.
2. Confirme la operación.
3. Revise que el estado cambie a inactivo.

La baja es una desactivación lógica. No utilice esta acción para corregir datos de una etiqueta o producto.

---

## 8. Tiendas locales

La pantalla **Tiendas** administra las sucursales locales relacionadas con una empresa. Esta entidad es diferente de la Store sincronizada visible en **Empresas**.

### 8.1 Filtrar por empresa

1. Abra **Tiendas**.
2. En **Filtrar por empresa**, seleccione una empresa o **Todas**.
3. Revise los indicadores de total, activas e inactivas.

### 8.2 Crear una tienda local

1. Pulse **Nueva tienda**.
2. Seleccione **Empresa**. Es obligatorio.
3. Escriba **Nombre tienda**. Es obligatorio.
4. Complete opcionalmente:
   - **Código**, por ejemplo `TN-01`.
   - **Dirección**.
5. Pulse **Guardar**.

La tienda local es el contexto utilizado por etiquetas, Access Points y templates. Mantenga una relación clara con la Store correspondiente de ZKONG.

### 8.3 Editar o dar de baja

1. Pulse **Editar** en la fila de la tienda.
2. Modifique los datos y pulse **Guardar**.
3. Para desactivar, pulse **Baja**.

La baja de una tienda local no debe ejecutarse mientras existan operaciones de sincronización o bindings en curso.

---

## 9. Departamentos

Los departamentos organizan la operación interna por empresa.

### 9.1 Crear un departamento

1. Abra **Departamentos**.
2. Pulse **Nuevo departamento**.
3. Escriba **Nombre**. Es obligatorio.
4. Complete **Código** si la organización utiliza códigos internos.
5. Seleccione una **Empresa** o deje **Sin empresa** cuando corresponda.
6. Pulse **Guardar**.

### 9.2 Editar

1. Localice el departamento.
2. Pulse **Editar**.
3. Ajuste nombre, código o empresa.
4. Pulse **Guardar**.

La pantalla permite activar o conservar el estado del registro dentro del formulario. No elimine departamentos usados como referencia en procesos operativos sin coordinarlo con el administrador.

---

## 10. Usuarios

La pantalla **Usuarios** permite administrar cuentas de acceso.

### 10.1 Filtrar usuarios

- Seleccione **Todos los usuarios** para ver el conjunto completo.
- Seleccione una empresa para limitar la lista.
- Use el buscador por correo o empresa.
- El contador junto a cada empresa indica usuarios asociados.
- El punto de color indica si la empresa está activa.

### 10.2 Crear un usuario

1. Pulse **Nuevo usuario**.
2. Complete **Correo** con una dirección válida.
3. Defina **Contraseña** con al menos 8 caracteres.
4. Seleccione **Rol**.
5. Seleccione **Empresa** si el usuario no será global.
6. Defina **Activo**.
7. Active **Administrador** solo si necesita permisos administrativos.
8. Pulse **Crear**.

Recomendación: asocie a cada usuario operativo con la empresa correcta. Use cuentas individuales; no comparta una cuenta entre operadores.

### 10.3 Editar un usuario

1. Pulse el icono de edición en la fila.
2. Modifique rol, empresa, estado activo, administrador o fechas de vigencia.
3. El correo queda bloqueado durante la edición.
4. Pulse **Guardar**.

La contraseña no se cambia desde este formulario.

### 10.4 Restablecer contraseña

1. Pulse el icono de llave del usuario.
2. Confirme el correo mostrado.
3. Escriba la **Nueva contraseña** con al menos 8 caracteres.
4. Pulse **Guardar contraseña**.
5. Informe al usuario por un canal seguro y pídale cambiarla según la política interna.

---

## 11. Productos

El módulo **Productos** administra los items comerciales que se muestran o sincronizan en etiquetas.

### 11.1 Seleccionar contexto

1. Abra **Productos**.
2. Seleccione una **Empresa**. Es obligatorio.
3. Opcionalmente seleccione una **Tienda** para limitar el alcance de la sincronización.
4. La tabla mostrará únicamente items activos de la empresa seleccionada.

### 11.2 Crear un item

1. Pulse **Nuevo item**.
2. Complete **Product Code**. Es obligatorio.
3. Complete, según disponibilidad:
   - Product SKU.
   - BarCode.
   - Item Title.
   - Price.
   - Original Price.
   - Promotion Text.
   - Attr Category.
   - Attr Name.
   - PriceTag BarCode.
4. Pulse **Crear item**.

Use precios con el formato comercial definido por la organización. Verifique que `Product Code` sea consistente con el código que utiliza ZKONG.

### 11.3 Editar o dar de baja

- Pulse **Editar** para cargar el item en el formulario.
- Modifique los datos y pulse **Guardar cambios**.
- Pulse **Baja** para desactivar el item después de confirmar.

La baja no borra físicamente el registro; evita que aparezca como item activo.

### 11.4 Sincronizar items desde ZKONG

1. Seleccione la empresa.
2. Seleccione una tienda si desea limitar el alcance; deje **Todas las tiendas con ZKONG** para el alcance general disponible.
3. Pulse **Sincronizar items desde ZKONG**.
4. Espere el resumen de procesados, creados/actualizados y omitidos.
5. Revise la tabla y el estado de sincronización.

Si falla, confirme credenciales, `zkongStoreId` y la tienda seleccionada.

### 11.5 Exportar items a Excel

1. Seleccione la empresa.
2. Aplique el filtro de búsqueda si desea exportar solo una parte.
3. Pulse **Descargar Excel items**.
4. El navegador descargará un archivo con los items visibles y fecha en el nombre.

Use este archivo como base para corregir o actualizar datos. No cambie los encabezados sin revisar la guía de importación.

### 11.6 Importar items desde Excel o CSV

1. Seleccione una empresa.
2. En **Importación Excel canónica ZKONG**, arrastre el archivo o selecciónelo.
3. Use `.xlsx`, `.xls` o `.csv`.
4. Revise la vista previa y el número de filas válidas.
5. Si existen errores, corrija el archivo y vuelva a cargarlo.
6. Active o desactive **Sincronizar a ZKONG al importar**.
7. Pulse **Importar Excel**.
8. Revise el resumen de procesadas, importadas, sincronizadas, fallidas y omitidas.

Columnas principales aceptadas:

| Columna | Uso |
|---|---|
| `productCode` | Identificador principal del item. |
| `productSku` | SKU interno o comercial. |
| `itemTitle` | Nombre mostrado. |
| `promotionText` | Texto promocional. |
| `originalPrice` | Precio anterior. |
| `price` | Precio actual. |
| `barCode` | Código de barras. |
| `priceTagBarCode` | Código físico de la etiqueta. |
| `zkongStoreId` | Store ID de ZKONG. |
| `syncStatus` | Estado inicial o de operación. |
| `unitName`, `attrCategory`, `attrName` | Atributos ZKONG opcionales. |
| `custFeature1`, `custFeature2` | Campos personalizados opcionales. |

La importación prepara un upsert local: puede crear nuevos items o actualizar registros existentes según las reglas del backend. Antes de activar la sincronización directa, valide precios y códigos.

---

## 12. Etiquetas electrónicas

Este es el módulo principal para alta, importación, sincronización, vínculo y diagnóstico de etiquetas.

### 12.1 Seleccionar empresa

1. Abra **Etiquetas**.
2. Seleccione una **Empresa**.
3. Espere a que carguen tiendas, etiquetas, stores ZKONG y APs.
4. Si no selecciona empresa, las acciones quedan bloqueadas.

### 12.2 Crear una etiqueta

1. Pulse **Nueva etiqueta**.
2. Complete **Product Code**. Es obligatorio.
3. Complete los datos comerciales:
   - Product SKU.
   - BarCode.
   - Item Title.
   - Promotion Text.
   - Original Price.
   - Price.
4. Seleccione **Tienda destino**. Es obligatorio.
5. Revise el **ZKONG Store ID**. Puede completarse automáticamente desde la tienda local.
6. Seleccione **Access Point destino** si ya está disponible.
7. Complete **PriceTag BarCode**, que identifica la etiqueta física.
8. Si es necesario, abra **Atributos opcionales ZKONG**.
9. Pulse **Crear etiqueta**.

### 12.3 Editar una etiqueta

1. Use el buscador o filtros para localizarla.
2. Pulse **Editar**.
3. Cambie datos comerciales, tienda, AP, status o atributos.
4. Pulse **Guardar cambios**.

Las etiquetas que solo existen en ZKONG y aún no están guardadas localmente no se editan directamente. Use primero **Sincronizar local desde ZKONG**.

### 12.4 Estados de etiqueta

| Estado | Significado operativo |
|---|---|
| `pendiente` | Hay datos locales que todavía no se han sincronizado. |
| `sincronizado` | La última sincronización terminó correctamente. |
| `error` | La última operación no se completó; revisar mensaje. |
| `desvinculada` | La etiqueta no está vinculada o fue desasociada. |

El filtro **Incluir desvinculadas** permite mostrar u ocultar etiquetas `desvinculada`.

### 12.5 Filtrar etiquetas

Puede filtrar por:

- Product Code, SKU, Item Title o BarCode.
- Sync Status.
- Tienda.
- Inclusión de desvinculadas.

Pulse **Limpiar filtros** para volver a la lista completa de la empresa.

### 12.6 Sincronizar una etiqueta

1. Localice la fila.
2. Pulse **Sincronizar**.
3. Espere el mensaje de resultado en la fila.
4. Revise el estado y el detalle devuelto.

Compruebe antes `Product Code`, `PriceTag BarCode`, `zkongStoreId` y tienda. Un código incorrecto puede provocar que ZKONG no encuentre el item o la etiqueta.

### 12.7 Diagnosticar una etiqueta

1. Pulse **Diagnosticar** en la fila.
2. Espere la respuesta.
3. Use el mensaje para identificar credenciales, store, item, etiqueta o estado de vínculo.
4. Si necesita soporte, conserve el texto completo y la hora de la operación.

### 12.8 Sincronizar etiquetas locales desde ZKONG

1. Seleccione empresa.
2. Pulse **Sincronizar local desde ZKONG**.
3. Espere el resumen de creadas, actualizadas y omitidas.
4. Revise la lista local.

Use este procedimiento cuando la etiqueta existe en ZKONG pero aún no aparece como registro local.

### 12.9 Sincronización masiva de visibles

1. Seleccione empresa.
2. Aplique filtros para limitar la lista.
3. Compruebe que las etiquetas visibles sean las correctas.
4. Pulse **Sincronizar visibles (masivo)**.
5. Espere a que termine el proceso y revise el estado general.

La acción opera sobre las etiquetas visibles según los filtros actuales. Revise los filtros antes de ejecutarla.

### 12.10 Exportar etiquetas a Excel

1. Seleccione empresa.
2. Aplique filtros si desea exportar un subconjunto.
3. Pulse **Descargar Excel etiquetas**.
4. Guarde el archivo generado y no elimine los encabezados que planea reutilizar.

### 12.11 Importar etiquetas desde Excel o CSV

1. Seleccione la empresa.
2. Arrastre o seleccione un archivo `.xlsx`, `.xls` o `.csv`.
3. Revise los errores y la vista previa.
4. Confirme que los códigos, tienda y precio sean correctos.
5. Pulse **Confirmar importación**.
6. Espere el resultado.

Encabezados recomendados:

```text
productCode, productSku, itemTitle, promotionText, originalPrice, price,
barCode, syncStatus, empresa, tienda, zkongStoreId, priceTagBarCode,
unitName, attrCategory, attrName, custFeature1, custFeature2
```

La vista previa muestra las primeras filas válidas. No confirme si hay errores de columnas, product codes vacíos o una tienda incorrecta.

---

## 13. Vinculación física ESL: Bind y Unbind

La sección **Vinculación física ESL** relaciona un producto con una etiqueta física mediante la API de ZKONG.

### 13.1 Datos necesarios

- Store ID de ZKONG.
- Item BarCode o código del producto.
- PriceTag Code de la etiqueta física.
- Shelf Num, opcional.
- AP MAC, opcional.

### 13.2 Bind individual

1. En **Etiquetas**, seleccione una empresa.
2. En **Etiqueta local**, seleccione la etiqueta.
3. Pulse **Autocompletar desde etiqueta** si los datos locales están completos.
4. Revise Store ID, Item BarCode y PriceTag Code.
5. Complete Shelf Num o AP MAC si la operación lo requiere.
6. Pulse **Vincular etiqueta (Bind 4.1)**.
7. Espere el mensaje de confirmación.
8. Revise el historial de relación template-etiqueta cuando aplique.

No repita el bind si el botón indica que la operación aún está ejecutándose.

### 13.3 Unbind individual

1. Seleccione la etiqueta vinculada.
2. Compruebe que Store ID y PriceTag Code sean correctos.
3. Pulse **Desvincular etiqueta (Unbind 4.3)**.
4. Confirme el resultado y revise el estado `desvinculada` si corresponde.

Un unbind puede dejar la etiqueta disponible para un vínculo posterior, pero debe verificarse en ZKONG antes de reutilizarla.

### 13.4 Historial

El historial muestra, cuando existen eventos:

- Fecha.
- Operación.
- Template.
- PriceTag.
- Estado.
- Mensaje del proveedor o error.

Conserve el mensaje completo cuando una operación falle.

---

## 14. Batch Binding masivo por Excel

Batch Binding permite vincular varias parejas producto-etiqueta desde un único archivo.

### 14.1 Preparar el archivo

Columnas obligatorias:

- `productCode`: código del producto.
- `priceTagCode`: código de la etiqueta física.

El `storeId` puede estar en cada fila o definirse una sola vez como **Store ID por defecto**.

Columnas opcionales:

- `storeId`.
- `shelfNum`.
- `apMac`.

Ejemplo:

| productCode | priceTagCode | storeId | shelfNum | apMac |
|---|---|---|---|---|
| 2000123456 | A0A3B807F374 | 1588041156676 | A-01 | A0A3B962E350 |
| 2000123457 | A0A3B807F375 | 1588041156676 | A-02 | A0A3B962E350 |

Aliases aceptados:

- `productCode`: `code`, `itemBarcode`, `barcode`.
- `priceTagCode`: `eslBarcode`, `priceTagBarCode`, `etiqueta`.
- `storeId`: `zkongStoreId`, `store_id`.
- `shelfNum`: `shelf`, `posicion`, `location`.
- `apMac`: `ap_mac`, `accessPoint`.

### 14.2 Ejecutar el lote

1. Seleccione la empresa.
2. Expanda **Batch Binding masivo por Excel**.
3. Si todas las filas pertenecen a la misma store, escriba **Store ID por defecto**.
4. Arrastre o seleccione el archivo.
5. Espere la validación.
6. Revise la vista previa.
7. Corrija errores antes de confirmar.
8. Pulse **Confirmar Binding Masivo**.
9. Espere a que termine el procesamiento secuencial.
10. Revise el resultado por fila.

### 14.3 Resultado del lote

Cada fila puede mostrar:

- **Exitoso:** vínculo completado.
- **Error:** el proveedor rechazó la fila o faltan datos.

La pantalla resume la cantidad exitosa y la cantidad con error. Reintente solo las filas fallidas después de corregir la causa.

### 14.4 Reglas y limitaciones

- Máximo recomendado: 500 filas por archivo.
- El procesamiento es secuencial.
- No existe rollback automático: si falla una fila intermedia, las anteriores pueden haber quedado vinculadas.
- No cierre ni recargue la página mientras el lote está procesándose.
- Valide que no haya códigos duplicados, etiquetas ya vinculadas o Store IDs incorrectos.

### 14.5 Errores frecuentes

| Mensaje o situación | Acción recomendada |
|---|---|
| Falta `productCode` | Complete el código o elimine la fila. |
| Falta `priceTagCode` | Complete el código físico de la etiqueta. |
| Falta `storeId` | Escriba el Store ID por defecto o agréguelo por fila. |
| Etiqueta no disponible | Compruebe si ya está vinculada en ZKONG. |
| Store no encontrada | Revise el `storeId` y las credenciales. |
| Lote con muchos errores | Pruebe primero 5 a 10 filas y corrija el formato. |

---

## 15. Access Points

El módulo permite sincronizar APs y asignar etiquetas a un AP concreto.

### 15.1 Seleccionar empresa y tienda

1. Abra **Access Points**.
2. Seleccione **Empresa**.
3. Seleccione **Tienda**.
4. Se cargarán los APs y etiquetas de esa tienda.

Solo se muestran tiendas locales activas de la empresa seleccionada.

### 15.2 Sincronizar APs desde ZKONG

1. Seleccione empresa y tienda.
2. Pulse **Sincronizar APs desde ZKONG**.
3. Espere el mensaje con la cantidad de APs disponibles.
4. Revise nombre, MAC, estado online, modelo y cantidad de etiquetas.

Si no aparecen APs, confirme que la tienda tenga configuración y dispositivos en ZKONG.

### 15.3 Asignar una etiqueta

1. Seleccione un AP en la tabla.
2. Busque una etiqueta por Product Code, SKU o Item Title.
3. Pulse **Asignar al AP seleccionado**.
4. Active **Sincronizar inmediatamente a ZKONG** si desea ejecutar la sincronización remota en el mismo paso.
5. Espere la confirmación.

### 15.4 Asignación masiva

1. Seleccione un AP.
2. Filtre las etiquetas.
3. Pulse **Seleccionar visibles**.
4. Revise el contador de seleccionadas.
5. Pulse **Asignar seleccionadas**.
6. Revise el resumen `OK` y `Error`.

No use **Seleccionar visibles** sin revisar antes el filtro. La acción puede incluir todas las etiquetas visibles.

---

## 16. Templates ZKONG

Templates define la composición que se enviará a la etiqueta. El flujo guiado evita operar sin empresa, tienda o template local.

### 16.1 Contexto y filtros

1. Seleccione **Empresa**.
2. Seleccione **Tienda**. Es obligatoria para sincronizar y hacer bind.
3. Seleccione el **Tipo template**:
   - `Single product`, scene 1.
   - `Multi-product`, scene 4.
   - `Unbinding`, scene 2.
   - `Broken screen`, scene 3.
   - Todos.

### 16.2 Sincronizar templates

1. Seleccione empresa, tienda y filtro de scene.
2. Pulse **Paso 2: Sincronizar templates desde ZKONG**.
3. Espere el resumen de creados, actualizados y omitidos.
4. Seleccione un template en la tabla local.

También puede pulsar **Validar templates live** para consultar qué devuelve ZKONG en tiempo real con el filtro actual.

### 16.3 Seleccionar template

La tabla muestra:

- Template ID.
- Nombre.
- Tipo o scene.
- Tamaño.
- Categoría.
- Atributo.
- Estado de bind.

Para el flujo de bind solo se admiten templates scene 1 y scene 4.

### 16.4 Ejecutar bind de template

1. Seleccione un template local.
2. Seleccione la etiqueta de destino.
3. Escriba Product Codes separados por comas o pulse **Usar productCode de la etiqueta**.
4. Verifique la cantidad de códigos.
5. Complete PriceTag Code o use el de la etiqueta.
6. Revise el mensaje de reglas.
7. Pulse **Ejecutar bind template-etiqueta (ZKONG)**.
8. Espere la confirmación y revise la etiqueta.

Reglas:

- Scene 1 requiere exactamente 1 Product Code.
- Scene 4 permite entre 1 y 10 Product Codes.
- Scene 2 y scene 3 no se pueden vincular desde este flujo.
- La tienda debe estar seleccionada.
- El template debe existir en la tabla local.
- La etiqueta debe pertenecer al contexto seleccionado.

---

## 17. Configuración de ZKONG

Solo usuarios autorizados deben modificar esta pantalla.

### 17.1 Campos

- **Account:** cuenta de ZKONG.
- **Password:** contraseña de ZKONG.
- **Base URL:** dirección del servicio ZKONG; por defecto se utiliza la URL configurada para la región.
- **Language:** idioma requerido por la integración, por defecto `en`.

### 17.2 Guardar credenciales

1. Abra **Configuración**.
2. Complete o revise los cuatro campos.
3. Pulse **Guardar credenciales**.
4. Espere el mensaje de confirmación.

### 17.3 Probar conexión

1. Complete las credenciales.
2. Pulse **Probar conexión**.
3. Espere el resultado.
4. Continúe con sincronizaciones solo si aparece conexión correcta.

Si falla:

- Revise Account y Password.
- Compruebe Base URL y región.
- Verifique conectividad de red.
- Confirme que la cuenta tenga acceso a las stores.
- No copie las credenciales en tickets o capturas.

---

## 18. Archivos y Auditoría

### 18.1 Archivos

La vista **Archivos** informa que está reservada para cargas seguras de recursos, templates y activos. Para trabajar actualmente con Excel utilice:

- **Productos:** importación de items.
- **Etiquetas:** importación de etiquetas.
- **Batch Binding:** importación de vínculos producto-etiqueta.

### 18.2 Auditoría

La vista **Auditoría** es un módulo base para futuras consultas de cambios, accesos y operaciones críticas. Mientras no tenga tabla de eventos, conserve los mensajes de operación, fecha, usuario y evidencia cuando reporte un incidente.

---

## 19. Buenas prácticas

- Seleccione empresa y tienda antes de revisar o modificar datos.
- Pruebe ZKONG antes de lanzar sincronizaciones masivas.
- Valide una muestra pequeña antes de importar cientos de filas.
- Exporte una copia antes de una actualización masiva.
- No cambie `productCode`, `priceTagBarCode` o `storeId` sin confirmar el impacto.
- No cierre el navegador durante una operación en progreso.
- No ejecute dos veces el mismo batch por temor a que tarde; revise primero el resultado.
- Reintente solo filas fallidas y documente la causa.
- Mantenga cuentas individuales y minimice administradores.
- No comparta credenciales ZKONG.
- Cuando contacte soporte, incluya módulo, empresa, tienda, hora, acción y mensaje de error, pero nunca la contraseña.

---

## 20. Solución de problemas

### No aparecen empresas o tiendas

1. Verifique que la cuenta tenga permisos.
2. Recargue la pantalla.
3. Confirme la conexión del backend.
4. En **Configuración**, pruebe ZKONG.
5. Revise que existan registros activos.

### No puedo crear una etiqueta

1. Seleccione empresa.
2. Verifique que exista una tienda local activa.
3. Complete Product Code y Tienda destino.
4. Revise que el formulario no tenga datos incompatibles.
5. Si la etiqueta existe solo en ZKONG, sincronice primero al entorno local.

### La sincronización falla

1. Pruebe la conexión ZKONG.
2. Confirme Store ID.
3. Confirme Product Code y PriceTag BarCode.
4. Revise que la tienda y AP existan.
5. Use **Diagnosticar** en la etiqueta.

### El template no permite bind

1. Seleccione empresa y tienda.
2. Sincronice templates.
3. Seleccione un template local.
4. Confirme scene 1 o scene 4.
5. Use un Product Code para scene 1.
6. Use máximo 10 Product Codes para scene 4.
7. Seleccione una etiqueta destino.

### El batch muestra errores

1. Revise las filas con error.
2. Compruebe columnas obligatorias.
3. Compruebe Store ID y PriceTag Code.
4. Confirme que la etiqueta no esté vinculada.
5. Corrija el archivo y reintente solo las filas fallidas.

### La tabla no cabe en pantalla

Las tablas utilizan desplazamiento horizontal en pantallas pequeñas. Deslice la tabla lateralmente o gire el dispositivo. En formularios, complete los campos de arriba hacia abajo y espere a que termine la operación antes de cambiar de módulo.

### La sesión se cerró

Vuelva a iniciar sesión. Si sucede repetidamente, informe al administrador indicando hora, navegador y operación que estaba ejecutando.

---

## 21. Información para soporte

En caso de incidencia, comparta:

- Usuario afectado.
- Módulo y pantalla.
- Empresa y tienda seleccionadas.
- Fecha y hora aproximada.
- Acción realizada.
- Product Code, sin incluir contraseñas.
- PriceTag Code, si aplica.
- Mensaje completo mostrado por el portal o ZKONG.
- Archivo de entrada sin credenciales ni información sensible.
- Captura de pantalla, si la política de la organización lo permite.

### Checklist antes de reportar

- [ ] Probé la conexión ZKONG.
- [ ] Confirmé empresa y tienda.
- [ ] Revisé los códigos de producto y etiqueta.
- [ ] Esperé a que terminara la operación.
- [ ] Probé con una sola fila cuando era una importación masiva.
- [ ] Guardé el mensaje de error.

---

## 22. Glosario

| Término | Definición |
|---|---|
| ESL | Electronic Shelf Label, etiqueta electrónica de precio. |
| Product Code | Código del producto o item comercial. |
| Product SKU | Código interno o SKU del producto. |
| PriceTag Code | Código de la etiqueta física ESL. |
| Store ID / `zkongStoreId` | Identificador de tienda dentro de ZKONG. |
| AP / Access Point | Dispositivo que comunica con las etiquetas. |
| Bind | Vincular producto, template y etiqueta. |
| Unbind | Desvincular una etiqueta. |
| Template | Diseño o composición que se muestra en la ESL. |
| Scene | Tipo de template ZKONG. |
| Upsert | Crear si no existe o actualizar si ya existe. |
| Sync | Sincronizar información entre portal y ZKONG. |

---

**Fin del manual**
