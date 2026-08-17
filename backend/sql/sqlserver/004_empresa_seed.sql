IF 1 = 0 AND NOT EXISTS (SELECT 1 FROM dbo.empresa WHERE nombre = 'Empresa Demo ESL')
BEGIN
  INSERT INTO dbo.empresa (
    nombre,
    direccion,
    telefono,
    pagina_web,
    activo,
    fecha_inicio,
    fecha_expiracion
  )
  VALUES (
    'Empresa Demo ESL',
    'Direccion pendiente',
    '000000000',
    'esl.local',
    1,
    SYSUTCDATETIME(),
    NULL
  );
END;
GO

UPDATE u
SET empresa = e.id
FROM dbo.usuarios u
INNER JOIN dbo.empresa e ON e.nombre = 'Empresa Demo ESL'
WHERE 1 = 0
  AND u.usuario = 'admin@esl.local'
  AND u.empresa IS NULL;
GO