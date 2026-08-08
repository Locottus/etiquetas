IF OBJECT_ID('dbo.tipo_usuario', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.tipo_usuario (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_tipo_usuario PRIMARY KEY DEFAULT NEWID(),
    descripcion NVARCHAR(100) NOT NULL CONSTRAINT UQ_tipo_usuario_descripcion UNIQUE
  );
END;
GO

IF OBJECT_ID('dbo.usuarios', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.usuarios (
    id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_usuarios PRIMARY KEY DEFAULT NEWID(),
    usuario NVARCHAR(255) NOT NULL CONSTRAINT UQ_usuarios_usuario UNIQUE,
    clave NVARCHAR(255) NOT NULL,
    tipo_usuario UNIQUEIDENTIFIER NOT NULL,
    activo BIT NOT NULL CONSTRAINT DF_usuarios_activo DEFAULT (1),
    es_administrador BIT NOT NULL CONSTRAINT DF_usuarios_es_administrador DEFAULT (0),
    fecha_creacion DATETIME2(0) NOT NULL CONSTRAINT DF_usuarios_fecha_creacion DEFAULT (SYSUTCDATETIME()),
    fecha_inicio DATETIME2(0) NULL,
    fecha_expiracion DATETIME2(0) NULL,
    CONSTRAINT FK_usuarios_tipo_usuario FOREIGN KEY (tipo_usuario) REFERENCES dbo.tipo_usuario(id)
  );
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_usuarios_usuario' AND object_id = OBJECT_ID('dbo.usuarios'))
BEGIN
  CREATE INDEX IX_usuarios_usuario ON dbo.usuarios(usuario);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_usuarios_tipo_usuario' AND object_id = OBJECT_ID('dbo.usuarios'))
BEGIN
  CREATE INDEX IX_usuarios_tipo_usuario ON dbo.usuarios(tipo_usuario);
END;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_usuarios_es_administrador' AND object_id = OBJECT_ID('dbo.usuarios'))
BEGIN
  CREATE INDEX IX_usuarios_es_administrador ON dbo.usuarios(es_administrador);
END;
GO
