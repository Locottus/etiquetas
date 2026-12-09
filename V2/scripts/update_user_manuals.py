from datetime import datetime, timezone
from pathlib import Path
import os
import shutil
import tempfile

from docx import Document


ROOT = Path(__file__).resolve().parents[1]
REVISION = "Actualización operativa verificada - 31 de octubre de 2026"
CATALOG = [
    "Abre Productos para consultar nombre, SKU, GTIN y precio de tu empresa. La cabecera indica el total global; el contador de resultados corresponde a las filas visibles.",
    "Se cargan 50 productos por página. Usa las flechas anterior y siguiente. Buscar consulta todo el catálogo por nombre, SKU o GTIN y vuelve a la primera página; no se limita a los registros visibles.",
    "Para cambiar un precio, escribe el nuevo importe en la ficha y pulsa Guardar precio. Debe ser un número entre 0 y 9.999.999. El botón permanece deshabilitado si no hay un cambio válido o hay una operación en curso.",
    "El precio se guarda en V2 y después se publica y refresca por destino. Revisa Pendientes, Aceptadas por proveedor y Requieren atención. Guardado o aceptación no certifican que la pantalla física ya haya cambiado. Se conservan búsqueda y página tras guardar.",
    "Actualizar etiquetas programa productos con etiquetas vinculadas o pendientes. No elijas fabricante ni conexión. Si no existen destinos elegibles, el portal lo indica: no es una actualización completada.",
]
BINDING = [
    "1. Abre Vinculaciones. Escribe el SKU o GTIN en Capturar producto y pulsa Enter; también puedes elegir un producto del selector.",
    "2. La búsqueda exacta consulta toda la empresa, aunque el código esté fuera de página. Si hay varias coincidencias, identifica primero el producto correcto. Solicita asistencia si el selector no permite distinguirlas.",
    "3. Escribe el código de etiqueta y pulsa Enter. Solo una etiqueta disponible e inequívoca se añade a la selección; también puedes marcar casillas.",
    "4. Selecciona hasta 20 etiquetas. Cambiar de página conserva producto y etiquetas; el contador incluye selecciones fuera de la vista. Limpiar selección elimina todas.",
    "5. Revisa producto, códigos y número de conexiones de destino. Cada etiqueta mantiene su conexión; no se elige fabricante para preparar el lote.",
    "6. Pulsa Vincular etiquetas y revisa cada resultado. Las completadas salen de la selección. No repitas a ciegas una operación pendiente o con resultado desconocido: solicita revisión del administrador.",
]
RESULTS = [
    "Resultados por proveedor muestra una fila por etiqueta y su código de resultado. Un lote puede terminar parcialmente: revisa todas las filas.",
    "Correcta confirma la asociación recibida por V2. Pendiente significa que falta procesar o confirmar el resultado, no un éxito definitivo. Fallida requiere revisar el motivo antes de actuar.",
    "La aceptación del fabricante no prueba actualización visual de la pantalla física. Comprueba precio y diseño durante el piloto de la tienda. Si ya hay otro producto vinculado, desvincula primero mediante la acción autorizada.",
]
FILTERS = [
    "En Productos, Buscar consulta todo el catálogo por nombre, SKU o GTIN. En Etiquetas y Vinculaciones busca códigos y datos de producto, tienda, proveedor o conexión.",
    "Combina proveedor, conexión y estado en las listas de etiquetas. Limpiar filtros borra búsqueda y selectores. Espera al final de la carga antes de actuar.",
    "Usa las flechas de paginación, con 50 filas por página por defecto. El contador de resultados muestra filas visibles, no el total filtrado; la cabecera mantiene el total global de la empresa.",
    "Cambiar de sección restablece los filtros. Guardar o vincular conserva la búsqueda y la página. Cerrar sesión o cambiar de empresa en soporte vacía las selecciones. Si hay cambios concurrentes, vuelve a buscar por código exacto antes de confirmar.",
]
LIMITS = [
    "En producción solo ZKONG dispone de un adaptador real en este proyecto. Otros fabricantes necesitan su adaptador, documentación, credenciales y validación física; un simulador no los certifica.",
    "Asignaciones de plantilla/AP dependen de capacidades y alcance. ZKONG admite la asignación implementada para escena 4 y un producto canónico; combinaciones multiproducto o diferencias remotas se rechazan.",
    "Las colas y respuestas del fabricante no certifican actualización física de pantalla. Un resultado desconocido requiere conciliación, no retry ciego.",
    "El menú Empresas sigue siendo informativo: el alta funcional está en Conexiones de proveedor, donde se crean empresas y sucursales canónicas. El cliente no da de alta productos/etiquetas desde las listas de consulta; usa el canal administrador.",
    "Quedan pendientes el reconocimiento y detalle accionable de alertas, historial completo/exportación de errores de importación, selección individual fijada fuera de página y unificación de idiomas del wizard. Las tablas móviles tienen scroll interno.",
    "La cámara física y el lector handheld requieren validación en el dispositivo y permisos adecuados. Las pruebas de navegador con captura escrita no certifican la cámara.",
    "Las notificaciones por correo usan SES en producción; el flujo de recuperación completo aún requiere una prueba autorizada. Las reglas Prometheus no provisionan automáticamente un receptor externo de alertas.",
]
CUSTOMER = {
    "4.1. Consultar el catálogo": CATALOG,
    "6.1. Vincular con captura manual": BINDING,
    "6.3. Revisar el resultado": RESULTS,
    "8.1. Buscar y filtrar": FILTERS,
}
ADMIN = {
    "4.8. Access points": [
        "Elige empresa, conexión y tienda mapeada. Sincronizar consulta el inventario; los AP desaparecidos se marcan fuera de línea.",
        "Cuando la capacidad de asignación está habilitada, selecciona el access point y las etiquetas de ese destino y confirma. El sistema crea trabajos persistentes por etiqueta; no admite recursos de otra empresa, conexión o tienda.",
        "Revisa resultado y refresco. Un fallo de refresco no deshace una asignación aceptada: no repitas el comando completo si solo falta refrescar. Ante resultado desconocido, consulta/reconcilia antes de repetir. Verifica físicamente durante el piloto.",
    ],
    "4.9. Plantillas": [
        "Elige empresa, conexión y tienda mapeada. Revisa tamaño, resolución, escena y estado; usa filtros y Sincronizar para actualizar el catálogo.",
        "Cuando la capacidad lo permite, selecciona plantilla y etiquetas de ese destino. Se crean asignaciones persistentes; revisa cada resultado y el refresco posterior.",
        "En ZKONG, la asignación implementada requiere escena 4 y un único producto canónico. Se rechazan combinaciones multiproducto y diferencias entre producto remoto y esperado. No se certifican otras escenas ni fabricantes por aparecer en el catálogo.",
        "Ante resultado desconocido, consulta/reconcilia en lugar de reenviar. Verifica físicamente el diseño durante el piloto.",
    ],
    "4.11. Importar productos y etiquetas desde Excel": [
        "Productos usa trabajos asíncronos persistentes; Etiquetas conserva el flujo anterior. Siempre revisa el preview antes de confirmar desde el portal.",
        "1. En Productos elige empresa y sucursal canónica, sin escoger conexión: el servidor resuelve los fabricantes de destino. En Etiquetas sí debes elegir empresa, conexión y tienda mapeada.",
        "2. Descarga la plantilla. Admite .xlsx, .xls o .csv hasta 10 MB. Productos admite por defecto 50.000 filas; etiquetas y endpoints anteriores mantienen por defecto 5.000. El operador puede configurar los límites.",
        "3. Sube el archivo. El portal muestra nombre, estado y progreso del trabajo de preview. Terminar la subida no equivale a terminar el procesamiento. Actualizar estado permite consultar; al volver a la tienda se recupera el historial reciente.",
        "4. Revisa filas, válidas, nuevas, actualizadas, sin cambios y errores. Procesadas/total mide filas válidas; el resumen puede incluir filas inválidas adicionales. Se muestran hasta 200 errores y una muestra, no necesariamente todas las filas.",
        "5. Marca Sincronizar etiquetas si deseas encolar publicación por destino y pulsa Confirmar importación. Se reutiliza el archivo del preview, sin subirlo otra vez. Espera el trabajo de confirmación, no el preview anterior.",
        "6. Revisa creadas, actualizadas, sin cambios y rechazadas. Destinos en cola es trabajo posterior: no prueba publicación terminada ni actualización física. Consulta Operaciones.",
        "Cancelar trabajo detiene bloques futuros, pero NO revierte filas ya guardadas ni publicaciones ya encoladas. Fallos y cancelaciones pueden ser parciales. Reintentar trabajo continúa desde el último bloque confirmado sin reaplicar los anteriores.",
        "Solo hay un trabajo activo por empresa/sucursal. No subas copias mientras se procesa. Si falla el transporte, consulta primero el historial. El archivo de preview expira normalmente tras siete días; después debes generar otro preview.",
        "Productos requiere gtin o sku, nombre/title y precio/price, con los opcionales de la plantilla y encabezados español/inglés. Etiquetas requiere su código. Registrarla localmente no certifica que exista físicamente en la cuenta del fabricante.",
    ],
    "4.12. Actualización de precios": CATALOG[2:] + [
        "Un administrador puede abrir Customer en modo soporte y elegir explícitamente la empresa. Este acceso se audita. Un fallo de fabricante no borra el precio local; revisa el destino fallido, no repitas todos los cambios sin diagnóstico.",
    ],
    "4.13. Operaciones": [
        "Operaciones muestra salud operativa, colas, workers e historial. La salud se actualiza aproximadamente cada 15 segundos con la pestaña visible; Actualizar estado solicita una lectura nueva.",
        "Revisa pendientes, en proceso, fallidos, desconocidos y tiempo vencido en productos, importaciones, recursos, vinculaciones y email. SES está habilitado en producción; una aceptación no confirma la entrega en el buzón.",
        "Los workers muestran estado, heartbeat y último éxito. Desactivado no es fallo; heartbeat prueba vida, no progreso físico. QUEUE_STALLED/WORKER_MISSING requieren al operador. QUEUE_FAILED/WORKER_ERROR requieren revisar el trabajo. OUTCOME_UNKNOWN requiere conciliación antes de repetir.",
        "Los fallos históricos pueden permanecer visibles; no existe reconocimiento de alertas. El historial permite filtrar por empresa, proveedor, texto, estado y fechas, ordenar y paginar. Detalles muestra el alcance; incluye la correlación al reportar una incidencia, sin credenciales.",
        "En móvil, desplaza las tablas horizontalmente dentro de su contenedor. Prometheus requiere configuración operativa y un receptor externo por separado; no activa email de negocio.",
    ],
    "5.2. Productos": CATALOG,
    "5.4. Vincular productos con etiquetas": BINDING + RESULTS,
    "11. Limitaciones conocidas de la versión actual": LIMITS,
}
NOTES = [
    "Revisión 1.2. Estas instrucciones describen el código revisado. La publicación del backend nuevo requiere migración 015 y ventana coordinada para todas las instancias API/workers. El 31/10/2026 RDS seguía en 014: otra instancia conectada bloqueó la migración y el runtime anterior fue restaurado. Confirma la versión desplegada con el operador si una función todavía no aparece.",
    "La revisión utilizó ambos portales reales y PostgreSQL desechable con un adaptador sin tráfico externo. Se comprobaron acceso, páginas/búsqueda, precio, captura escrita, vinculación/desvinculación, importación y salud operativa. No certifica hardware, cámara, SLA remoto ni otros fabricantes.",
    "Al reportar incidencias incluye empresa, tienda, código de producto/etiqueta, hora, acción y código o correlación. No envíes contraseñas ni tokens.",
]


