-- Manual project exchange rates + last Goverla snapshot for restore.
-- UseManualExchangeRates freezes akt conversion on admin-entered rates.
-- Idempotent via COL_LENGTH + __SchemaPatches.
-- Hosting-safe: no GO / USE.
-- UPDATE / CHECK use EXEC so newly added columns are visible in the same batch.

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

IF COL_LENGTH(N'dbo.Projects', N'UseManualExchangeRates') IS NULL
BEGIN
    ALTER TABLE dbo.Projects ADD UseManualExchangeRates BIT NOT NULL
        CONSTRAINT DF_Projects_UseManualExchangeRates DEFAULT (0)
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'GoverlaRate') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectExchangeRates ADD GoverlaRate DECIMAL(18, 8) NULL
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'GoverlaRateDate') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectExchangeRates ADD GoverlaRateDate DATETIME2 NULL
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'GoverlaFetchedAt') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectExchangeRates ADD GoverlaFetchedAt DATETIME2 NULL
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'GoverlaRate') IS NOT NULL
BEGIN
    EXEC(N'
        UPDATE dbo.ProjectExchangeRates
        SET
            GoverlaRate = Rate,
            GoverlaRateDate = RateDate,
            GoverlaFetchedAt = FetchedAt
        WHERE Source = N''Goverla''
          AND GoverlaRate IS NULL
    ')
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'GoverlaRate') IS NOT NULL
   AND NOT EXISTS (
        SELECT 1
        FROM sys.check_constraints
        WHERE name = N'CK_ProjectExchangeRates_GoverlaRate'
          AND parent_object_id = OBJECT_ID(N'dbo.ProjectExchangeRates')
   )
BEGIN
    EXEC(N'
        ALTER TABLE dbo.ProjectExchangeRates WITH CHECK
        ADD CONSTRAINT CK_ProjectExchangeRates_GoverlaRate
        CHECK (GoverlaRate IS NULL OR GoverlaRate > 0)
    ')
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'024_ManualProjectExchangeRates')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'024_ManualProjectExchangeRates')
    PRINT N'024: Added manual project exchange rates and Goverla snapshot columns.'
END
ELSE
BEGIN
    PRINT N'Skip 024 (already applied).'
END
