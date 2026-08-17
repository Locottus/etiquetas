INSERT INTO empresa (
  nombre,
  direccion,
  telefono,
  pagina_web,
  activo,
  fecha_inicio,
  fecha_expiracion
)
SELECT
  'Empresa Demo ESL',
  'Direccion pendiente',
  '000000000',
  'esl.local',
  TRUE,
  NOW(),
  NULL
WHERE FALSE -- disabled by default to avoid demo data insertion
  AND NOT EXISTS (
  SELECT 1
  FROM empresa e
  WHERE e.nombre = 'Empresa Demo ESL'
);

UPDATE usuarios u
SET empresa = e.id
FROM empresa e
WHERE FALSE -- disabled by default to avoid demo data updates
  AND u.usuario = 'admin@esl.local'
  AND e.nombre = 'Empresa Demo ESL'
  AND u.empresa IS NULL;