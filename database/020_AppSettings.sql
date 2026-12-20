-- AppSettings for portal configuration: logo, operating currency, and seller/payment information for invoices.
-- Idempotent via OBJECT_ID + __SchemaPatches.
-- Hosting-safe: no GO / USE.

SET ANSI_NULLS ON
SET QUOTED_IDENTIFIER ON

IF OBJECT_ID(N'dbo.__SchemaPatches', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.__SchemaPatches
    (
        PatchName NVARCHAR(100) NOT NULL CONSTRAINT PK___SchemaPatches PRIMARY KEY,
        AppliedAt DATETIME2 NOT NULL CONSTRAINT DF___SchemaPatches_AppliedAt DEFAULT (SYSUTCDATETIME())
    )
END

IF OBJECT_ID(N'dbo.AppSettings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.AppSettings
    (
        Id INT NOT NULL CONSTRAINT PK_AppSettings PRIMARY KEY DEFAULT 1,
        CompanyName NVARCHAR(200) NOT NULL CONSTRAINT DF_AppSettings_CompanyName DEFAULT '',
        SellerName NVARCHAR(200) NOT NULL CONSTRAINT DF_AppSettings_SellerName DEFAULT '',
        BankName NVARCHAR(200) NOT NULL CONSTRAINT DF_AppSettings_BankName DEFAULT '',
        Iban NVARCHAR(50) NOT NULL CONSTRAINT DF_AppSettings_Iban DEFAULT '',
        Edrpou NVARCHAR(20) NOT NULL CONSTRAINT DF_AppSettings_Edrpou DEFAULT '',
        Mfo NVARCHAR(20) NOT NULL CONSTRAINT DF_AppSettings_Mfo DEFAULT '',
        Phone NVARCHAR(50) NOT NULL CONSTRAINT DF_AppSettings_Phone DEFAULT '',
        Address NVARCHAR(500) NOT NULL CONSTRAINT DF_AppSettings_Address DEFAULT '',
        Email NVARCHAR(200) NOT NULL CONSTRAINT DF_AppSettings_Email DEFAULT '',
        LogoUrl NVARCHAR(500) NULL,
        Currency NVARCHAR(10) NOT NULL CONSTRAINT DF_AppSettings_Currency DEFAULT '',
        UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_AppSettings_UpdatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT CK_AppSettings_SingleRow CHECK (Id = 1)
    )
END

IF NOT EXISTS (SELECT 1 FROM dbo.AppSettings WHERE Id = 1)
BEGIN
    INSERT INTO dbo.AppSettings (Id, CompanyName, SellerName, BankName, Iban, Edrpou, Mfo, Phone, Address, Email, LogoUrl, Currency, UpdatedAt)
    VALUES (1, N'SELLA SOLAR', N'ФОП Карлічук Я.В.', N'АТ «УНІВЕРСАЛ БАНК»', N'UA233220010000026000350064724', N'3695303673', N'322001', N'068 66 96 774', N'селище Товсте, вул.С.Наливайка 67', N'sella.solarix@gmail.com', NULL, N'USD', SYSUTCDATETIME())
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'020_AppSettings')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'020_AppSettings')
    PRINT N'020: Created AppSettings table with default portal & payment settings.'
END
ELSE
BEGIN
    PRINT N'Skip 020 (already applied).'
END
