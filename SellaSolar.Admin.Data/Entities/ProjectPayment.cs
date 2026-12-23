using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace SellaSolar.Admin.Data.Entities;

[Index("ProjectId", Name = "IX_ProjectPayments_ProjectId")]
public partial class ProjectPayment
{
    [Key]
    public int Id { get; set; }

    public int ProjectId { get; set; }

    [Column(TypeName = "decimal(18, 2)")]
    public decimal Amount { get; set; }

    [StringLength(10)]
    public string Currency { get; set; } = null!;

    public DateTime? PaymentDate { get; set; }

    [StringLength(500)]
    public string? Notes { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    [ForeignKey("ProjectId")]
    [InverseProperty("ProjectPayments")]
    public virtual Project Project { get; set; } = null!;
}
