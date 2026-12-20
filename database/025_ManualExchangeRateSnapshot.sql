-- Keep the last saved own rates so turning Goverla back on does not erase them.
-- Re-enabling own rates restores this snapshot when it exists.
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

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'ManualRate') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectExchangeRates ADD ManualRate DECIMAL(18, 8) NULL
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'ManualRateDate') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectExchangeRates ADD ManualRateDate DATETIME2 NULL
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'ManualFetchedAt') IS NULL
BEGIN
    ALTER TABLE dbo.ProjectExchangeRates ADD ManualFetchedAt DATETIME2 NULL
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'ManualRate') IS NOT NULL
BEGIN
    EXEC(N'
        UPDATE dbo.ProjectExchangeRates
        SET
            ManualRate = Rate,
            ManualRateDate = RateDate,
            ManualFetchedAt = FetchedAt
        WHERE Source = N''Manual''
          AND ManualRate IS NULL
    ')
END

IF COL_LENGTH(N'dbo.ProjectExchangeRates', N'ManualRate') IS NOT NULL
   AND NOT EXISTS (
        SELECT 1
        FROM sys.check_constraints
        WHERE name = N'CK_ProjectExchangeRates_ManualRate'
          AND parent_object_id = OBJECT_ID(N'dbo.ProjectExchangeRates')
   )
BEGIN
    EXEC(N'
        ALTER TABLE dbo.ProjectExchangeRates WITH CHECK
        ADD CONSTRAINT CK_ProjectExchangeRates_ManualRate
        CHECK (ManualRate IS NULL OR ManualRate > 0)
    ')
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'025_ManualExchangeRateSnapshot')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'025_ManualExchangeRateSnapshot')
    PRINT N'025: Added manual exchange rate snapshot columns.'
END
ELSE
BEGIN
    PRINT N'Skip 025 (already applied).'
END
