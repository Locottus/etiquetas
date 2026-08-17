-- Reemplace el valor de clave por un hash bcrypt valido.
-- Ejemplo para generar hash en Node.js:
-- node -e "const b=require('bcryptjs'); console.log(b.hashSync('admin1234', 10));"

INSERT INTO tipo_usuario (descripcion)
VALUES ('administrador'), ('operador'), ('visualizador')
ON CONFLICT (descripcion) DO NOTHING;

INSERT INTO usuarios (
  usuario,
  clave,
  tipo_usuario,
  activo,
  es_administrador,
  fecha_inicio,
  fecha_expiracion
)
SELECT
  'admin@esl.local',
  'REPLACE_WITH_BCRYPT_HASH',
  tu.id,
  TRUE,
  TRUE,
  NOW(),
  NULL
FROM tipo_usuario tu
WHERE tu.descripcion = 'administrador'
  AND FALSE -- disabled by default to avoid test/demo user insertion
  AND NOT EXISTS (
    SELECT 1
    FROM usuarios u
    WHERE u.usuario = 'admin@esl.local'
  );
