-- Per manual expense currency (USD / UAH / EUR).
-- Existing rows: project currency if set, else AppSettings currency, else USD.
-- Idempotent via COL_LENGTH + __SchemaPatches.
-- Hosting-safe: no GO / USE.
-- UPDATE / ALTER NOT NULL use EXEC so the new column is visible in the same batch.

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

IF COL_LENGTH(N'dbo.ProjectExpenses', N'Currency') IS NULL
BEGIN
    EXEC(N'ALTER TABLE dbo.ProjectExpenses ADD Currency NVARCHAR(10) NULL')
END

IF COL_LENGTH(N'dbo.ProjectExpenses', N'Currency') IS NOT NULL
   AND OBJECT_ID(N'dbo.AppSettings', N'U') IS NOT NULL
BEGIN
    EXEC(N'
    UPDATE e
    SET Currency = COALESCE(
        NULLIF(LTRIM(RTRIM(p.Currency)), N''''),
        NULLIF(LTRIM(RTRIM(s.Currency)), N''''),
        N''USD'')
    FROM dbo.ProjectExpenses e
    INNER JOIN dbo.Projects p ON p.Id = e.ProjectId
    LEFT JOIN dbo.AppSettings s ON s.Id = 1
    WHERE e.Currency IS NULL OR LTRIM(RTRIM(e.Currency)) = N''''
    ')
END

IF COL_LENGTH(N'dbo.ProjectExpenses', N'Currency') IS NOT NULL
   AND OBJECT_ID(N'dbo.AppSettings', N'U') IS NULL
BEGIN
    EXEC(N'
    UPDATE e
    SET Currency = COALESCE(
        NULLIF(LTRIM(RTRIM(p.Currency)), N''''),
        N''USD'')
    FROM dbo.ProjectExpenses e
    INNER JOIN dbo.Projects p ON p.Id = e.ProjectId
    WHERE e.Currency IS NULL OR LTRIM(RTRIM(e.Currency)) = N''''
    ')
END

IF COL_LENGTH(N'dbo.ProjectExpenses', N'Currency') IS NOT NULL
   AND EXISTS (
        SELECT 1
        FROM sys.columns
        WHERE object_id = OBJECT_ID(N'dbo.ProjectExpenses')
          AND name = N'Currency'
          AND is_nullable = 1
   )
BEGIN
    EXEC(N'ALTER TABLE dbo.ProjectExpenses ALTER COLUMN Currency NVARCHAR(10) NOT NULL')
END

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_ProjectExpenses_Currency'
      AND parent_object_id = OBJECT_ID(N'dbo.ProjectExpenses')
)
BEGIN
    EXEC(N'
    ALTER TABLE dbo.ProjectExpenses WITH CHECK
    ADD CONSTRAINT CK_ProjectExpenses_Currency
    CHECK (Currency IN (N''USD'', N''UAH'', N''EUR''))
    ')
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'026_ProjectExpenseCurrency')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'026_ProjectExpenseCurrency')
    PRINT N'026: Added ProjectExpenses.Currency (USD/UAH/EUR).'
END
ELSE
BEGIN
    PRINT N'Skip 026 (already applied).'
END
