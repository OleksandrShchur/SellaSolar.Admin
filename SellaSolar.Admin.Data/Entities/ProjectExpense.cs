using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace SellaSolar.Admin.Data.Entities;

[Index("ProjectId", Name = "IX_ProjectExpenses_ProjectId")]
public partial class ProjectExpense
{
    [Key]
    public int Id { get; set; }

    public int ProjectId { get; set; }

    [StringLength(200)]
    public string Category { get; set; } = null!;

    [Column(TypeName = "decimal(18, 2)")]
    public decimal Amount { get; set; }

    public DateTime? ExpenseDate { get; set; }

    public string? Notes { get; set; }

    /// <summary>Expense currency: USD, UAH, or EUR.</summary>
    [StringLength(10)]
    public string Currency { get; set; } = null!;

    public DateTime CreatedAt { get; set; }

    public DateTime UpdatedAt { get; set; }

    [ForeignKey("ProjectId")]
    [InverseProperty("ProjectExpenses")]
    public virtual Project Project { get; set; } = null!;
}
