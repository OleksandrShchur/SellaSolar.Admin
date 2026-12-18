-- Drop AppSettings.LogoUrl — company logo is a fixed static asset, not configurable.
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

IF COL_LENGTH(N'dbo.AppSettings', N'LogoUrl') IS NOT NULL
BEGIN
    ALTER TABLE dbo.AppSettings DROP COLUMN LogoUrl
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'021_DropAppSettingsLogoUrl')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'021_DropAppSettingsLogoUrl')
    PRINT N'021: Dropped AppSettings.LogoUrl (static logo asset only).'
END
ELSE
BEGIN
    PRINT N'Skip 021 (already applied).'
END
