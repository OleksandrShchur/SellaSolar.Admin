using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace SellaSolar.Admin.Data.Entities;

[Index("WarehouseItemId", Name = "IX_WarehouseUnits_WarehouseItemId")]
[Index("WarehouseStockLotId", Name = "IX_WarehouseUnits_WarehouseStockLotId")]
[Index("ProjectItemId", Name = "IX_WarehouseUnits_ProjectItemId")]
public partial class WarehouseUnit
{
    [Key]
    public int Id { get; set; }

    public int WarehouseItemId { get; set; }

    public int? WarehouseStockLotId { get; set; }

    [StringLength(100)]
    public string? SerialNumber { get; set; }

    public int? ProjectItemId { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    [ForeignKey("WarehouseItemId")]
    [InverseProperty("WarehouseUnits")]
    public virtual WarehouseItem WarehouseItem { get; set; } = null!;

    [ForeignKey("WarehouseStockLotId")]
    [InverseProperty("WarehouseUnits")]
    public virtual WarehouseStockLot? WarehouseStockLot { get; set; }

    [ForeignKey("ProjectItemId")]
    [InverseProperty("WarehouseUnits")]
    public virtual ProjectItem? ProjectItem { get; set; }
}
