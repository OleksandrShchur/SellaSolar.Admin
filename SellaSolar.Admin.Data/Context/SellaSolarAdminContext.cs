using System;
using System.Collections.Generic;
using Microsoft.EntityFrameworkCore;
using SellaSolar.Admin.Data.Entities;

namespace SellaSolar.Admin.Data.Context;

public partial class SellaSolarAdminContext : DbContext
{
    public SellaSolarAdminContext(DbContextOptions<SellaSolarAdminContext> options)
        : base(options)
    {
    }

    public virtual DbSet<AppSetting> AppSettings { get; set; }

    public virtual DbSet<Project> Projects { get; set; }

    public virtual DbSet<ProjectCustomDatum> ProjectCustomData { get; set; }

    public virtual DbSet<ProjectExpense> ProjectExpenses { get; set; }

    public virtual DbSet<ProjectPayment> ProjectPayments { get; set; }

    public virtual DbSet<ProjectExchangeRate> ProjectExchangeRates { get; set; }

    public virtual DbSet<ProjectItem> ProjectItems { get; set; }

    public virtual DbSet<ProjectItemLotAllocation> ProjectItemLotAllocations { get; set; }

    public virtual DbSet<ProjectPhoto> ProjectPhotos { get; set; }

    public virtual DbSet<ProjectWorker> ProjectWorkers { get; set; }

    public virtual DbSet<WarehouseItem> WarehouseItems { get; set; }

    public virtual DbSet<WarehouseStockLot> WarehouseStockLots { get; set; }

    public virtual DbSet<WarehouseUnit> WarehouseUnits { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AppSetting>(entity =>
        {
            entity.Property(e => e.Id).HasDefaultValue(1);
            entity.Property(e => e.Address).HasDefaultValue("СЃРµР»РёС‰Рµ РўРѕРІСЃС‚Рµ, РІСѓР».РЎ.РќР°Р»РёРІР°Р№РєР° 67", "DF_AppSettings_Address");
            entity.Property(e => e.BankName).HasDefaultValue("РђРў В«РЈРќР†Р’Р•Р РЎРђР› Р‘РђРќРљВ»", "DF_AppSettings_BankName");
            entity.Property(e => e.CompanyName).HasDefaultValue("SELLA SOLAR", "DF_AppSettings_CompanyName");
            entity.Property(e => e.Currency).HasDefaultValue("USD", "DF_AppSettings_Currency");
            entity.Property(e => e.InstallationWarrantyYears).HasDefaultValue(1, "DF_AppSettings_InstallationWarrantyYears");
            entity.Property(e => e.Edrpou).HasDefaultValue("3695303673", "DF_AppSettings_Edrpou");
            entity.Property(e => e.Email).HasDefaultValue("sella.solarix@gmail.com", "DF_AppSettings_Email");
            entity.Property(e => e.Iban).HasDefaultValue("UA233220010000026000350064724", "DF_AppSettings_Iban");
            entity.Property(e => e.Mfo).HasDefaultValue("322001", "DF_AppSettings_Mfo");
            entity.Property(e => e.Phone).HasDefaultValue("068 66 96 774", "DF_AppSettings_Phone");
            entity.Property(e => e.SellerName).HasDefaultValue("Р¤РћРџ РљР°СЂР»С–С‡СѓРє РЇ.Р’.", "DF_AppSettings_SellerName");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_AppSettings_UpdatedAt");
        });

        modelBuilder.Entity<Project>(entity =>
        {
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_Projects_CreatedAt");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_Projects_UpdatedAt");
            entity.Property(e => e.UseManualExchangeRates).HasDefaultValue(false, "DF_Projects_UseManualExchangeRates");
        });

        modelBuilder.Entity<ProjectExchangeRate>(entity =>
        {
            entity.Property(e => e.FetchedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectExchangeRates_FetchedAt");
            entity.Property(e => e.Source).HasDefaultValue("Goverla", "DF_ProjectExchangeRates_Source");

            entity.HasOne(d => d.Project).WithMany(p => p.ProjectExchangeRates)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_ProjectExchangeRates_Projects");
        });

        modelBuilder.Entity<ProjectCustomDatum>(entity =>
        {
            entity.HasOne(d => d.Project).WithMany(p => p.ProjectCustomData).HasConstraintName("FK_ProjectCustomData_Projects");
        });

        modelBuilder.Entity<ProjectExpense>(entity =>
        {
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectExpenses_CreatedAt");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectExpenses_UpdatedAt");
            entity.Property(e => e.Currency).HasMaxLength(10);

            entity.HasOne(d => d.Project).WithMany(p => p.ProjectExpenses).HasConstraintName("FK_ProjectExpenses_Projects");
        });