def level(paragraph):
    name = paragraph.style.name
    return int(name.split()[-1]) if name.startswith("Heading ") else None


def replace_section(document, title, content):
    paragraphs = list(document.paragraphs)
    start = next((item for item in paragraphs if item.text == title and level(item)), None)
    if start is None:
        raise ValueError(f"Missing section: {title}")
    end = next((item for item in paragraphs[paragraphs.index(start) + 1:] if level(item) and level(item) <= level(start)), None)
    boundary = end._p if end is not None else document.element.body.sectPr
    element = start._p.getnext()
    while element is not None and element is not boundary:
        following = element.getnext()
        element.getparent().remove(element)
        element = following
    for text in content:
        if end is not None:
            end.insert_paragraph_before(text)
        else:
            document.add_paragraph(text)


def update(filename, sections, backup):
    destination = ROOT / "docs" / filename
    document = Document(destination)
    for title, content in sections.items():
        replace_section(document, title, content)
    if any(item.text == REVISION for item in document.paragraphs):
        replace_section(document, REVISION, NOTES)
    else:
        heading_style = min((item for item in document.paragraphs if level(item)), key=level).style
        document.add_paragraph(REVISION, style=heading_style)
        for text in NOTES:
            document.add_paragraph(text)
    for paragraph in document.paragraphs:
        if "Versión del manual:" in paragraph.text:
            paragraph.text = "Versión del manual: 1.2 · Aplicación: fast-price V2 · Revisado: 31/10/2026"
    document.core_properties.version = "1.2"
    document.core_properties.modified = datetime.now(timezone.utc)
    shutil.copy2(destination, backup / filename)
    temporary = destination.with_suffix(".updating.docx")
    document.save(temporary)
    check = Document(temporary)
    texts = {item.text for item in check.paragraphs}
    assert check.core_properties.version == "1.2" and REVISION in texts
    assert all(text in texts for content in sections.values() for text in content)
    os.replace(temporary, destination)
    print(f"Updated and verified: {filename}; {len(check.paragraphs)} paragraphs; {len(check.inline_shapes)} preserved images")


if __name__ == "__main__":
    directory = Path(tempfile.mkdtemp(prefix="esl-v2-manuals-"))
    print(f"Backup directory: {directory}")
    update("Manual_Usuario_Clientes_V2.docx", CUSTOMER, directory)
    update("Manual_Usuario_V2.docx", ADMIN, directory)
    print(f"Previous versions backed up outside repository: {directory}")