from datetime import datetime
from docx import Document
from docx.shared import Pt


def add_title(doc, text):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = True
    run.font.size = Pt(20)


def add_h1(doc, text):
    doc.add_heading(text, level=1)


def add_h2(doc, text):
    doc.add_heading(text, level=2)


def add_bullets(doc, items):
    for item in items:
        doc.add_paragraph(item, style='List Bullet')


def add_steps(doc, steps):
    for step in steps:
        doc.add_paragraph(step, style='List Number')


def build_manual(output_path):
    doc = Document()

    add_title(doc, 'Manual de Usuario - Frontend Administrator (ESL)')
    doc.add_paragraph(f'Fecha: {datetime.now().strftime("%Y-%m-%d")}' )
    doc.add_paragraph('Version: 1.0')

    add_h1(doc, '1. Objetivo del sistema')
    doc.add_paragraph(
        'Este manual explica como usar el portal frontend-administrator para administrar empresas, tiendas, etiquetas, '
        'articulos, templates y sincronizaciones con ZKONG.'
    )

    add_h1(doc, '2. Requisitos previos')
    add_bullets(doc, [
        'Tener usuario y contrasena activa en el sistema.',
        'Tener permisos de administrador para operaciones de sincronizacion y configuracion.',
        'Tener conectividad al backend y credenciales de proveedor ZKONG configuradas.',
        'Usar un navegador actualizado (Chrome, Edge o Firefox).'
    ])

    add_h1(doc, '3. Inicio de sesion')
    add_steps(doc, [
        'Abrir la URL del frontend-administrator en el navegador.',
        'Ingresar correo y contrasena.',
        'Presionar Iniciar sesion.',
        'Confirmar que aparece el panel principal.'
    ])
    doc.add_paragraph('Si el acceso falla, validar usuario, contrasena y vigencia del token de sesion.')

    add_h1(doc, '4. Navegacion general')
    add_bullets(doc, [
        'Barra lateral: acceso a modulos principales.',
        'Area central: lista, formularios y acciones del modulo seleccionado.',
        'Mensajes de estado: notifican exito, advertencias o errores de API.',
        'Filtros: permiten acotar por empresa, tienda o texto.'
    ])

    add_h1(doc, '5. Modulo de Empresas y Tiendas')
    add_h2(doc, '5.1 Ver y buscar registros')
    add_steps(doc, [
        'Entrar al modulo de Empresas o Tiendas.',
        'Usar filtros por nombre, codigo o estado.',
        'Revisar columnas de identificacion y estado de sincronizacion.'
    ])

    add_h2(doc, '5.2 Crear o editar tienda')
    add_steps(doc, [
        'Seleccionar Nueva tienda o Editar.',
        'Completar datos requeridos (nombre, codigo, empresa).',
        'Guardar cambios.',
        'Verificar confirmacion del sistema.'
    ])

    add_h2(doc, '5.3 Sincronizacion con ZKONG')
    add_bullets(doc, [
        'Usar acciones de sincronizacion cuando se necesite traer tiendas remotas.',
        'Validar que zkongStoreId sea numerico y activo.',
        'Revisar errores de permisos si el proveedor rechaza la operacion.'
    ])

    add_h1(doc, '6. Modulo de Etiquetas')
    add_h2(doc, '6.1 Crear etiqueta')
    add_steps(doc, [
        'Ir a Etiquetas y presionar Nueva etiqueta.',
        'Seleccionar empresa y tienda.',
        'Completar productCode, productSku, itemTitle, barCode y precios.',
        'Guardar la etiqueta.'
    ])

    add_h2(doc, '6.2 Editar etiqueta')
    add_steps(doc, [
        'Buscar la etiqueta por productCode o texto.',
        'Abrir editar.',
        'Actualizar datos comerciales (precio, promocion, descripcion).',
        'Guardar y confirmar estado.'
    ])

    add_h2(doc, '6.3 Sincronizar etiqueta con proveedor')
    add_steps(doc, [
        'Seleccionar la etiqueta.',
        'Ejecutar accion de sincronizacion con ZKONG.',
        'Esperar respuesta del backend.',
        'Revisar syncStatus y mensajes de advertencia.'
    ])

    add_h2(doc, '6.4 Sincronizar etiquetas remotas a local')
    add_steps(doc, [
        'Usar el boton de sincronizar local desde ZKONG.',
        'Definir empresa y tienda de contexto.',
        'Esperar el resumen de creados, actualizados y omitidos.',
        'Revisar que los datos hayan quedado visibles en la lista local.'
    ])

    add_h1(doc, '7. Importacion masiva de Etiquetas y Articulos')
    add_h2(doc, '7.1 Importar desde archivo')
    add_steps(doc, [
        'Entrar al modulo de importacion.',
        'Cargar archivo con columnas esperadas.',
        'Validar mapeo de campos en la vista previa.',
        'Confirmar importacion.'
    ])
    add_bullets(doc, [
        'Recomendacion: usar productCode unico por empresa para evitar conflictos.',
        'Si existe el registro, el sistema puede actualizar en vez de crear duplicado.',
        'Validar empresa y tienda antes de confirmar.'
    ])

    add_h1(doc, '8. Modulo Templates (ZKONG)')
    add_h2(doc, '8.1 Flujo guiado recomendado')
    add_steps(doc, [
        'Sincronizar templates desde ZKONG a base local.',
        'Filtrar por empresa y tienda.',
        'Seleccionar template local sincronizado.',
        'Seleccionar etiqueta destino.',
        'Ingresar productCodes y priceTagCode segun reglas del template.',
        'Ejecutar bind template.'
    ])

    add_h2(doc, '8.2 Reglas operativas importantes')
    add_bullets(doc, [
        'Scene 1: requiere exactamente 1 productCode.',
        'Scene 4: permite varios productCodes (maximo 10 por solicitud).',
        'El template debe existir en cache local antes de intentar bind.',
        'Si ZKONG rechaza el bind, revisar permisos, tipo de template y datos de etiqueta fisica.'
    ])

    add_h1(doc, '9. Buenas practicas de operacion')
    add_bullets(doc, [
        'Trabajar siempre con contexto correcto de empresa y tienda.',
        'Sincronizar primero datos remotos antes de acciones de bind.',
        'Registrar incidencias con requestId cuando haya error API.',
        'Evitar cambios simultaneos del mismo registro por varios usuarios.'
    ])

    add_h1(doc, '10. Solucion de problemas')
    add_h2(doc, '10.1 No puedo iniciar sesion')
    add_bullets(doc, [
        'Verificar credenciales.',
        'Solicitar restablecimiento de contrasena si aplica.',
        'Revisar disponibilidad del backend.'
    ])

    add_h2(doc, '10.2 Error de sincronizacion con ZKONG')
    add_bullets(doc, [
        'Confirmar credenciales del proveedor.',
        'Validar storeId y priceTagCode.',
        'Revisar si el template existe y esta habilitado en la tienda.',
        'Guardar mensaje de error y requestId para soporte tecnico.'
    ])

    add_h2(doc, '10.3 Importacion con filas omitidas')
    add_bullets(doc, [
        'Revisar formato de columnas.',
        'Validar empresa/tienda en cada fila.',
        'Corregir duplicados y reintentar solo filas fallidas.'
    ])

    add_h1(doc, '11. Soporte')
    doc.add_paragraph(
        'Para soporte funcional o tecnico, compartir: modulo afectado, pasos realizados, hora del evento, '
        'mensaje de error y evidencia (captura o requestId).'
    )

    doc.save(output_path)


if __name__ == '__main__':
    build_manual('docs/MANUAL_USUARIO_FRONTEND_ADMINISTRATOR.docx')