        modelBuilder.Entity<ProjectPayment>(entity =>
        {
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectPayments_CreatedAt");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectPayments_UpdatedAt");
            entity.Property(e => e.Currency).HasMaxLength(10);

            entity.HasOne(d => d.Project).WithMany(p => p.ProjectPayments)
                .OnDelete(DeleteBehavior.Cascade)
                .HasConstraintName("FK_ProjectPayments_Projects");
        });

        modelBuilder.Entity<ProjectItem>(entity =>
        {
            entity.HasIndex(e => new { e.ProjectId, e.RequestedName }, "UQ_ProjectItems_Project_RequestedName")
                .IsUnique()
                .HasFilter("([WarehouseItemId] IS NULL)");

            entity.HasIndex(e => new { e.ProjectId, e.WarehouseItemId }, "UQ_ProjectItems_Project_WarehouseItem")
                .IsUnique()
                .HasFilter("([WarehouseItemId] IS NOT NULL)");

            entity.HasOne(d => d.Project).WithMany(p => p.ProjectItems).HasConstraintName("FK_ProjectItems_Projects");

            entity.HasOne(d => d.WarehouseItem).WithMany(p => p.ProjectItems).HasConstraintName("FK_ProjectItems_WarehouseItems");
        });

        modelBuilder.Entity<ProjectItemLotAllocation>(entity =>
        {
            entity.HasOne(d => d.ProjectItem).WithMany(p => p.ProjectItemLotAllocations).HasConstraintName("FK_ProjectItemLotAllocations_ProjectItems");

            entity.HasOne(d => d.WarehouseStockLot).WithMany(p => p.ProjectItemLotAllocations)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_ProjectItemLotAllocations_WarehouseStockLots");
        });

        modelBuilder.Entity<ProjectPhoto>(entity =>
        {
            entity.Property(e => e.UploadedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectPhotos_UploadedAt");

            entity.HasOne(d => d.Project).WithMany(p => p.ProjectPhotos).HasConstraintName("FK_ProjectPhotos_Projects");
        });

        modelBuilder.Entity<ProjectWorker>(entity =>
        {
            entity.Property(e => e.AssignedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_ProjectWorkers_AssignedAt");

            entity.HasOne(d => d.Project).WithMany(p => p.ProjectWorkers).HasConstraintName("FK_ProjectWorkers_Projects");
        });

        modelBuilder.Entity<WarehouseStockLot>(entity =>
        {
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_WarehouseStockLots_CreatedAt");

            entity.HasOne(d => d.WarehouseItem).WithMany(p => p.WarehouseStockLots)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_WarehouseStockLots_WarehouseItems");
        });

        modelBuilder.Entity<WarehouseItem>(entity =>
        {
            entity.Property(e => e.TrackSerialNumber).HasDefaultValue(false, "DF_WarehouseItems_TrackSerialNumber");
            entity.Property(e => e.HasManufacturerWarranty).HasDefaultValue(false, "DF_WarehouseItems_HasManufacturerWarranty");
        });

        modelBuilder.Entity<WarehouseUnit>(entity =>
        {
            entity.Property(e => e.CreatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_WarehouseUnits_CreatedAt");
            entity.Property(e => e.UpdatedAt).HasDefaultValueSql("(sysutcdatetime())", "DF_WarehouseUnits_UpdatedAt");

            entity.HasIndex(e => e.SerialNumber, "UQ_WarehouseUnits_SerialNumber")
                .IsUnique()
                .HasFilter("([SerialNumber] IS NOT NULL)");

            entity.HasOne(d => d.WarehouseItem).WithMany(p => p.WarehouseUnits)
                .OnDelete(DeleteBehavior.ClientSetNull)
                .HasConstraintName("FK_WarehouseUnits_WarehouseItems");

            entity.HasOne(d => d.WarehouseStockLot).WithMany(p => p.WarehouseUnits)
                .OnDelete(DeleteBehavior.SetNull)
                .HasConstraintName("FK_WarehouseUnits_WarehouseStockLots");

            entity.HasOne(d => d.ProjectItem).WithMany(p => p.WarehouseUnits)
                .OnDelete(DeleteBehavior.SetNull)
                .HasConstraintName("FK_WarehouseUnits_ProjectItems");
        });

        OnModelCreatingPartial(modelBuilder);
    }

    partial void OnModelCreatingPartial(ModelBuilder modelBuilder);
}
