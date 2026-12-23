-- Customer advance / prepayment entries per project.
-- Multiple payments per project, each with its own currency (USD / UAH / EUR).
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

IF OBJECT_ID(N'dbo.ProjectPayments', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.ProjectPayments
    (
        Id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ProjectPayments PRIMARY KEY,
        ProjectId INT NOT NULL,
        Amount DECIMAL(18, 2) NOT NULL,
        Currency NVARCHAR(10) NOT NULL,
        PaymentDate DATETIME2 NULL,
        Notes NVARCHAR(500) NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_ProjectPayments_CreatedAt DEFAULT (SYSUTCDATETIME()),
        UpdatedAt DATETIME2 NOT NULL CONSTRAINT DF_ProjectPayments_UpdatedAt DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT FK_ProjectPayments_Projects
            FOREIGN KEY (ProjectId) REFERENCES dbo.Projects (Id) ON DELETE CASCADE,
        CONSTRAINT CK_ProjectPayments_Amount CHECK (Amount > 0),
        CONSTRAINT CK_ProjectPayments_Currency CHECK (Currency IN (N'USD', N'UAH', N'EUR'))
    )

    CREATE INDEX IX_ProjectPayments_ProjectId
        ON dbo.ProjectPayments (ProjectId)
END

IF NOT EXISTS (SELECT 1 FROM dbo.__SchemaPatches WHERE PatchName = N'028_ProjectPayments')
BEGIN
    INSERT INTO dbo.__SchemaPatches (PatchName) VALUES (N'028_ProjectPayments')
    PRINT N'028: Created dbo.ProjectPayments.'
END
ELSE
BEGIN
    PRINT N'Skip 028 (already applied).'
END
