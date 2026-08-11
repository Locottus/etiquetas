# Plan de continuidad - 2026-08-11

## Objetivo

Permitir retomar el trabajo del proyecto sin perder el contexto de la implementación actual.

## Estado guardado

- Implementación de etiquetas con precio, descripción y sincronización ZKONG.
- Persistencia de configuración de proveedor.
- Portal administrativo conectado a la API.
- Verificaciones backend y frontend realizadas.

## Puntos de entrada recomendados

1. Revisar este archivo y [docs/ESTADO_ACTUAL_2026-08-11.md](ESTADO_ACTUAL_2026-08-11.md).
2. Levantar backend y frontend.
3. Revisar la página de etiquetas y la configuración de ZKONG.
4. Continuar con el siguiente bloque de trabajo que el usuario defina.

## Comandos clave

```powershell
Set-Location 'c:\angular\etiquetas'
$env:AUTH_LOCAL_FALLBACK='true'; Set-Location 'c:\angular\etiquetas\backend'; node src/server.js
Set-Location 'c:\angular\etiquetas\frontend-administrator'; npm start
```

## Notas

- El backend quedó corriendo con el entorno `AUTH_LOCAL_FALLBACK=true`.
- El frontend debe abrirse en el navegador para validar la experiencia de usuario real.
