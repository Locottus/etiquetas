/* Mock SAP B1 company DB and integration DB for product_delta.sql tests.
   Different collations on purpose: SAP companies usually use SQL_Latin1_General_CP850_CI_AS. */
SET NOCOUNT ON;
IF DB_ID('SBO_KAY_DAMAS') IS NOT NULL BEGIN ALTER DATABASE SBO_KAY_DAMAS SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE SBO_KAY_DAMAS; END;
IF DB_ID('fast-price') IS NOT NULL BEGIN ALTER DATABASE [fast-price] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [fast-price]; END;
CREATE DATABASE SBO_KAY_DAMAS COLLATE SQL_Latin1_General_CP850_CI_AS;
CREATE DATABASE [fast-price] COLLATE Modern_Spanish_CI_AS;
GO
USE SBO_KAY_DAMAS;
CREATE TABLE dbo.OITM (
    ItemCode   NVARCHAR(50)  NOT NULL PRIMARY KEY,
    ItemName   NVARCHAR(200) NULL,
    CodeBars   NVARCHAR(254) NULL,
    QryGroup39 CHAR(1)       NOT NULL DEFAULT 'N',
    ItemType   CHAR(1)       NOT NULL DEFAULT 'I',
    frozenFor  CHAR(1)       NOT NULL DEFAULT 'N'
);
CREATE TABLE dbo.ITM1 (
    ItemCode  NVARCHAR(50)  NOT NULL,
    PriceList SMALLINT      NOT NULL,
    Price     NUMERIC(19,6) NULL,
    PRIMARY KEY (ItemCode, PriceList)
);
CREATE TABLE dbo.[@SO1_01PROMODESVOL] (U_SO1_PROMOCION INT NOT NULL, U_SO1_PROMOCADENA NVARCHAR(50) NOT NULL);
CREATE TABLE dbo.[@SO1_01PROMODESVOLES] (
    U_SO1_PROMOCION      INT           NOT NULL,
    U_SO1_PROMOCADENA    NVARCHAR(50)  NOT NULL,
    U_SO1_CANTIDAD       NUMERIC(19,6) NOT NULL,
    U_SO1_PORCENTAJEDESC NUMERIC(19,6) NULL
);
CREATE TABLE dbo.[@SO1_01PROMOARTICULO] (
    U_SO1_ARTICULO    NVARCHAR(50) NOT NULL,
    U_SO1_PROMOCION   INT          NOT NULL,
    U_SO1_PROMOCADENA NVARCHAR(50) NOT NULL
);

INSERT dbo.OITM (ItemCode, ItemName, CodeBars, QryGroup39) VALUES
    (N'A001', N'Arroz 1kg',    N'7501000000011', 'N'),
    (N'A002', N'Frijol 1kg',   N'7501000000028', 'N'),
    (N'A003', N'Aceite 1L',    N'  ',            'Y'),
    (N'A004', N'Azucar 2kg',   N'7501000000042', 'N'),
    (N'A005', N'Cafe 500g',    NULL,             'N'),
    (N'A006', N'Congelado',    N'7501000000066', 'N');
UPDATE dbo.OITM SET frozenFor = 'Y' WHERE ItemCode = N'A006';
INSERT dbo.ITM1 VALUES
    (N'A001', 1, 100), (N'A001', 2, 0),
    (N'A002', 1, 50),  (N'A002', 2, 45.5),
    (N'A003', 1, 80),
    (N'A004', 1, 200), (N'A004', 2, NULL),
    (N'A005', 1, 300),
    (N'A006', 1, 10);
INSERT dbo.[@SO1_01PROMODESVOLES] VALUES
    (1, N'GEN', 3, 5), (1, N'GEN', 6, 10),
    (5, N'P5',  3, 10), (5, N'P5', 6, 20),
    (7, N'P7',  3, 15), (7, N'P7', 6, 25);
INSERT dbo.[@SO1_01PROMOARTICULO] VALUES (N'A004', 5, N'P5'), (N'A005', 5, N'P5');
GO
