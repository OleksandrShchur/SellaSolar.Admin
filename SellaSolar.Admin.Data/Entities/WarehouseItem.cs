using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace SellaSolar.Admin.Data.Entities;

[Index("Category", Name = "IX_WarehouseItems_Category")]
public partial class WarehouseItem
{
    [Key]
    public int Id { get; set; }

    [StringLength(200)]
    public string Name { get; set; } = null!;

    [StringLength(100)]
    public string Category { get; set; } = null!;

    [StringLength(50)]
    public string Unit { get; set; } = null!;

    [Column(TypeName = "decimal(18, 2)")]
    public decimal QuantityInStock { get; set; }

    [Column(TypeName = "decimal(18, 2)")]
    public decimal? Price { get; set; }

    [StringLength(200)]
    public string? Supplier { get; set; }

    public string? Notes { get; set; }

    [Column(TypeName = "decimal(18, 2)")]
    public decimal? LowStockThreshold { get; set; }

    /// <summary>Inventory price currency: USD, UAH, or EUR. Null only for legacy rows.</summary>
    [StringLength(10)]
    public string? Currency { get; set; }

    /// <summary>When true, each physical piece is tracked as a WarehouseUnit with an optional serial.</summary>
    public bool TrackSerialNumber { get; set; }

    public bool HasManufacturerWarranty { get; set; }

    /// <summary>Manufacturer warranty length in years. Required when HasManufacturerWarranty is true.</summary>
    public int? WarrantyYears { get; set; }

    [InverseProperty("WarehouseItem")]
    public virtual ICollection<ProjectItem> ProjectItems { get; set; } = new List<ProjectItem>();

    [InverseProperty("WarehouseItem")]
    public virtual ICollection<WarehouseStockLot> WarehouseStockLots { get; set; } = new List<WarehouseStockLot>();

    [InverseProperty("WarehouseItem")]
    public virtual ICollection<WarehouseUnit> WarehouseUnits { get; set; } = new List<WarehouseUnit>();
}
