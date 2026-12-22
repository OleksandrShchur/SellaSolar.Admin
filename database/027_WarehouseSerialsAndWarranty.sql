-- Serial tracking and manufacturer warranty on catalog items.
-- Physical units live in WarehouseUnits; serials are optional until known.
-- Installation warranty years live on AppSettings (default 1).
-- Idempotent via COL_LENGTH / OBJECT_ID + __SchemaPatches.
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

IF COL_LENGTH(N'dbo.WarehouseItems', N'TrackSerialNumber') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.WarehouseItems ADD TrackSerialNumber BIT NOT NULL CONSTRAINT DF_WarehouseItems_TrackSerialNumber DEFAULT (0)')
END

IF COL_LENGTH(N'dbo.WarehouseItems', N'HasManufacturerWarranty') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.WarehouseItems ADD HasManufacturerWarranty BIT NOT NULL CONSTRAINT DF_WarehouseItems_HasManufacturerWarranty DEFAULT (0)')
END

IF COL_LENGTH(N'dbo.WarehouseItems', N'WarrantyYears') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.WarehouseItems ADD WarrantyYears INT NULL')
END

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_WarehouseItems_WarrantyYears'
      AND parent_object_id = OBJECT_ID(N'dbo.WarehouseItems')
)
BEGIN
    EXEC(N'
    ALTER TABLE dbo.WarehouseItems WITH CHECK
    ADD CONSTRAINT CK_WarehouseItems_WarrantyYears
    CHECK (
        (HasManufacturerWarranty = 0 AND WarrantyYears IS NULL)
        OR (HasManufacturerWarranty = 1 AND WarrantyYears IS NOT NULL AND WarrantyYears >= 1 AND WarrantyYears <= 50)
    )
    ')
END

IF COL_LENGTH(N'dbo.AppSettings', N'InstallationWarrantyYears') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.AppSettings ADD InstallationWarrantyYears INT NOT NULL CONSTRAINT DF_AppSettings_InstallationWarrantyYears DEFAULT (1)')
END

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_AppSettings_InstallationWarrantyYears'
      AND parent_object_id = OBJECT_ID(N'dbo.AppSettings')
)
BEGIN
    EXEC(N'
    ALTER TABLE dbo.AppSettings WITH CHECK
    ADD CONSTRAINT CK_AppSettings_InstallationWarrantyYears
    CHECK (InstallationWarrantyYears >= 1 AND InstallationWarrantyYears <= 50)
    ')
END

IF OBJECT_ID(N'dbo.WarehouseUnits', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.WarehouseUnits
    (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_WarehouseUnits PRIMARY KEY,
        WarehouseItemId INT NOT NULL,
        WarehouseStockLotId INT NULL,
        SerialNumber NVARCHAR(100) NULL,
        ProjectItemId INT NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_WarehouseUnits_CreatedAt DEFAULT (SYSUTCDATETIME()),
        UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_WarehouseUnits_UpdatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT FK_WarehouseUnits_WarehouseItems
            FOREIGN KEY (WarehouseItemId) REFERENCES dbo.WarehouseItems (Id),
        CONSTRAINT FK_WarehouseUnits_WarehouseStockLots
            FOREIGN KEY (WarehouseStockLotId) REFERENCES dbo.WarehouseStockLots (Id) ON DELETE SET NULL,
        CONSTRAINT FK_WarehouseUnits_ProjectItems
            FOREIGN KEY (ProjectItemId) REFERENCES dbo.ProjectItems (Id) ON DELETE SET NULL
    )

    CREATE INDEX IX_WarehouseUnits_WarehouseItemId
        ON dbo.WarehouseUnits (WarehouseItemId)

    CREATE INDEX IX_WarehouseUnits_WarehouseStockLotId
        ON dbo.WarehouseUnits (WarehouseStockLotId)

    CREATE INDEX IX_WarehouseUnits_ProjectItemId
        ON dbo.WarehouseUnits (ProjectItemId)

    CREATE UNIQUE INDEX UQ_WarehouseUnits_SerialNumber
        ON dbo.WarehouseUnits (SerialNumber)
        WHERE SerialNumber IS NOT NULL
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'027_WarehouseSerialsAndWarranty')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'027_WarehouseSerialsAndWarranty')
    PRINT N'027: Added serial tracking, manufacturer warranty, and WarehouseUnits.'
END
ELSE
BEGIN
    PRINT N'Skip 027 (already applied).'
END
