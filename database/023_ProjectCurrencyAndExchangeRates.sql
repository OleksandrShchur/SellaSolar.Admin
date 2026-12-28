-- Project reporting currency + frozen Goverla sell exchange rates (per source currency).
-- Currency is optional until report generation. Rates mean: 1 FromCurrency = Rate Project.Currency.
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

IF COL_LENGTH(N'dbo.Projects', N'Currency') IS NULL
BEGIN
    ALTER TABLE dbo.Projects ADD Currency NVARCHAR(10) NULL
END

IF NOT EXISTS (
    SELECT 1
    FROM sys.check_constraints
    WHERE name = N'CK_Projects_Currency'
      AND parent_object_id = OBJECT_ID(N'dbo.Projects')
)
BEGIN
    EXEC(N'
        ALTER TABLE dbo.Projects WITH CHECK
        ADD CONSTRAINT CK_Projects_Currency
        CHECK (Currency IS NULL OR Currency IN (N''USD'', N''UAH'', N''EUR''))
    ')
END

IF OBJECT_ID(N'dbo.ProjectExchangeRates', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectExchangeRates
    (
        Id INT NOT NULL IDENTITY(1,1) CONSTRAINT PK_ProjectExchangeRates PRIMARY KEY,
        ProjectId INT NOT NULL,
        FromCurrency NVARCHAR(10) NOT NULL,
        Rate DECIMAL(18, 8) NOT NULL,
        RateDate DATETIME2 NOT NULL,
        FetchedAt DATETIME2 NOT NULL CONSTRAINT DF_ProjectExchangeRates_FetchedAt DEFAULT (SYSUTCDATETIME()),
        Source NVARCHAR(50) NOT NULL CONSTRAINT DF_ProjectExchangeRates_Source DEFAULT (N'Goverla'),
        CONSTRAINT FK_ProjectExchangeRates_Projects
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects (Id) ON DELETE CASCADE,
        CONSTRAINT UQ_ProjectExchangeRates_Project_From UNIQUE (ProjectId, FromCurrency),
        CONSTRAINT CK_ProjectExchangeRates_FromCurrency
            CHECK (FromCurrency IN (N'USD', N'UAH', N'EUR')),
        CONSTRAINT CK_ProjectExchangeRates_Rate CHECK (Rate > 0)
    )

    CREATE INDEX IX_ProjectExchangeRates_ProjectId
        ON dbo.ProjectExchangeRates (ProjectId)
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'023_ProjectCurrencyAndExchangeRates')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'023_ProjectCurrencyAndExchangeRates')
    PRINT N'023: Added Projects.Currency and ProjectExchangeRates (Goverla sell, frozen).'
END
ELSE
BEGIN
    PRINT N'Skip 023 (already applied).'
END
