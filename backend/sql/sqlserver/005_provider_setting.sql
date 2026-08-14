IF OBJECT_ID('provider_setting', 'U') IS NULL
BEGIN
    CREATE TABLE provider_setting (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY,
        nombre NVARCHAR(100) NOT NULL UNIQUE,
        valor NVARCHAR(MAX) NULL,
        fecha_creacion DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        fecha_actualizacion DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END;
