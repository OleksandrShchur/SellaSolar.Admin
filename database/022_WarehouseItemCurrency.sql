-- Per warehouse-item operating currency (USD / UAH / EUR).
-- No default: existing rows stay NULL until an admin sets currency. New items require it in the app.
-- Idempotent via COL_LENGTH + __SchemaPatches.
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

IF COL_LENGTH(N'dbo.WarehouseItems', N'Currency') IS NULL
BEGIN
    ALTER TABLE dbo.WarehouseItems ADD Currency NVARCHAR(10) NULL
END

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_WarehouseItems_Currency'
      AND parent_object_id = OBJECT_ID(N'dbo.WarehouseItems')
)
BEGIN
    EXEC(N'
        ALTER TABLE dbo.WarehouseItems WITH CHECK
        ADD CONSTRAINT CK_WarehouseItems_Currency
        CHECK (Currency IS NULL OR Currency IN (N''USD'', N''UAH'', N''EUR''))
    ')
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'022_WarehouseItemCurrency')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'022_WarehouseItemCurrency')
    PRINT N'022: Added WarehouseItems.Currency (USD/UAH/EUR, nullable for legacy).'
END
ELSE
BEGIN
    PRINT N'Skip 022 (already applied).'
END
