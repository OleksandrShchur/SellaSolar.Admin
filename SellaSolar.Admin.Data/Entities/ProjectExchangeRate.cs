using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace SellaSolar.Admin.Data.Entities;

[Index("ProjectId", "FromCurrency", Name = "UQ_ProjectExchangeRates_Project_From", IsUnique = true)]
[Index("ProjectId", Name = "IX_ProjectExchangeRates_ProjectId")]
public partial class ProjectExchangeRate
{
    [Key]
    public int Id { get; set; }

    public int ProjectId { get; set; }

    /// <summary>Source inventory currency. Rate is: 1 FromCurrency = Rate units of Project.Currency.</summary>
    [StringLength(10)]
    public string FromCurrency { get; set; } = null!;

    [Column(TypeName = "decimal(18, 8)")]
    public decimal Rate { get; set; }

    /// <summary>Goverla ask (sell) quote timestamp used for this rate.</summary>
    public DateTime RateDate { get; set; }

    public DateTime FetchedAt { get; set; }

    [StringLength(50)]
    public string Source { get; set; } = "Goverla";

    [ForeignKey("ProjectId")]
    [InverseProperty("ProjectExchangeRates")]
    public virtual Project Project { get; set; } = null!;
}
