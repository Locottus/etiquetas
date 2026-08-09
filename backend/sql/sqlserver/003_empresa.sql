IF OBJECT_ID('dbo.empresa', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.empresa (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_empresa PRIMARY KEY DEFAULT NEWID(),
    nombre NVARCHAR(150) NOT NULL,
    direccion NVARCHAR(150) NOT NULL,
    telefono NVARCHAR(150) NOT NULL,
    pagina_web NVARCHAR(20) NULL,
    activo BIT NOT NULL CONSTRAINT DF_empresa_activo DEFAULT (1),
    fecha_creacion DATETIME2(0) NOT NULL CONSTRAINT DF_empresa_fecha_creacion DEFAULT (SYSUTCDATETIME()),
    fecha_inicio DATETIME2(0) NULL,
    fecha_expiracion DATETIME2(0) NULL
  );
END;
GO

IF COL_LENGTH('dbo.usuarios', 'empresa') IS NULL
BEGIN
  ALTER TABLE dbo.usuarios
    ADD empresa UNIQUEIDENTIFIER NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_usuarios_empresa')
BEGIN
  ALTER TABLE dbo.usuarios
    ADD CONSTRAINT FK_usuarios_empresa FOREIGN KEY (empresa) REFERENCES dbo.empresa(id) ON DELETE SET NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UQ_empresa_pagina_web' AND object_id = OBJECT_ID('dbo.empresa'))
BEGIN
  CREATE UNIQUE INDEX UQ_empresa_pagina_web ON dbo.empresa(pagina_web)
  WHERE pagina_web IS NOT NULL;
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_usuarios_empresa' AND object_id = OBJECT_ID('dbo.usuarios'))
BEGIN
  CREATE INDEX IX_usuarios_empresa ON dbo.usuarios(empresa);
END;
GO