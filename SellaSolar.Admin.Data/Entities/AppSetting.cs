using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using Microsoft.EntityFrameworkCore;

namespace SellaSolar.Admin.Data.Entities;

public partial class AppSetting
{
    [Key]
    public int Id { get; set; }

    [StringLength(200)]
    public string CompanyName { get; set; } = null!;

    [StringLength(200)]
    public string SellerName { get; set; } = null!;

    [StringLength(200)]
    public string BankName { get; set; } = null!;

    [StringLength(50)]
    public string Iban { get; set; } = null!;

    [StringLength(20)]
    public string Edrpou { get; set; } = null!;

    [StringLength(20)]
    public string Mfo { get; set; } = null!;

    [StringLength(50)]
    public string Phone { get; set; } = null!;

    [StringLength(500)]
    public string Address { get; set; } = null!;

    [StringLength(200)]
    public string Email { get; set; } = null!;

    [StringLength(500)]
    public string? LogoUrl { get; set; }

    [StringLength(10)]
    public string Currency { get; set; } = null!;

    public DateTime UpdatedAt { get; set; }
}
