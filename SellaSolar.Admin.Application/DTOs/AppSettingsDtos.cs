namespace SellaSolar.Admin.Application.DTOs;

public record AppSettingsDto(
    string CompanyName,
    string SellerName,
    string BankName,
    string Iban,
    string Edrpou,
    string Mfo,
    string Phone,
    string Address,
    string Email,
    string Currency,
    int InstallationWarrantyYears,
    DateTime UpdatedAt
);

public record UpdateAppSettingsRequest(
    string CompanyName,
    string SellerName,
    string BankName,
    string Iban,
    string Edrpou,
    string Mfo,
    string Phone,
    string Address,
    string Email,
    string Currency,
    int InstallationWarrantyYears = 1
);
