SET NOCOUNT ON;
GO

-- Reemplace el valor de clave por un hash bcrypt valido.
-- Ejemplo para generar hash en Node.js:
-- node -e "const b=require('bcryptjs'); console.log(b.hashSync('admin1234', 10));"

MERGE dbo.tipo_usuario AS target
USING (
  SELECT CAST('administrador' AS NVARCHAR(100)) AS descripcion
  UNION ALL SELECT CAST('operador' AS NVARCHAR(100))
  UNION ALL SELECT CAST('visualizador' AS NVARCHAR(100))
) AS source
ON target.descripcion = source.descripcion
WHEN NOT MATCHED BY TARGET THEN
  INSERT (id, descripcion)
  VALUES (NEWID(), source.descripcion);
GO

IF 1 = 0 AND NOT EXISTS (SELECT 1 FROM dbo.usuarios WHERE usuario = 'admin@esl.local')
BEGIN
  DECLARE @tipoAdmin UNIQUEIDENTIFIER;

  SELECT @tipoAdmin = id
  FROM dbo.tipo_usuario
  WHERE descripcion = 'administrador';

  INSERT INTO dbo.usuarios (
    id,
    usuario,
    clave,
    tipo_usuario,
    activo,
    es_administrador,
    fecha_inicio,
    fecha_expiracion
  )
  VALUES (
    NEWID(),
    'admin@esl.local',
    'REPLACE_WITH_BCRYPT_HASH',
    @tipoAdmin,
    1,
    1,
    SYSUTCDATETIME(),
    NULL
  );
END;
GO
